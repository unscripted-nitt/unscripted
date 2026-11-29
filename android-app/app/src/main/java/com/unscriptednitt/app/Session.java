package com.unscriptednitt.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/**
 * The signed-in member, for features that work while the app is closed
 * (chat quick replies, reminders, the widget). The dashboard passes the
 * login's refresh token here; it is exchanged for short-lived ID tokens with
 * Firebase's token service, and Firestore is called through its REST API
 * under the member's own security rules.
 */
final class Session {

    static final String API_KEY = "AIzaSyD0XLC9q_H0R0oWbTntzB2uUv8Y8fog7LA";
    static final String FIRESTORE = "https://firestore.googleapis.com/v1/projects/unscripted-website/databases/(default)/documents";
    private static final String REFERER = "https://unscripted-website.vercel.app/";

    private Session() {}

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences("unscripted-session", Context.MODE_PRIVATE);
    }

    static void save(Context c, String uid, String name, String photo, String refreshToken) {
        SharedPreferences.Editor e = p(c).edit();
        if (!uid.equals(p(c).getString("uid", ""))) e.remove("idToken").remove("idExp");
        e.putString("uid", uid).putString("name", name).putString("photo", photo);
        if (refreshToken != null && !refreshToken.isEmpty()) e.putString("refresh", refreshToken);
        e.apply();
    }

    static void clear(Context c) {
        p(c).edit().clear().apply();
    }

    static String uid(Context c) { return p(c).getString("uid", ""); }
    static String name(Context c) { return p(c).getString("name", "Member"); }
    static String photo(Context c) { return p(c).getString("photo", ""); }
    static boolean signedIn(Context c) { return !uid(c).isEmpty() && !p(c).getString("refresh", "").isEmpty(); }

    /** A valid ID token, refreshing it if needed. Network: call off the main thread. */
    static synchronized String idToken(Context c) throws IOException {
        SharedPreferences sp = p(c);
        String token = sp.getString("idToken", "");
        if (!token.isEmpty() && System.currentTimeMillis() < sp.getLong("idExp", 0) - 60_000) return token;
        String refresh = sp.getString("refresh", "");
        if (refresh.isEmpty()) throw new IOException("not signed in");
        String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8");
        JSONObject res = request("POST", "https://securetoken.googleapis.com/v1/token?key=" + API_KEY, null,
                "application/x-www-form-urlencoded", body);
        String id = res.optString("id_token", "");
        if (id.isEmpty()) throw new IOException("token refresh failed");
        long exp = System.currentTimeMillis() + res.optLong("expires_in", 3600) * 1000;
        sp.edit().putString("idToken", id).putLong("idExp", exp)
                .putString("refresh", res.optString("refresh_token", refresh)).apply();
        return id;
    }

    // ── Firestore REST ───────────────────────────────────────────────

    static JSONArray runQuery(Context c, JSONObject structuredQuery) throws IOException {
        String body = obj("structuredQuery", structuredQuery).toString();
        String raw = requestRaw("POST", FIRESTORE + ":runQuery", idToken(c), "application/json", body);
        try { return new JSONArray(raw); } catch (Exception e) { throw new IOException("bad response"); }
    }

    static JSONObject getDoc(Context c, String path) throws IOException {
        return request("GET", FIRESTORE + "/" + path, idToken(c), null, null);
    }

    /** Creates a document with a Firestore-style 20-character id. */
    static void createDoc(Context c, String collection, JSONObject fields) throws IOException {
        String id = autoId();
        String body = obj("fields", fields).toString();
        request("POST", FIRESTORE + "/" + collection + "?documentId=" + id, idToken(c), "application/json", body);
    }

    /** Creates or updates only the given fields of a document. */
    static void patchDoc(Context c, String path, JSONObject fields) throws IOException {
        StringBuilder url = new StringBuilder(FIRESTORE + "/" + path + "?");
        java.util.Iterator<String> keys = fields.keys();
        while (keys.hasNext()) url.append("updateMask.fieldPaths=").append(URLEncoder.encode(keys.next(), "UTF-8")).append('&');
        request("PATCH", url.toString(), idToken(c), "application/json", obj("fields", fields).toString());
    }

    static String autoId() {
        String chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        SecureRandom r = new SecureRandom();
        StringBuilder sb = new StringBuilder(20);
        for (int i = 0; i < 20; i++) sb.append(chars.charAt(r.nextInt(chars.length())));
        return sb.toString();
    }

    // ── HTTP ─────────────────────────────────────────────────────────

    private static JSONObject request(String method, String url, String bearer, String type, String body) throws IOException {
        String raw = requestRaw(method, url, bearer, type, body);
        try { return raw.isEmpty() ? new JSONObject() : new JSONObject(raw); } catch (Exception e) { throw new IOException("bad response"); }
    }

    private static String requestRaw(String method, String url, String bearer, String type, String body) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setRequestMethod(method);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("Referer", REFERER);
            if (bearer != null) conn.setRequestProperty("Authorization", "Bearer " + bearer);
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", type);
                try (OutputStream os = conn.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            int code = conn.getResponseCode();
            InputStream in = code < 400 ? conn.getInputStream() : conn.getErrorStream();
            String text = in == null ? "" : readAll(in);
            if (code >= 400) throw new IOException("HTTP " + code);
            return text;
        } finally {
            conn.disconnect();
        }
    }

    private static String readAll(InputStream in) throws IOException {
        try (InputStream is = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }

    // ── value helpers ────────────────────────────────────────────────

    static JSONObject obj(String key, Object value) {
        JSONObject o = new JSONObject();
        try { o.put(key, value); } catch (org.json.JSONException ignored) { /* key is never null */ }
        return o;
    }

    static JSONObject str(String v) { return obj("stringValue", v == null ? "" : v); }
    static JSONObject nul() { return obj("nullValue", JSONObject.NULL); }
    static JSONObject now() {
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.ROOT);
        f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return obj("timestampValue", f.format(new java.util.Date()));
    }
    static JSONObject emptyArray() { return obj("arrayValue", new JSONObject()); }

    /** Plain value of a Firestore REST field (strings, numbers, booleans, timestamps as ms). */
    static Object value(JSONObject v) {
        if (v == null) return null;
        if (v.has("stringValue")) return v.optString("stringValue");
        if (v.has("integerValue")) return Long.parseLong(v.optString("integerValue", "0"));
        if (v.has("doubleValue")) return v.optDouble("doubleValue");
        if (v.has("booleanValue")) return v.optBoolean("booleanValue");
        if (v.has("timestampValue")) return parseTime(v.optString("timestampValue"));
        return null;
    }

    static long parseTime(String iso) {
        try {
            String s = iso.replaceAll("\\.(\\d{3})\\d*Z$", ".$1Z");
            if (!s.contains(".")) s = s.replace("Z", ".000Z");
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.ROOT);
            f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
            return f.parse(s).getTime();
        } catch (Exception e) {
            return 0;
        }
    }
}
