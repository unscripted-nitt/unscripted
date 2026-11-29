package com.unscriptednitt.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

/**
 * Runs about once an hour in the background:
 *  - refreshes the next meet (date, start time, your roles) every few hours,
 *  - sends at most one of the day's reminders, in priority order:
 *      meet day      → "Meet starts at 5:30 PM — silence your phone?"
 *      day before    → "Tomorrow you're Speaker 1" / "Don't break your 5-meet streak!"
 *      every 2 weeks → mentor check-in
 *      1st of month  → month in review
 *  - keeps the home-screen widget current.
 * (Reminders themselves are now sent by the server.)
 */
public class ReminderWorker extends Worker {

    private static final long REFRESH_EVERY_MS = 4L * 3600 * 1000;

    public ReminderWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void schedule(Context c) {
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(ReminderWorker.class, 1, TimeUnit.HOURS).build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork("unscripted-reminders", ExistingPeriodicWorkPolicy.KEEP, req);
    }

    /** Re-check soon (e.g. after a roster push), with a fresh copy of the next meet. */
    static void refreshSoon(Context c) {
        Store.prefs(c).edit().putLong("meetFetchedAt", 0).apply();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ReminderWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build();
        WorkManager.getInstance(c).enqueueUniqueWork("unscripted-refresh", ExistingWorkPolicy.REPLACE, req);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        try {
            SharedPreferences p = Store.prefs(c);
            if (Session.signedIn(c) && System.currentTimeMillis() - p.getLong("meetFetchedAt", 0) > REFRESH_EVERY_MS) {
                try {
                    refreshNextMeet(c);
                    p.edit().putLong("meetFetchedAt", System.currentTimeMillis()).apply();
                } catch (Exception ignored) {
                    // Offline: use what we have.
                }
            }
            // Reminders are sent by the server now (functions: appReminders), so
            // they arrive even when the phone has stopped the app.
            MeetWidget.updateAll(c);
        } catch (Exception ignored) {
            // Never crash the app over a reminder.
        }
        return Result.success();
    }

    // ── next meet ────────────────────────────────────────────────────

    static void refreshNextMeet(Context c) throws Exception {
        String uid = Session.uid(c);
        JSONObject q = new JSONObject()
                .put("from", new JSONArray().put(new JSONObject().put("collectionId", "events")))
                .put("orderBy", new JSONArray().put(new JSONObject()
                        .put("field", new JSONObject().put("fieldPath", "date")).put("direction", "DESCENDING")))
                .put("limit", 15);
        JSONArray rows = Session.runQuery(c, q);
        JSONObject best = null;
        long bestDate = Long.MAX_VALUE;
        for (int i = 0; i < rows.length(); i++) {
            JSONObject doc = rows.optJSONObject(i) == null ? null : rows.optJSONObject(i).optJSONObject("document");
            if (doc == null) continue;
            JSONObject f = doc.optJSONObject("fields");
            if (f == null) continue;
            long date = asLong(Session.value(f.optJSONObject("date")));
            if (date <= 0 && f.optJSONObject("date") != null && f.optJSONObject("date").has("stringValue")) {
                date = Session.parseTime(f.optJSONObject("date").optString("stringValue"));
            }
            String type = String.valueOf(Session.value(f.optJSONObject("type")));
            boolean live = Boolean.TRUE.equals(Session.value(f.optJSONObject("isActive")));
            if (date <= 0 || isPastIst(date) || !(live || "upcoming".equals(type))) continue;
            if (date < bestDate) {
                bestDate = date;
                JSONObject meet = new JSONObject();
                String name = doc.optString("name");
                meet.put("id", name.substring(name.lastIndexOf('/') + 1));
                meet.put("title", String.valueOf(Session.value(f.optJSONObject("title"))));
                meet.put("dateMs", date);
                Object start = Session.value(f.optJSONObject("startTime"));
                if (start != null) meet.put("startTime", String.valueOf(start));
                meet.put("roles", myRoles(f, uid));
                best = meet;
            }
        }
        String defaultTime = null;
        try {
            JSONObject settings = Session.getDoc(c, "settings/app");
            JSONObject sf = settings.optJSONObject("fields");
            Object t = sf == null ? null : Session.value(sf.optJSONObject("defaultMeetTime"));
            if (t != null) defaultTime = String.valueOf(t);
        } catch (Exception ignored) {
            // No settings doc yet: the default (5:30 PM) applies.
        }
        Store.saveNextMeet(c, best, defaultTime);
    }

    private static JSONArray myRoles(JSONObject f, String uid) {
        JSONArray out = new JSONArray();
        JSONObject display = f.optJSONObject("rolesDisplay");
        JSONArray list = display == null ? null : display.optJSONObject("arrayValue") == null ? null : display.optJSONObject("arrayValue").optJSONArray("values");
        if (list == null) return out;
        for (int i = 0; i < list.length(); i++) {
            JSONObject m = list.optJSONObject(i) == null ? null : list.optJSONObject(i).optJSONObject("mapValue");
            JSONObject mf = m == null ? null : m.optJSONObject("fields");
            if (mf == null) continue;
            if (uid.equals(String.valueOf(Session.value(mf.optJSONObject("uid"))))) out.put(String.valueOf(Session.value(mf.optJSONObject("role"))));
        }
        return out;
    }

    private static long asLong(Object v) { return v instanceof Long ? (Long) v : 0; }

    private static boolean isPastIst(long dateMs) {
        Calendar cal = Calendar.getInstance(Store.IST, Locale.ENGLISH);
        cal.setTimeInMillis(dateMs);
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        cal.add(Calendar.DAY_OF_MONTH, 1);
        return System.currentTimeMillis() >= cal.getTimeInMillis();
    }

    // ── reminders ────────────────────────────────────────────────────

    static void remind(Context c) {
        SharedPreferences p = Store.prefs(c);
        JSONObject s = Store.snapshot(c);
        JSONObject meet = s.optJSONObject("nextMeet");
        String defaultTime = s.optString("defaultTime", Store.DEFAULT_MEET_TIME);
        Calendar now = Store.now();
        int hour = now.get(Calendar.HOUR_OF_DAY);
        long nowMs = System.currentTimeMillis();
        int streak = s.optInt("streak", 0);

        if (meet != null) {
            String id = meet.optString("id");
            String meetDay = Store.day(meet.optLong("dateMs"));
            long start = Store.meetStart(meet, defaultTime);
            String roles = Store.rolesText(meet);
            String title = meet.optString("title", "the meet");

            // Meet day: shortly before it starts.
            if (meetDay.equals(Store.today()) && start > 0 && nowMs >= start - 100 * 60_000L && nowMs <= start - 10 * 60_000L
                    && !id.equals(p.getString("meetReminderFor", ""))) {
                Notifier.Extra extra = new Notifier.Extra();
                extra.silenceAction = true;
                String body = (roles.isEmpty() ? "" : "You're " + roles + ". ") + "Silence your phone before it starts?";
                if (Notifier.show(c, Notifier.KIND_MEET, title + " starts at " + Store.timeLabel(start), body, "progress", extra)) {
                    p.edit().putString("meetReminderFor", id).apply();
                }
                return;
            }
            // Evening before.
            if (meetDay.equals(Store.tomorrow()) && hour >= 18 && hour < 22 && !id.equals(p.getString("eveReminderFor", ""))
                    && (!roles.isEmpty() || streak >= 3)) {
                String when = "Meet tomorrow at " + Store.timeLabel(start) + ".";
                String t = !roles.isEmpty() ? "Tomorrow you're " + roles + " 🎤" : "Don't break your " + streak + "-meet streak! 🔥";
                String body = !roles.isEmpty() && streak >= 3 ? when + " Keep your " + streak + "-meet streak alive 🔥" : when;
                if (Notifier.show(c, Notifier.KIND_EVE, t, body, "progress", null)) p.edit().putString("eveReminderFor", id).apply();
                return;
            }
        }

        // Month in review (first days of the month).
        int dom = now.get(Calendar.DAY_OF_MONTH);
        String monthKey = String.format(Locale.ROOT, "%04d-%02d", now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1);
        if (dom <= 3 && hour >= 10 && hour < 21 && !monthKey.equals(p.getString("reviewFor", ""))) {
            Calendar prev = Store.now();
            prev.add(Calendar.MONTH, -1);
            String monthName = prev.getDisplayName(Calendar.MONTH, Calendar.LONG, Locale.ENGLISH);
            if (Notifier.show(c, "review", "Your " + monthName + " in review ✨", "Speeches, roles, awards and attendance. Tap to see and share.", "review", null)) {
                p.edit().putString("reviewFor", monthKey).apply();
            }
            return;
        }

        // Mentor check-in every two weeks.
        String mentor = s.optString("mentorName", "");
        if (!mentor.isEmpty() && hour >= 11 && hour < 20 && nowMs - p.getLong("mentorReminderAt", 0) > 14L * 24 * 3600 * 1000) {
            Notifier.Extra extra = new Notifier.Extra();
            extra.linkLabel = "Message on WhatsApp";
            extra.linkUrl = "https://wa.me/?text=" + Uri.encode("Hi " + mentor.split(" ")[0] + "! Quick check-in about my speech journey. Got a few minutes this week?");
            if (Notifier.show(c, "mentor", "Check in with your mentor " + mentor.split(" ")[0] + " 🤝",
                    "A quick message keeps your speech journey on track.", "mentorship", extra)) {
                p.edit().putLong("mentorReminderAt", nowMs).apply();
            }
        }
    }

    /** For the widget: "Sun 6 Dec · 5:30 PM". */
    static String whenLabel(JSONObject meet, String defaultTime) {
        long start = Store.meetStart(meet, defaultTime);
        if (start <= 0) return "";
        Calendar cal = Calendar.getInstance(Store.IST, Locale.ENGLISH);
        cal.setTimeInMillis(start);
        String day = Store.day(start).equals(Store.today()) ? "Today"
                : Store.day(start).equals(Store.tomorrow()) ? "Tomorrow"
                : cal.getDisplayName(Calendar.DAY_OF_WEEK, Calendar.SHORT, Locale.ENGLISH) + " " + cal.get(Calendar.DAY_OF_MONTH) + " "
                + cal.getDisplayName(Calendar.MONTH, Calendar.SHORT, Locale.ENGLISH);
        return day + " · " + Store.timeLabel(start);
    }

    static List<String> list(JSONArray a) {
        List<String> out = new ArrayList<>();
        if (a != null) for (int i = 0; i < a.length(); i++) out.add(a.optString(i));
        return out;
    }
}
