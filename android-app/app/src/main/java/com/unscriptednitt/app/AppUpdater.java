package com.unscriptednitt.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Finds and downloads new versions of the app from the GitHub Releases page.
 *
 * Each GitHub build publishes a release tagged "app-v1.0.N", where N is also
 * the app's versionCode. GitHub's ".../releases/latest" address redirects to
 * the newest tag, so reading that redirect tells us the newest build number
 * without using GitHub's rate-limited API.
 *
 * Plain Java (no Android classes) so it can be tested off-device.
 */
final class AppUpdater {

    interface Progress {
        void onProgress(int percent);
    }

    private static final Pattern TAG = Pattern.compile("/releases/tag/app-v1\\.0\\.(\\d+)/?(?:[?#].*)?$");
    private static final long MAX_APK_BYTES = 200L * 1024 * 1024;

    private final String latestUrl;
    private final String downloadUrlPattern;

    /**
     * @param latestUrl          e.g. https://github.com/OWNER/REPO/releases/latest
     * @param downloadUrlPattern e.g. https://github.com/OWNER/REPO/releases/download/app-v1.0.%d/Unscripted.apk
     */
    AppUpdater(String latestUrl, String downloadUrlPattern) {
        this.latestUrl = latestUrl;
        this.downloadUrlPattern = downloadUrlPattern;
    }

    /** The newest published build number, or -1 if it can't be found. Background thread. */
    int latestBuild() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(latestUrl).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setUseCaches(false);
            c.setRequestProperty("User-Agent", "UnscriptedApp");
            int code = c.getResponseCode();
            String location = c.getHeaderField("Location");
            if (code / 100 != 3 || location == null) return -1;
            Matcher m = TAG.matcher(location);
            return m.find() ? Integer.parseInt(m.group(1)) : -1;
        } catch (IOException | RuntimeException e) {
            return -1;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Downloads the APK for a build into {@code dir}. Background thread. */
    File download(int build, File dir, Progress progress) throws IOException {
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no download folder");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
            f.delete();

        File part = new File(dir, "Unscripted-" + build + ".apk.part");
        File apk = new File(dir, "Unscripted-" + build + ".apk");
        HttpURLConnection c = (HttpURLConnection) new URL(String.format(Locale.ROOT, downloadUrlPattern, build)).openConnection();
        try {
            c.setInstanceFollowRedirects(true);
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "UnscriptedApp");
            if (c.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IOException("HTTP " + c.getResponseCode());
            long length = c.getContentLength();
            long done = 0;
            int lastPercent = -1;
            byte[] buf = new byte[32 * 1024];
            try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    done += n;
                    if (done > MAX_APK_BYTES) throw new IOException("download too large");
                    if (length > 0 && progress != null) {
                        int percent = (int) (done * 100 / length);
                        if (percent != lastPercent) { lastPercent = percent; progress.onProgress(percent); }
                    }
                }
            }
            if (length > 0 && done != length) throw new IOException("incomplete download");
        } finally {
            c.disconnect();
        }
        if (!looksLikeApk(part)) {
            //noinspection ResultOfMethodCallIgnored
            part.delete();
            throw new IOException("not an APK");
        }
        if (!part.renameTo(apk)) throw new IOException("could not save");
        return apk;
    }

    /** APKs are zip files: at least 100 KB, starting with "PK". */
    private static boolean looksLikeApk(File f) throws IOException {
        if (f.length() < 100 * 1024) return false;
        try (InputStream in = new FileInputStream(f)) {
            return in.read() == 'P' && in.read() == 'K';
        }
    }
}
