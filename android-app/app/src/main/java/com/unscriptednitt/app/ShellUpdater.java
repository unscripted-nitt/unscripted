package com.unscriptednitt.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Keeps the app's own screens (assets/app) up to date without a new APK.
 *
 * In the background the app downloads the screen files from the GitHub
 * repository, the same files that are built into the APK. Only files that
 * changed are downloaded (ETag checks). A complete new set is stored and
 * switched to the next time the app opens, so a screen never mixes old and
 * new files. If an update turns out broken, {@link #deactivate()} and
 * {@link #discardCurrent()} drop it and the app falls back to the built-in copy.
 *
 * Plain Java (no Android classes) so it can be tested off-device.
 */
final class ShellUpdater {

    /** Files that are kept up to date. They must exist in assets/app as well. */
    static final String[] FILES = {
            "index.html", "app.css", "app.js", "art.js", "intro.js", "auth.js", "dash.css", "dash.js", "feat.css", "feat.js", "tools.js",
            "img/hero.webp", "img/mark.png", "img/wordmark.png",
            // Unscripted Arena (speaking games).
            "arena/index.html", "arena/arena.css", "arena/engine.js", "arena/analyzer.js", "arena/voice-worklet.js",
            "arena/content.js", "arena/judge.js", "arena/cine.js", "arena/previews.js", "arena/arena.js", "arena/g-audience.js", "arena/g-flight.js", "arena/g-pause.js",
            "arena/g-mines.js", "arena/g-racer.js", "arena/g-hotseat.js", "arena/g-forge.js",
    };

    private static final long MAX_FILE_BYTES = 8L * 1024 * 1024;

    private final String baseUrl;
    private final File current;
    private final File next;
    private final File tmp;
    private final File badVersion;
    private volatile boolean active;

    ShellUpdater(File dir, String baseUrl) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
        this.current = new File(dir, "current");
        this.next = new File(dir, "next");
        this.tmp = new File(dir, "tmp");
        this.badVersion = new File(dir, "bad-version.txt");
    }

    /** Call once when the app starts, before any page loads. */
    synchronized void applyPendingUpdate() {
        if (new File(next, "COMPLETE").isFile()) {
            deleteRecursive(current);
            if (!next.renameTo(current)) deleteRecursive(next);
        }
        if (!new File(current, "COMPLETE").isFile()) deleteRecursive(current);
        active = new File(current, "COMPLETE").isFile();
    }

    /** True when screens are being served from a downloaded update. */
    boolean isActive() {
        return active;
    }

    /** The downloaded copy of a screen file (path like "app.js"), or null to use the built-in one. */
    File fileFor(String rel) {
        if (!active) return null;
        File f = new File(current, rel);
        return f.isFile() ? f : null;
    }

    /**
     * Downloads a newer set of screen files, if there is one, for the next
     * launch. Runs on a background thread. Returns true if an update was saved.
     */
    synchronized boolean checkForUpdate() {
        boolean useCurrent = active;
        Map<String, String> oldTags = useCurrent ? readTags(new File(current, "etags.txt")) : new LinkedHashMap<>();
        deleteRecursive(tmp);
        if (!tmp.mkdirs()) return false;
        Map<String, String> newTags = new LinkedHashMap<>();
        boolean changed = !useCurrent;
        try {
            for (String rel : FILES) {
                File out = new File(tmp, rel);
                File parent = out.getParentFile();
                if (parent != null && !parent.isDirectory() && !parent.mkdirs()) return false;
                File old = new File(current, rel);
                String oldTag = oldTags.get(rel);

                HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + rel).openConnection();
                try {
                    c.setConnectTimeout(10000);
                    c.setReadTimeout(20000);
                    c.setUseCaches(false);
                    c.setRequestProperty("User-Agent", "UnscriptedApp");
                    boolean haveOld = useCurrent && old.isFile();
                    if (haveOld && oldTag != null && !oldTag.isEmpty()) c.setRequestProperty("If-None-Match", oldTag);
                    int code = c.getResponseCode();
                    if (code == HttpURLConnection.HTTP_NOT_MODIFIED && haveOld) {
                        copy(old, out);
                        newTags.put(rel, oldTag);
                    } else if (code == HttpURLConnection.HTTP_OK) {
                        try (InputStream in = c.getInputStream()) { save(in, out); }
                        String tag = c.getHeaderField("ETag");
                        newTags.put(rel, tag == null ? "" : tag);
                        if (!haveOld || !sameContent(old, out)) changed = true;
                    } else {
                        return false;
                    }
                } finally {
                    c.disconnect();
                }
            }
            if (!changed || !looksValid(tmp)) return false;
            String signature = tagsToText(newTags);
            if (!signature.trim().isEmpty() && signature.equals(readText(badVersion))) return false;
            writeText(new File(tmp, "etags.txt"), signature);
            writeText(new File(tmp, "COMPLETE"), "ok");
            deleteRecursive(next);
            return tmp.renameTo(next);
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            deleteRecursive(tmp);
        }
    }

    /** Stop using the downloaded screens straight away (safe to call on the UI thread). */
    void deactivate() {
        active = false;
    }

    /** Remembers the broken version so it isn't downloaded again, then deletes it. Background thread. */
    synchronized void discardCurrent() {
        String signature = readText(new File(current, "etags.txt"));
        if (!signature.trim().isEmpty()) {
            try { writeText(badVersion, signature); } catch (IOException ignored) { /* best effort */ }
        }
        active = false;
        deleteRecursive(current);
        deleteRecursive(next);
    }

    // ----------------------------------------------------------- helpers

    private static boolean looksValid(File dir) {
        File index = new File(dir, "index.html");
        File js = new File(dir, "app.js");
        if (index.length() < 2000 || js.length() < 2000) return false;
        return readText(index).contains("/app/app.js");
    }

    private static void save(InputStream in, File out) throws IOException {
        long total = 0;
        byte[] buf = new byte[16 * 1024];
        try (OutputStream os = new FileOutputStream(out)) {
            int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_FILE_BYTES) throw new IOException("file too large");
                os.write(buf, 0, n);
            }
        }
    }

    private static void copy(File from, File to) throws IOException {
        try (InputStream in = new FileInputStream(from)) { save(in, to); }
    }

    private static boolean sameContent(File a, File b) throws IOException {
        if (a.length() != b.length()) return false;
        return Arrays.equals(readBytes(a), readBytes(b));
    }

    private static byte[] readBytes(File f) throws IOException {
        byte[] data = new byte[(int) f.length()];
        try (InputStream in = new FileInputStream(f)) {
            int off = 0;
            while (off < data.length) {
                int n = in.read(data, off, data.length - off);
                if (n < 0) break;
                off += n;
            }
        }
        return data;
    }

    private static String readText(File f) {
        if (!f.isFile()) return "";
        try {
            return new String(readBytes(f), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "";
        }
    }

    private static void writeText(File f, String text) throws IOException {
        try (OutputStream os = new FileOutputStream(f)) { os.write(text.getBytes(StandardCharsets.UTF_8)); }
    }

    private static String tagsToText(Map<String, String> tags) {
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : tags.entrySet()) sb.append(e.getKey()).append('\t').append(e.getValue()).append('\n');
        return sb.toString();
    }

    private static Map<String, String> readTags(File f) {
        Map<String, String> tags = new LinkedHashMap<>();
        for (String line : readText(f).split("\n")) {
            int tab = line.indexOf('\t');
            if (tab > 0) tags.put(line.substring(0, tab), line.substring(tab + 1));
        }
        return tags;
    }

    static void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        File[] children = f.listFiles();
        if (children != null) for (File c : children) deleteRecursive(c);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
