package com.unscriptednitt.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.RemoteInput;
import androidx.core.content.ContextCompat;

import org.json.JSONObject;

/**
 * Shows the app's notifications (no daily limit).
 *
 * On a meet day the day's slot is kept for the meet reminder, and on the day
 * before a meet it is kept for the "tomorrow" reminder, so club news can't
 * crowd out the reminders that matter most. Anything not shown is still in
 * the dashboard (notifications, roster, kudos, voting).
 */
final class Notifier {

    static final String CH_CHAT = "chat";
    static final String CH_CLUB = "club";
    static final String CH_REMIND = "reminders";

    static final String KIND_CHAT = "chat";
    static final String KIND_MEET = "meet";
    static final String KIND_EVE = "eve";

    static final int ID_CHAT = 1000;
    static final int ID_DAILY = 2000;

    private Notifier() {}

    static void ensureChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel chat = new NotificationChannel(CH_CHAT, "Live chat", NotificationManager.IMPORTANCE_HIGH);
        chat.setDescription("When someone @mentions you in Live Chat");
        NotificationChannel club = new NotificationChannel(CH_CLUB, "Club updates", NotificationManager.IMPORTANCE_DEFAULT);
        club.setDescription("Announcements, roster, voting, kudos and feedback");
        NotificationChannel remind = new NotificationChannel(CH_REMIND, "Meet reminders", NotificationManager.IMPORTANCE_HIGH);
        remind.setDescription("Your role the evening before, and a nudge before the meet starts");
        nm.createNotificationChannel(chat);
        nm.createNotificationChannel(club);
        nm.createNotificationChannel(remind);
    }

    static boolean canNotify(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    /** True if a notification of this kind may be shown now (does not use up the slot). */
    static boolean allowed(Context c, String kind) {
        if (true) return true; // no daily limit
        if (KIND_CHAT.equals(kind)) return true;
        SharedPreferences p = Store.prefs(c);
        String today = Store.today();
        if (today.equals(p.getString("dailyShownOn", ""))) return false;
        String reserved = reservedKindToday(c);
        return reserved == null || reserved.equals(kind);
    }

    /** "meet" on a meet day, "eve" the day before one (if there is a role or streak to remind about), else null. */
    static String reservedKindToday(Context c) {
        JSONObject s = Store.snapshot(c);
        JSONObject meet = s.optJSONObject("nextMeet");
        if (meet == null) return null;
        String meetDay = Store.day(meet.optLong("dateMs", 0));
        if (meetDay.equals(Store.today())) return KIND_MEET;
        boolean worthIt = meet.optJSONArray("roles") != null && meet.optJSONArray("roles").length() > 0 || s.optInt("streak", 0) >= 3;
        if (meetDay.equals(Store.tomorrow()) && worthIt) return KIND_EVE;
        return null;
    }

    /** Shows a notification if the daily rule allows it. Returns true if shown. */
    static boolean show(Context c, String kind, String title, String body, String section, Extra extra) {
        return show(c, kind, title, body, section, extra, false);
    }

    /** serverChecked: the server already applied the daily rule (push messages). */
    static boolean show(Context c, String kind, String title, String body, String section, Extra extra, boolean serverChecked) {
        if (!canNotify(c) || (!serverChecked && !allowed(c, kind))) return false;
        ensureChannels(c);
        boolean chat = KIND_CHAT.equals(kind);
        String channel = chat ? CH_CHAT : (KIND_MEET.equals(kind) || KIND_EVE.equals(kind)) ? CH_REMIND : CH_CLUB;
        if (KIND_MEET.equals(kind) && "silence".equals(section) && extra == null) {
            extra = new Extra();
            extra.silenceAction = true;
            section = "progress";
        }
        int id = chat ? ID_CHAT + (int) (System.currentTimeMillis() % 500) : ID_DAILY;

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, channel)
                .setSmallIcon(R.drawable.ic_stat_unscripted)
                .setColor(Color.parseColor("#FF570E"))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(openApp(c, section, id))
                .setPriority(chat || KIND_MEET.equals(kind) ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT);

        if (chat && Session.signedIn(c)) {
            RemoteInput input = new RemoteInput.Builder(NotificationActionReceiver.KEY_REPLY).setLabel("Reply in Live Chat").build();
            Intent reply = new Intent(c, NotificationActionReceiver.class)
                    .setAction(NotificationActionReceiver.ACTION_REPLY)
                    .putExtra(NotificationActionReceiver.EXTRA_ID, id);
            PendingIntent pi = PendingIntent.getBroadcast(c, id, reply,
                    PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
            b.addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_unscripted, "Reply", pi)
                    .addRemoteInput(input).setAllowGeneratedReplies(true).build());
        }
        if (extra != null && extra.silenceAction) {
            Intent silence = new Intent(c, NotificationActionReceiver.class).setAction(NotificationActionReceiver.ACTION_SILENCE);
            b.addAction(R.drawable.ic_stat_unscripted, "Silence phone",
                    PendingIntent.getBroadcast(c, 77, silence, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        if (extra != null && extra.linkLabel != null && extra.linkUrl != null) {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(extra.linkUrl));
            b.addAction(R.drawable.ic_stat_unscripted, extra.linkLabel,
                    PendingIntent.getActivity(c, 78, view, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }

        try {
            NotificationManagerCompat.from(c).notify(id, b.build());
        } catch (SecurityException e) {
            return false;
        }
        if (!chat) Store.prefs(c).edit().putString("dailyShownOn", Store.today()).putString("dailyKind", kind).apply();
        return true;
    }

    static PendingIntent openApp(Context c, String section, int requestCode) {
        Intent open = new Intent(c, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(MainActivity.EXTRA_SECTION, section == null ? "" : section);
        return PendingIntent.getActivity(c, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Optional buttons on a notification. */
    static final class Extra {
        boolean silenceAction;
        String linkLabel;
        String linkUrl;
    }
}
