package com.unscriptednitt.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Small shared store for the app's background features: the signed-in
 * member, the latest dashboard snapshot (next meet, role, rank, streak...),
 * and bookkeeping for reminders and the one-notification-a-day rule.
 */
final class Store {

    static final TimeZone IST = TimeZone.getTimeZone("Asia/Kolkata");
    static final String DEFAULT_MEET_TIME = "17:30";

    private Store() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences("unscripted-app", Context.MODE_PRIVATE);
    }

    // ── snapshot from the dashboard ──────────────────────────────────

    static JSONObject snapshot(Context c) {
        try {
            return new JSONObject(prefs(c).getString("snapshot", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static void saveSnapshot(Context c, JSONObject s) {
        prefs(c).edit().putString("snapshot", s.toString()).apply();
    }

    /** Merges fresh next-meet details (from a background refresh) into the snapshot. */
    static void saveNextMeet(Context c, JSONObject meet, String defaultTime) {
        JSONObject s = snapshot(c);
        try {
            if (meet == null) s.remove("nextMeet"); else s.put("nextMeet", meet);
            if (defaultTime != null) s.put("defaultTime", defaultTime);
            s.put("meetCheckedAt", System.currentTimeMillis());
        } catch (Exception ignored) { /* keep old */ }
        saveSnapshot(c, s);
    }

    // ── time helpers (IST) ───────────────────────────────────────────

    static Calendar now() {
        return Calendar.getInstance(IST, Locale.ENGLISH);
    }

    /** "2026-11-29" for the given time in IST. */
    static String day(long ms) {
        Calendar cal = Calendar.getInstance(IST, Locale.ENGLISH);
        cal.setTimeInMillis(ms);
        return String.format(Locale.ROOT, "%04d-%02d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1, cal.get(Calendar.DAY_OF_MONTH));
    }

    static String today() {
        return day(System.currentTimeMillis());
    }

    static String tomorrow() {
        return day(System.currentTimeMillis() + 24L * 3600 * 1000);
    }

    /** Start time of a meet in ms: its date (IST day) at "HH:mm". */
    static long meetStart(JSONObject meet, String defaultTime) {
        long date = meet.optLong("dateMs", 0);
        if (date <= 0) return 0;
        String t = meet.optString("startTime", "");
        if (!t.matches("\\d{1,2}:\\d{2}")) t = defaultTime != null && defaultTime.matches("\\d{1,2}:\\d{2}") ? defaultTime : DEFAULT_MEET_TIME;
        String[] hm = t.split(":");
        Calendar cal = Calendar.getInstance(IST, Locale.ENGLISH);
        cal.setTimeInMillis(date);
        cal.set(Calendar.HOUR_OF_DAY, Integer.parseInt(hm[0]));
        cal.set(Calendar.MINUTE, Integer.parseInt(hm[1]));
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    static String timeLabel(long ms) {
        Calendar cal = Calendar.getInstance(IST, Locale.ENGLISH);
        cal.setTimeInMillis(ms);
        int h = cal.get(Calendar.HOUR_OF_DAY);
        int m = cal.get(Calendar.MINUTE);
        String ampm = h >= 12 ? "PM" : "AM";
        int h12 = h % 12 == 0 ? 12 : h % 12;
        return m == 0 ? h12 + " " + ampm : String.format(Locale.ROOT, "%d:%02d %s", h12, m, ampm);
    }

    static String rolesText(JSONObject meet) {
        JSONArray roles = meet == null ? null : meet.optJSONArray("roles");
        if (roles == null || roles.length() == 0) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < roles.length(); i++) {
            if (i > 0) sb.append(i == roles.length() - 1 ? " & " : ", ");
            sb.append(roles.optString(i));
        }
        return sb.toString();
    }
}
