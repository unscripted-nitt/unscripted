package com.unscriptednitt.app;

import androidx.annotation.NonNull;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Receives push messages sent by the Cloud Functions (functions/app-notifications.js).
 * They are data-only, so the app decides what to show and keeps to the
 * one-notification-a-day rule (chat excepted).
 */
public class PushService extends FirebaseMessagingService {

    @Override
    public void onNewToken(@NonNull String token) {
        // The dashboard registers it with the member's account next time it opens.
        Store.prefs(this).edit().putString("pushToken", token).putBoolean("pushTokenSynced", false).apply();
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> d = message.getData();
        if (d == null || d.isEmpty()) return;
        String kind = valueOr(d.get("kind"), "club");
        String title = valueOr(d.get("title"), "Unscripted");
        String body = valueOr(d.get("body"), "");
        String section = valueOr(d.get("section"), "");
        Notifier.show(this, kind, title, body, section, null);
        if ("roster".equals(kind)) ReminderWorker.refreshSoon(this);
    }

    private static String valueOr(String v, String fallback) {
        return v == null || v.isEmpty() ? fallback : v;
    }
}
