package com.unscriptednitt.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Toast;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;

import org.json.JSONObject;

/** Buttons on notifications: reply to chat without opening the app, and silence the phone before a meet. */
public class NotificationActionReceiver extends BroadcastReceiver {

    static final String ACTION_REPLY = "com.unscriptednitt.app.REPLY";
    static final String ACTION_SILENCE = "com.unscriptednitt.app.SILENCE";
    static final String KEY_REPLY = "reply";
    static final String EXTRA_ID = "notifId";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_SILENCE.equals(intent.getAction())) {
            silence(context);
            NotificationManagerCompat.from(context).cancel(Notifier.ID_DAILY);
            return;
        }
        if (!ACTION_REPLY.equals(intent.getAction())) return;
        Bundle input = RemoteInput.getResultsFromIntent(intent);
        CharSequence text = input == null ? null : input.getCharSequence(KEY_REPLY);
        int id = intent.getIntExtra(EXTRA_ID, Notifier.ID_CHAT);
        if (text == null || text.toString().trim().isEmpty()) return;
        final String message = text.toString().trim();
        final Context app = context.getApplicationContext();
        final PendingResult pending = goAsync();
        new Thread(() -> {
            boolean ok = false;
            try {
                // Same fields the website's Live Chat writes.
                JSONObject f = new JSONObject();
                f.put("senderUid", Session.str(Session.uid(app)));
                f.put("senderName", Session.str(Session.name(app)));
                f.put("senderPhoto", Session.str(Session.photo(app)));
                f.put("text", Session.str(message.length() > 4000 ? message.substring(0, 4000) : message));
                f.put("createdAt", Session.now());
                f.put("replyTo", Session.nul());
                f.put("mentions", Session.emptyArray());
                Session.createDoc(app, "chatMessages", f);
                ok = true;
            } catch (Exception ignored) {
                // Shown as "couldn't send" below.
            }
            NotificationCompat.Builder b = new NotificationCompat.Builder(app, Notifier.CH_CHAT)
                    .setSmallIcon(R.drawable.ic_stat_unscripted)
                    .setColor(Color.parseColor("#FF570E"))
                    .setContentTitle(ok ? "Reply sent" : "Couldn't send your reply")
                    .setContentText(ok ? message : "Open Live Chat to try again.")
                    .setContentIntent(Notifier.openApp(app, "chat", id))
                    .setAutoCancel(true)
                    .setTimeoutAfter(ok ? 4000 : 0);
            try { NotificationManagerCompat.from(app).notify(id, b.build()); } catch (SecurityException ignored) { /* no permission */ }
            pending.finish();
        }).start();
    }

    /** Vibrate-only mode; if Android doesn't allow that, open sound settings. */
    private static void silence(Context c) {
        try {
            AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
            am.setRingerMode(AudioManager.RINGER_MODE_VIBRATE);
            Toast.makeText(c, "Phone set to vibrate. Have a great meet!", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Intent i = new Intent(Settings.ACTION_SOUND_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { c.startActivity(i); } catch (Exception ignored) { /* no settings app */ }
        }
    }
}
