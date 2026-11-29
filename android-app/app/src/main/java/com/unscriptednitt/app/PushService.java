package com.unscriptednitt.app;

import androidx.annotation.NonNull;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Receives push messages sent by the Cloud Functions (functions/app-notifications.js).
 * When the app is closed Android shows them by itself. This only runs while
 * the app is open.
 */
public class PushService extends FirebaseMessagingService {

    @Override
    public void onNewToken(@NonNull String token) {
        // The dashboard registers it with the member's account next time it opens.
        Store.prefs(this).edit().putString("pushToken", token).putBoolean("pushTokenSynced", false).apply();
        PushRegistrar.registerInBackground(this, true);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Store.prefs(this).edit().putLong("lastPushAt", System.currentTimeMillis()).apply();
        Map<String, String> d = message.getData();
        if (d == null || d.isEmpty()) return;
        String kind = valueOr(d.get("kind"), "club");
        String title = valueOr(d.get("title"), "Unscripted");
        String body = valueOr(d.get("body"), "");
        String section = valueOr(d.get("section"), "");
        Notifier.show(this, kind, title, body, section, null, true);
        if ("roster".equals(kind)) ReminderWorker.refreshSoon(this);
    }

    private static String valueOr(String v, String fallback) {
        return v == null || v.isEmpty() ? fallback : v;
    }
}
