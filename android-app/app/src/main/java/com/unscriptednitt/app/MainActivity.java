package com.unscriptednitt.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The whole app is one full-screen WebView showing the live Unscripted website.
 * Because it runs the website's own code, it talks to the same Firebase
 * database, and every website deploy reaches app users automatically.
 *
 * Everything below exists to make website features behave like an app:
 * back button, file uploads, CSV downloads, links to other apps, pop-up
 * dialogs, full-screen video and an offline screen.
 */
public class MainActivity extends AppCompatActivity {

    /** The page the app opens. */
    private static final String HOME_URL = "https://unscripted-website.vercel.app/";
    private static final String SITE_ORIGIN = "https://unscripted-website.vercel.app";

    /** Pages on these hosts stay inside the app; every other link opens in its own app or the browser. */
    private static final Set<String> APP_HOSTS = new HashSet<>(Arrays.asList(
            "unscripted-website.vercel.app",
            "unscripted-website.firebaseapp.com",
            "unscripted-website.web.app"
    ));

    private static final String RETRY_URL = "unscripted-app://retry";

    /**
     * Runs on every page of the site, before the site's own scripts. Android's
     * WebView can't save files made in the page (the admin "Export CSV"
     * button), so this catches those downloads and passes the file to the app.
     */
    private static final String DOWNLOAD_HOOK_JS =
            "(function(){\n" +
            "  if (window.__unscriptedHook || !window.UnscriptedApp) return;\n" +
            "  window.__unscriptedHook = true;\n" +
            "  function send(href, name){\n" +
            "    fetch(href).then(function(r){ return r.blob(); }).then(function(b){\n" +
            "      var fr = new FileReader();\n" +
            "      fr.onload = function(){\n" +
            "        var s = String(fr.result), i = s.indexOf(',');\n" +
            "        window.UnscriptedApp.postMessage(JSON.stringify({type:'download', name:name || 'download',\n" +
            "          mime: b.type || 'application/octet-stream', data: i >= 0 ? s.substring(i + 1) : ''}));\n" +
            "      };\n" +
            "      fr.readAsDataURL(b);\n" +
            "    }).catch(function(){ window.UnscriptedApp.postMessage(JSON.stringify({type:'downloadError'})); });\n" +
            "  }\n" +
            "  function handle(a){\n" +
            "    var href = a.href || '';\n" +
            "    if (a.hasAttribute('download') && (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0)) {\n" +
            "      send(href, a.getAttribute('download')); return true;\n" +
            "    }\n" +
            "    return false;\n" +
            "  }\n" +
            "  var origClick = HTMLAnchorElement.prototype.click;\n" +
            "  HTMLAnchorElement.prototype.click = function(){ if (handle(this)) return; return origClick.apply(this, arguments); };\n" +
            "  document.addEventListener('click', function(e){\n" +
            "    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;\n" +
            "    if (a && handle(a)) e.preventDefault();\n" +
            "  }, true);\n" +
            "})();";

    private WebView webView;
    private FrameLayout root;
    private boolean pageReady = false;
    private String failedUrl = null;
    private boolean showingOffline = false;

    private ValueCallback<Uri[]> fileCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private ActivityResultLauncher<String> storagePermissionLauncher;
    private PendingDownload pendingDownload;

    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    private static final class PendingDownload {
        final String name, mime;
        final byte[] bytes;
        PendingDownload(String name, String mime, byte[] bytes) { this.name = name; this.mime = mime; this.bytes = bytes; }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);

        // Keep the logo on screen until the first page has loaded (at most 5 s).
        final long start = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() -> !pageReady && SystemClock.uptimeMillis() - start < 5000);

        registerLaunchers();
        buildLayout();
        configureWebView();
        registerBackButton();

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(HOME_URL);
        }
    }

    // ---------------------------------------------------------------- layout

    private void buildLayout() {
        // Draw behind the status and navigation bars, then pad the content so
        // nothing is hidden under them or under the keyboard.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0E0C0A"));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0E0C0A"));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets sys = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(sys.left, sys.top, sys.right, Math.max(sys.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
    }

    // --------------------------------------------------------------- webview

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);        // Firebase keeps the login here
        s.setDatabaseEnabled(true);
        s.setSupportMultipleWindows(true);   // so target="_blank" links reach onCreateWindow
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setUserAgentString(s.getUserAgentString() + " UnscriptedApp/" + BuildConfig.VERSION_NAME);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true); // YouTube embeds

        // Both of these are limited to pages on the Unscripted site, so
        // embedded YouTube players or other sites can't use them.
        Set<String> origins = Collections.singleton(SITE_ORIGIN);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "UnscriptedApp", origins,
                    (view, message, sourceOrigin, isMainFrame, reply) -> {
                        if (isMainFrame && message.getData() != null) onPageMessage(message.getData());
                    });
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(webView, DOWNLOAD_HOOK_JS, origins);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return routeUrl(request.getUrl(), false);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (url != null && url.startsWith("http")) showingOffline = false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    failedUrl = request.getUrl().toString();
                    showOfflinePage();
                }
            }
        });

        webView.setWebChromeClient(new ChromeClient());

        // Links to real files (not made in the page) go to the browser,
        // which already knows how to download them.
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) -> {
            if (url.startsWith("http://") || url.startsWith("https://")) {
                openExternal(Uri.parse(url));
            } else if (!url.startsWith("blob:") && !url.startsWith("data:")) {
                toast("This file can't be downloaded in the app.");
            }
            // blob: and data: files are handled by DOWNLOAD_HOOK_JS.
        });
    }

    /**
     * Decides where a link opens. Returns true when the app handled it
     * (so the WebView should not load it), false to load it in the WebView.
     */
    private boolean routeUrl(Uri uri, boolean fromNewWindow) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);

        if (uri.toString().equals(RETRY_URL)) {
            webView.loadUrl(failedUrl != null ? failedUrl : HOME_URL);
            return true;
        }
        if ((scheme.equals("https") || scheme.equals("http")) && APP_HOSTS.contains(host)) {
            if (fromNewWindow) webView.loadUrl(uri.toString());
            return fromNewWindow;
        }
        if (scheme.equals("about") || scheme.equals("blob") || scheme.equals("data") || scheme.equals("javascript")) {
            return false;
        }
        openExternal(uri);
        return true;
    }

    /** Opens YouTube, Instagram, WhatsApp, Google Drive, mail links etc. in their own apps. */
    private void openExternal(Uri uri) {
        try {
            Intent intent;
            if ("intent".equalsIgnoreCase(uri.getScheme())) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
                try {
                    startActivity(intent);
                } catch (ActivityNotFoundException e) {
                    String fallback = intent.getStringExtra("browser_fallback_url");
                    if (fallback != null) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(fallback)));
                    else toast("No app found to open this link.");
                }
                return;
            }
            intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            toast("No app found to open this link.");
        } catch (Exception e) {
            toast("Couldn't open this link.");
        }
    }

    private void showOfflinePage() {
        String html;
        try (InputStream in = getAssets().open("offline.html")) {
            byte[] buf = new byte[in.available()];
            int read = 0;
            while (read < buf.length) {
                int n = in.read(buf, read, buf.length - read);
                if (n < 0) break;
                read += n;
            }
            html = new String(buf, 0, read, StandardCharsets.UTF_8);
        } catch (Exception e) {
            html = "<html><body style='background:#0E0C0A;color:#fff;font-family:sans-serif;text-align:center;padding-top:40vh'>"
                    + "You're offline.<br><br><a style='color:#FF570E' href='" + RETRY_URL + "'>Try again</a></body></html>";
        }
        showingOffline = true;
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    // ------------------------------------------------------- chrome client

    private class ChromeClient extends WebChromeClient {

        /** target="_blank" links and window.open(): find the URL, then route it. */
        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            final WebView catcher = new WebView(MainActivity.this);
            catcher.setWebViewClient(new WebViewClient() {
                private boolean done = false;

                private void take(String url) {
                    if (done || url == null || url.equals("about:blank")) return;
                    done = true;
                    routeUrl(Uri.parse(url), true);
                    main.post(catcher::destroy);
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    take(r.getUrl().toString());
                    return true;
                }

                @Override
                public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                    if (url == null || url.equals("about:blank")) return;
                    v.stopLoading();
                    take(url);
                }
            });
            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(catcher);
            resultMsg.sendToTarget();
            return true;
        }

        /** File inputs: member photos, gallery images and Excel/CSV imports. */
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;

            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(pickMimeType(params.getAcceptTypes()));
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            try {
                fileChooserLauncher.launch(Intent.createChooser(intent, "Choose a file"));
                return true;
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                toast("No app found to pick files.");
                return false;
            }
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setOnCancelListener(d -> result.confirm())
                    .show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
            final EditText input = new EditText(MainActivity.this);
            if (defaultValue != null) input.setText(defaultValue);
            int pad = (int) (20 * getResources().getDisplayMetrics().density);
            FrameLayout box = new FrameLayout(MainActivity.this);
            box.setPadding(pad, 0, pad, 0);
            box.addView(input);
            new AlertDialog.Builder(MainActivity.this)
                    .setTitle(R.string.app_name)
                    .setMessage(message)
                    .setView(box)
                    .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm(input.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                    .setOnCancelListener(d -> result.cancel())
                    .show();
            return true;
        }

        /** Full-screen YouTube videos. */
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreenView != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreenView = view;
            fullscreenCallback = callback;
            ((FrameLayout) getWindow().getDecorView()).addView(view, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.hide(WindowInsetsCompat.Type.systemBars());
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }

        @Override
        public void onHideCustomView() {
            exitFullscreen();
        }
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        ((FrameLayout) getWindow().getDecorView()).removeView(fullscreenView);
        fullscreenView = null;
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
                .show(WindowInsetsCompat.Type.systemBars());
        if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    /** "image/*" stays as it is; file extensions like ".xlsx,.csv" become "any file". */
    private static String pickMimeType(String[] accept) {
        if (accept == null) return "*/*";
        String chosen = null;
        for (String a : accept) {
            if (a == null) continue;
            for (String part : a.split(",")) {
                String t = part.trim().toLowerCase(Locale.ROOT);
                if (t.isEmpty()) continue;
                if (!t.contains("/")) return "*/*";
                if (chosen == null) chosen = t;
                else if (!chosen.equals(t)) return "*/*";
            }
        }
        return chosen == null ? "*/*" : chosen;
    }

    // ------------------------------------------------------------ launchers

    private void registerLaunchers() {
        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(), result -> {
                    if (fileCallback == null) return;
                    Uri[] uris = null;
                    Intent data = result.getData();
                    if (result.getResultCode() == RESULT_OK && data != null) {
                        ClipData clip = data.getClipData();
                        if (clip != null && clip.getItemCount() > 0) {
                            uris = new Uri[clip.getItemCount()];
                            for (int i = 0; i < clip.getItemCount(); i++) uris[i] = clip.getItemAt(i).getUri();
                        } else if (data.getData() != null) {
                            uris = new Uri[]{data.getData()};
                        }
                    }
                    fileCallback.onReceiveValue(uris);
                    fileCallback = null;
                });

        storagePermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> {
                    PendingDownload p = pendingDownload;
                    pendingDownload = null;
                    if (p == null) return;
                    if (granted) saveDownload(p);
                    else toast("Storage permission is needed to save the file.");
                });
    }

    // ------------------------------------------------------------ downloads

    private void onPageMessage(String json) {
        try {
            JSONObject msg = new JSONObject(json);
            String type = msg.optString("type");
            if (type.equals("downloadError")) {
                toast("Couldn't save the file.");
            } else if (type.equals("download")) {
                String name = safeFileName(msg.optString("name", "download"));
                String mime = msg.optString("mime", "application/octet-stream");
                String data = msg.optString("data", "");
                io.execute(() -> {
                    byte[] bytes;
                    try {
                        bytes = Base64.decode(data, Base64.DEFAULT);
                    } catch (IllegalArgumentException e) {
                        main.post(() -> toast("Couldn't save the file."));
                        return;
                    }
                    PendingDownload p = new PendingDownload(name, mime, bytes);
                    main.post(() -> startDownload(p));
                });
            }
        } catch (Exception ignored) {
            // Not a message from our hook.
        }
    }

    private void startDownload(PendingDownload p) {
        if (Build.VERSION.SDK_INT < 29 && ContextCompat.checkSelfPermission(this,
                Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingDownload = p;
            storagePermissionLauncher.launch(Manifest.permission.WRITE_EXTERNAL_STORAGE);
            return;
        }
        saveDownload(p);
    }

    /** Saves to the phone's Downloads folder. */
    private void saveDownload(PendingDownload p) {
        io.execute(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, p.name);
                    v.put(MediaStore.Downloads.MIME_TYPE, p.mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new IllegalStateException("insert failed");
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) throw new IllegalStateException("no stream");
                        os.write(p.bytes);
                    }
                } else {
                    File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("no Downloads folder");
                    File f = uniqueFile(dir, p.name);
                    try (FileOutputStream os = new FileOutputStream(f)) {
                        os.write(p.bytes);
                    }
                }
                main.post(() -> toast("Saved to Downloads: " + p.name));
            } catch (Exception e) {
                main.post(() -> toast("Couldn't save the file."));
            }
        });
    }

    private static File uniqueFile(File dir, String name) {
        File f = new File(dir, name);
        if (!f.exists()) return f;
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        String ext = dot > 0 ? name.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            f = new File(dir, base + " (" + i + ")" + ext);
            if (!f.exists()) return f;
        }
        return new File(dir, base + "-" + System.currentTimeMillis() + ext);
    }

    private static String safeFileName(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        if (n.isEmpty()) n = "download";
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }

    // ---------------------------------------------------------- back button

    private void registerBackButton() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (fullscreenView != null) {
                    exitFullscreen();
                } else if (!showingOffline && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }

    // ------------------------------------------------------------ lifecycle

    @Override
    protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override
    protected void onPause() {
        webView.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        io.shutdown();
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
        }
        super.onDestroy();
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }
}
