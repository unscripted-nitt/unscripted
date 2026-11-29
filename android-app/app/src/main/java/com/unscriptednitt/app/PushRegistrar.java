package com.unscriptednitt.app;

import android.content.Context;

import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.TimeUnit;

/**
 * Saves this phone's push token under the signed-in member
 * (deviceTokens/{uid}/tokens/{id}), straight from Android, so notifications
 * work even if the dashboard never got the chance to do it. Same document id
 * as the dashboard uses (first 40 hex chars of SHA-256 of the token).
 * Network: call off the main thread.
 */
final class PushRegistrar {

    private PushRegistrar() {}

    /** Returns "ok", or a short reason it couldn't register. */
    static synchronized String register(Context c, boolean force) {
        try {
            if (FirebaseApp.getApps(c).isEmpty()) return "no-firebase";
            if (!Session.signedIn(c)) return "signed-out";
            String token = Tasks.await(FirebaseMessaging.getInstance().getToken(), 20, TimeUnit.SECONDS);
            if (token == null || token.isEmpty()) return "no-token";
            Store.prefs(c).edit().putString("pushToken", token).apply();
            String uid = Session.uid(c);
            String key = uid + ":" + token;
            long last = Store.prefs(c).getLong("tokenSavedAt", 0);
            if (!force && key.equals(Store.prefs(c).getString("tokenSavedFor", ""))
                    && System.currentTimeMillis() - last < 24L * 3600 * 1000) return "ok";
            JSONObject f = new JSONObject();
            f.put("token", Session.str(token));
            f.put("platform", Session.str("android"));
            f.put("updatedAt", Session.now());
            Session.patchDoc(c, "deviceTokens/" + uid + "/tokens/" + docId(token), f);
            Store.prefs(c).edit().putString("tokenSavedFor", key).putLong("tokenSavedAt", System.currentTimeMillis())
                    .putString("tokenError", "").apply();
            return "ok";
        } catch (Exception e) {
            String why = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            Store.prefs(c).edit().putString("tokenError", why).apply();
            return "error: " + why;
        }
    }

    static void registerInBackground(Context c, boolean force) {
        final Context app = c.getApplicationContext();
        new Thread(() -> register(app, force)).start();
    }

    static String docId(String token) throws Exception {
        byte[] h = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        for (byte b : h) sb.append(String.format("%02x", b));
        return sb.substring(0, 40);
    }
}
