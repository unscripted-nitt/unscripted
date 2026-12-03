package com.unscriptednitt.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Debug;
import android.os.SystemClock;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;

/**
 * Fair play for the Arena contest.
 *
 * The phone's secure hardware holds a signing key that only this app can use. Google's
 * attestation certificate chain for that key tells the server the key lives in real hardware,
 * which app (package + signing certificate) made it, and whether the phone's software is
 * locked and verified. Every finished round is signed with the key together with what the
 * phone measured itself during the round: seconds of audio and of voice, words the offline
 * speech-to-text heard, camera frames with a face and moving lips, and the wall clock next to
 * the time since boot (so a changed clock shows). A changed copy of the app can't use the key,
 * and a round edited after signing fails the check, even when it is synced days later.
 */
final class ArenaTrust {
    private static final String ALIAS = "unscripted-arena-v1";
    private static final String PREFS = "arena_trust";
    private static final float VOICE_RMS = 0.016f; // about -36 dBFS: speech, not room noise
    private static ArenaTrust instance;

    private final Context app;
    private final SharedPreferences prefs;
    // Keystore work (making a key can take seconds on slow phones) has its own lock, so the
    // audio, speech and camera calls below never wait for it.
    private final Object keyLock = new Object();

    // evidence for the current round
    private long t0, up0;
    private double audioSec, voiceSec;
    private int words, faceFrames, faceSeen, mouthMoves;
    private float mouthMin = 9f, mouthMax = -1f, lastMouth = -1f;
    private boolean inRound;

    static synchronized ArenaTrust get(Context c) {
        if (instance == null) instance = new ArenaTrust(c.getApplicationContext());
        return instance;
    }

    private ArenaTrust(Context c) {
        app = c;
        prefs = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The key's id, attestation chain and the phone's id. Creates the key the first time. */
    JSONObject keyInfo() {
        synchronized (keyLock) { return keyInfoLocked(); }
    }

    private JSONObject keyInfoLocked() {
        JSONObject out = new JSONObject();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            if (!ks.containsAlias(ALIAS)) create();
            Certificate[] chain = ks.getCertificateChain(ALIAS);
            if (chain == null || chain.length == 0) throw new IllegalStateException("no chain");
            JSONArray list = new JSONArray();
            for (Certificate c : chain) list.put(Base64.encodeToString(c.getEncoded(), Base64.NO_WRAP));
            out.put("ok", true);
            out.put("kid", kid(chain[0].getPublicKey().getEncoded()));
            out.put("chain", list);
            out.put("chal", prefs.getString("chal", ""));
            out.put("dev", deviceId());
            out.put("sdk", Build.VERSION.SDK_INT);
            out.put("model", (Build.MANUFACTURER + " " + Build.MODEL).trim());
        } catch (Exception e) {
            put(out, "ok", false);
            put(out, "err", e.getClass().getSimpleName() + ": " + e.getMessage());
        }
        return out;
    }

    /** Throws the key away (the server didn't accept it); the next keyInfo() makes a new one. */
    void reset() {
        synchronized (keyLock) {
            try {
                KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
                ks.load(null);
                if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS);
            } catch (Exception ignored) { /* nothing to remove */ }
        }
    }

    private void create() throws Exception {
        byte[] nonce = new byte[16];
        new SecureRandom().nextBytes(nonce);
        String chal = "unscripted-arena:" + hex(nonce) + ":" + System.currentTimeMillis();
        byte[] challenge = sha256(chal.getBytes(StandardCharsets.UTF_8));
        prefs.edit().putString("chal", hex(challenge)).commit();
        KeyPairGenerator kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setAttestationChallenge(challenge)
                .build();
        kpg.initialize(spec);
        kpg.generateKeyPair();
    }

    /** A new round starts: evidence counts from now. */
    synchronized void roundStart() {
        t0 = System.currentTimeMillis();
        up0 = SystemClock.elapsedRealtime();
        audioSec = 0; voiceSec = 0; words = 0;
        faceFrames = 0; faceSeen = 0; mouthMoves = 0;
        mouthMin = 9f; mouthMax = -1f; lastMouth = -1f;
        inRound = true;
    }

    /** 16-bit mono audio the page feeds to the speech-to-text. */
    synchronized void onAudio(byte[] pcm, float rate) {
        if (!inRound || pcm == null || pcm.length < 2 || rate <= 0) return;
        int n = pcm.length / 2;
        // voice in 20 ms slices, so pauses don't count as speech
        int slice = Math.max(1, Math.round(rate * 0.02f));
        double sum = 0;
        int inSlice = 0;
        for (int i = 0; i < n; i++) {
            int s = (pcm[2 * i] & 0xff) | (pcm[2 * i + 1] << 8);
            double v = s / 32768.0;
            sum += v * v;
            if (++inSlice == slice || i == n - 1) {
                if (Math.sqrt(sum / inSlice) > VOICE_RMS) voiceSec += inSlice / rate;
                sum = 0; inSlice = 0;
            }
        }
        audioSec += n / rate;
    }

    /** Messages from the speech-to-text: final results carry the words it heard. */
    synchronized void onAsr(JSONObject m) {
        if (!inRound || m == null || !m.optBoolean("final", false)) return;
        JSONArray w = m.optJSONArray("words");
        if (w == null) return;
        for (int i = 0; i < w.length(); i++) {
            JSONArray x = w.optJSONArray(i);
            String word = x == null ? "" : x.optString(0, "");
            if (!word.isEmpty() && !"[unk]".equals(word)) words++;
        }
    }

    /** Camera reports (about 5 a second while the camera is on). */
    synchronized void onFace(boolean present, float mouth) {
        if (!inRound) return;
        faceFrames++;
        if (!present) { lastMouth = -1f; return; }
        faceSeen++;
        if (mouth >= 0) {
            if (lastMouth >= 0 && Math.abs(mouth - lastMouth) > 0.035f) mouthMoves++;
            lastMouth = mouth;
            mouthMin = Math.min(mouthMin, mouth);
            mouthMax = Math.max(mouthMax, mouth);
        }
    }

    /**
     * Signs a finished round. Returns { ok, p: payload text, s: signature (base64), k: key id }.
     * The payload is the round itself plus the phone's own measurements and clocks.
     */
    JSONObject sign(String roundJson) {
        return sign(roundJson, end());
    }

    /** What the phone measured in a round, and its clocks, frozen when the round ended. */
    static final class Snapshot {
        final JSONObject ev = new JSONObject();
        long t0, up0, t1, up1;
    }

    /** The round is over: freeze its evidence and clocks (quick; call it on any thread). */
    synchronized Snapshot end() {
        Snapshot sn = new Snapshot();
        boolean timed = inRound;
        inRound = false;
        sn.t0 = timed ? t0 : 0;
        sn.up0 = timed ? up0 : 0;
        sn.t1 = System.currentTimeMillis();
        sn.up1 = SystemClock.elapsedRealtime();
        put(sn.ev, "as", round1(audioSec));
        put(sn.ev, "vs", round1(voiceSec));
        put(sn.ev, "w", words);
        put(sn.ev, "ff", faceFrames);
        put(sn.ev, "fs", faceSeen);
        put(sn.ev, "mm", mouthMoves);
        put(sn.ev, "mr", mouthMax >= 0 ? Math.round((mouthMax - mouthMin) * 1000) / 1000.0 : -1);
        put(sn.ev, "rd", timed ? 1 : 0);
        return sn;
    }

    /** Signs a round with the hardware key (can take a moment: call it off the main thread). */
    JSONObject sign(String roundJson, Snapshot sn) {
        synchronized (keyLock) {
            JSONObject out = new JSONObject();
            try {
                JSONObject round = new JSONObject(roundJson);
                KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
                ks.load(null);
                if (!ks.containsAlias(ALIAS)) create();
                PrivateKey key = (PrivateKey) ks.getKey(ALIAS, null);
                Certificate cert = ks.getCertificate(ALIAS);
                String kid = kid(cert.getPublicKey().getEncoded());
                long ctr = prefs.getLong("ctr_" + kid, 0) + 1;
                prefs.edit().putLong("ctr_" + kid, ctr).commit();

                JSONObject env = new JSONObject();
                env.put("adb", globalInt("adb_enabled") == 1 ? 1 : 0);
                env.put("devopt", globalInt("development_settings_enabled") == 1 ? 1 : 0);
                env.put("dbg", (Debug.isDebuggerConnected() || Debug.waitingForDebugger()) ? 1 : 0);
                env.put("su", hasSu() ? 1 : 0);
                env.put("tk", Build.TAGS != null && Build.TAGS.contains("test-keys") ? 1 : 0);
                env.put("emu", looksLikeEmulator() ? 1 : 0);

                JSONObject p = new JSONObject();
                p.put("v", 1);
                p.put("kid", kid);
                p.put("ctr", ctr);
                p.put("dev", deviceId());
                p.put("boot", globalInt("boot_count"));
                p.put("t0", sn.t0);
                p.put("up0", sn.up0);
                p.put("t1", sn.t1);
                p.put("up1", sn.up1);
                p.put("app", BuildConfig.VERSION_NAME);
                p.put("ev", sn.ev);
                p.put("env", env);
                p.put("r", round);
                String text = p.toString();

                Signature s = Signature.getInstance("SHA256withECDSA");
                s.initSign(key);
                s.update(text.getBytes(StandardCharsets.UTF_8));
                out.put("ok", true);
                out.put("p", text);
                out.put("s", Base64.encodeToString(s.sign(), Base64.NO_WRAP));
                out.put("k", kid);
            } catch (Exception e) {
                put(out, "ok", false);
                put(out, "err", e.getClass().getSimpleName() + ": " + e.getMessage());
            }
            return out;
        }
    }

    // ------------------------------------------------------------------ helpers

    private String deviceId() {
        String id = Settings.Secure.getString(app.getContentResolver(), Settings.Secure.ANDROID_ID);
        try {
            return hex(sha256(("unscripted:" + (id == null ? "" : id)).getBytes(StandardCharsets.UTF_8))).substring(0, 24);
        } catch (Exception e) {
            return "";
        }
    }

    private int globalInt(String name) {
        try { return Settings.Global.getInt(app.getContentResolver(), name, -1); } catch (Exception e) { return -1; }
    }

    private static boolean hasSu() {
        String[] paths = { "/system/bin/su", "/system/xbin/su", "/sbin/su", "/su/bin/su", "/system/sd/xbin/su",
                "/data/local/xbin/su", "/data/local/bin/su", "/data/adb/magisk", "/system/app/Superuser.apk" };
        for (String p : paths) if (new File(p).exists()) return true;
        return false;
    }

    private static boolean looksLikeEmulator() {
        String f = Build.FINGERPRINT == null ? "" : Build.FINGERPRINT;
        String h = Build.HARDWARE == null ? "" : Build.HARDWARE;
        String pr = Build.PRODUCT == null ? "" : Build.PRODUCT;
        return f.startsWith("generic") || f.contains("emulator") || h.contains("goldfish") || h.contains("ranchu")
                || pr.contains("sdk_gphone") || pr.equals("sdk") || pr.contains("vbox");
    }

    private static String kid(byte[] spki) throws Exception {
        return hex(sha256(spki)).substring(0, 20);
    }

    private static byte[] sha256(byte[] b) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(b);
    }

    private static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte x : b) sb.append(String.format("%02x", x & 0xff));
        return sb.toString();
    }

    private static double round1(double v) {
        return Math.round(v * 10) / 10.0;
    }

    private static void put(JSONObject o, String k, Object v) {
        try { o.put(k, v); } catch (Exception ignored) { /* never */ }
    }
}
