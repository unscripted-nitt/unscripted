package com.unscriptednitt.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Arena: offline speech-to-text, so the games can check what was said (not just how).
 *
 * Uses Vosk with its small Indian-English model (about 36 MB), downloaded once on
 * request and kept in the app's files. Audio never leaves the phone: the page sends
 * the same 16 kHz audio its voice analysis already uses, and gets words back.
 * All Vosk calls run on one worker thread; results are posted on the main thread.
 */
final class ArenaAsr {

    interface Sink { void post(JSONObject m); }

    static final String MODEL = "vosk-model-small-en-in-0.4";
    private static final String MODEL_URL = "https://alphacephei.com/vosk/models/" + MODEL + ".zip";
    private static final long APPROX_ZIP = 36L * 1024 * 1024;
    private static final long NEED_FREE = 140L * 1024 * 1024;
    private static final long RELEASE_AFTER_MS = 90_000;
    private static final byte[] END = new byte[0];

    private final Context ctx;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final ExecutorService net = Executors.newSingleThreadExecutor();
    private final LinkedBlockingQueue<byte[]> queue = new LinkedBlockingQueue<>(400);
    private volatile boolean downloading = false;
    private volatile int session = 0;
    private volatile boolean running = false;
    private volatile long got = 0, total = 0;
    private Model model; // worker thread only
    private final Runnable release = () -> worker.execute(this::releaseModel);

    ArenaAsr(Context context) { ctx = context.getApplicationContext(); }

    static File dir(Context c) { return new File(new File(c.getFilesDir(), "asr"), MODEL); }
    static boolean ready(Context c) { return new File(dir(c), ".ok").exists(); }

    /** Phones this library has native code for (other phones play without content checks). */
    static boolean supported() {
        for (String abi : android.os.Build.SUPPORTED_ABIS) if ("arm64-v8a".equals(abi) || "armeabi-v7a".equals(abi)) return true;
        return false;
    }

    JSONObject status() {
        JSONObject m = new JSONObject();
        try {
            m.put("state", !supported() ? "unsupported" : ready(ctx) ? "ready" : downloading ? "downloading" : "missing");
            m.put("got", got);
            m.put("total", total > 0 ? total : APPROX_ZIP);
            m.put("model", MODEL);
        } catch (Exception ignored) { /* never */ }
        return m;
    }

    /* ───────── the speech pack (download once) ───────── */

    void download(Sink sink) {
        if (!supported()) { post(sink, pack("unsupported", "")); return; }
        if (ready(ctx)) { post(sink, pack("ready", "")); return; }
        if (downloading) return;
        downloading = true;
        got = 0; total = 0;
        net.execute(() -> {
            File zip = new File(ctx.getCacheDir(), "asr-pack.zip.part");
            File tmp = new File(new File(ctx.getFilesDir(), "asr"), "unpacking");
            try {
                if (ctx.getFilesDir().getUsableSpace() < NEED_FREE) throw new IOException("space");
                fetch(zip, sink);
                post(sink, pack("unpacking", ""));
                deleteTree(tmp);
                unzip(zip, tmp);
                File root = findModelRoot(tmp);
                if (root == null) throw new IOException("pack");
                File target = dir(ctx);
                deleteTree(target);
                if (!root.renameTo(target)) throw new IOException("move");
                if (!new File(target, ".ok").createNewFile() && !ready(ctx)) throw new IOException("mark");
                post(sink, pack("ready", ""));
            } catch (Throwable t) {
                String why = t.getMessage() == null ? t.getClass().getSimpleName() : t.getMessage();
                post(sink, pack("error", why));
            } finally {
                zip.delete();
                deleteTree(tmp);
                downloading = false;
            }
        });
    }

    private void fetch(File out, Sink sink) throws IOException {
        HttpURLConnection c = null;
        try {
            URL url = new URL(MODEL_URL);
            for (int hop = 0; hop < 4; hop++) {
                c = (HttpURLConnection) url.openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setInstanceFollowRedirects(true);
                int code = c.getResponseCode();
                if (code >= 300 && code < 400 && c.getHeaderField("Location") != null) {
                    url = new URL(url, c.getHeaderField("Location"));
                    c.disconnect();
                    continue;
                }
                if (code != 200) throw new IOException("http " + code);
                break;
            }
            total = c.getContentLengthLong() > 0 ? c.getContentLengthLong() : APPROX_ZIP;
            long last = 0;
            try (InputStream in = new BufferedInputStream(c.getInputStream()); OutputStream o = new FileOutputStream(out)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    o.write(buf, 0, n);
                    got += n;
                    long now = System.currentTimeMillis();
                    if (now - last > 350) { last = now; post(sink, pack("downloading", "")); }
                }
            }
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static void unzip(File zip, File into) throws IOException {
        String base = into.getCanonicalPath() + File.separator;
        try (ZipInputStream z = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)))) {
            ZipEntry e;
            byte[] buf = new byte[64 * 1024];
            while ((e = z.getNextEntry()) != null) {
                File f = new File(into, e.getName());
                if (!f.getCanonicalPath().startsWith(base)) throw new IOException("zip"); // no escaping the folder
                if (e.isDirectory()) { f.mkdirs(); continue; }
                File parent = f.getParentFile();
                if (parent != null) parent.mkdirs();
                try (OutputStream o = new FileOutputStream(f)) {
                    int n;
                    while ((n = z.read(buf)) > 0) o.write(buf, 0, n);
                }
            }
        }
    }

    /** The folder inside the pack that holds the model (has "am" and "conf"). */
    private static File findModelRoot(File f) {
        if (f == null || !f.isDirectory()) return null;
        if (new File(f, "am").isDirectory() && new File(f, "conf").isDirectory()) return f;
        File[] kids = f.listFiles();
        if (kids == null) return null;
        for (File k : kids) { File r = findModelRoot(k); if (r != null) return r; }
        return null;
    }

    void delete() {
        worker.execute(() -> {
            releaseModel();
            deleteTree(dir(ctx));
        });
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    private JSONObject pack(String state, String why) {
        JSONObject m = new JSONObject();
        try {
            m.put("type", "asrPack");
            m.put("state", state);
            m.put("got", got);
            m.put("total", total > 0 ? total : APPROX_ZIP);
            if (!why.isEmpty()) m.put("error", why);
        } catch (Exception ignored) { /* never */ }
        return m;
    }

    /* ───────── recognition ───────── */

    /**
     * Starts listening to the audio the page will feed. grammar: a JSON list of the
     * words expected (reading games), or null for free speech.
     */
    boolean start(final String grammar, final float rate, final Sink sink) {
        if (!supported() || !ready(ctx)) return false;
        main.removeCallbacks(release);
        final int sid = ++session;
        queue.clear();
        queue.offer(END); // ends any earlier listening loop
        running = true;
        worker.execute(() -> listen(sid, grammar, rate, sink));
        return true;
    }

    void feed(byte[] pcm) {
        if (running && pcm != null && pcm.length > 0 && !queue.offer(pcm)) {
            queue.poll(); // falling behind: drop the oldest chunk rather than grow
            queue.offer(pcm);
        }
    }

    void stop() {
        if (!running) return;
        running = false;
        queue.offer(END);
    }

    void shutdown() {
        stop();
        main.removeCallbacks(release);
        worker.execute(this::releaseModel);
    }

    private void listen(int sid, String grammar, float rate, Sink sink) {
        // Skip the END left for an earlier loop.
        while (queue.peek() == END) queue.poll();
        Recognizer rec = null;
        try {
            if (model == null) model = new Model(dir(ctx).getAbsolutePath());
            rec = grammar != null && grammar.length() > 2 ? new Recognizer(model, rate, grammar) : new Recognizer(model, rate);
            rec.setWords(true);
            rec.setPartialWords(true);
        } catch (Throwable t) {
            // Includes phones where the native library can't load: no content checks there.
            if (rec != null) try { rec.close(); } catch (Throwable ignored) { /* closing */ }
            JSONObject m = msg(sid);
            try { m.put("error", "load"); m.put("done", true); } catch (Exception ignored) { /* never */ }
            post(sink, m);
            running = false;
            return;
        }
        JSONObject ok = msg(sid);
        try { ok.put("ready", true); } catch (Exception ignored) { /* never */ }
        post(sink, ok);
        long lastPartial = 0;
        try {
            while (true) {
                byte[] b = queue.poll(20, TimeUnit.SECONDS);
                if (b == null || b == END || sid != session) break;
                if (rec.acceptWaveForm(b, b.length)) {
                    post(sink, words(sid, rec.getResult(), false));
                } else {
                    long now = System.currentTimeMillis();
                    if (now - lastPartial > 220) { lastPartial = now; post(sink, words(sid, rec.getPartialResult(), true)); }
                }
            }
            JSONObject fin = words(sid, rec.getFinalResult(), false);
            fin.put("done", true);
            post(sink, fin);
        } catch (Throwable t) {
            JSONObject m = msg(sid);
            try { m.put("error", "run"); m.put("done", true); } catch (Exception ignored) { /* never */ }
            post(sink, m);
        } finally {
            try { rec.close(); } catch (Throwable ignored) { /* closing */ }
            if (sid == session) running = false;
            main.postDelayed(release, RELEASE_AFTER_MS);
        }
    }

    /** Vosk's JSON to a compact message: text plus [word, start, end] triples. */
    private static JSONObject words(int sid, String json, boolean partial) {
        JSONObject m = msg(sid);
        try {
            JSONObject r = new JSONObject(json == null ? "{}" : json);
            JSONArray list = r.optJSONArray(partial ? "partial_result" : "result");
            JSONArray out = new JSONArray();
            if (list != null) for (int i = 0; i < list.length(); i++) {
                JSONObject w = list.getJSONObject(i);
                JSONArray t = new JSONArray();
                t.put(w.optString("word"));
                t.put(Math.round(w.optDouble("start", 0) * 100) / 100.0);
                t.put(Math.round(w.optDouble("end", 0) * 100) / 100.0);
                out.put(t);
            }
            if (partial) { m.put("partial", r.optString("partial", "")); m.put("pw", out); }
            else { m.put("final", true); m.put("text", r.optString("text", "")); m.put("words", out); }
        } catch (Exception ignored) { /* send what we have */ }
        return m;
    }

    private static JSONObject msg(int sid) {
        JSONObject m = new JSONObject();
        try { m.put("type", "asr"); m.put("sid", sid); } catch (Exception ignored) { /* never */ }
        return m;
    }

    private void releaseModel() {
        if (running || model == null) return;
        try { model.close(); } catch (Throwable ignored) { /* closing */ }
        model = null;
    }

    private void post(Sink sink, JSONObject m) {
        if (sink == null) return;
        main.post(() -> { try { sink.post(m); } catch (Exception ignored) { /* page went away */ } });
    }
}
