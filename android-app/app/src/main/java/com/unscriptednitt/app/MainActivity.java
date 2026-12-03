package com.unscriptednitt.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.view.WindowManager;
import android.os.Bundle;
import android.app.ActivityManager;
import android.os.PowerManager;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.ServiceWorkerClientCompat;
import androidx.webkit.ServiceWorkerControllerCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.zxing.BarcodeFormat;
import com.journeyapps.barcodescanner.BarcodeEncoder;
import com.journeyapps.barcodescanner.ScanContract;
import com.journeyapps.barcodescanner.ScanOptions;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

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

    /**
     * The page the app opens. "app-launch" tells the app's own start screen
     * that the app was just opened, so a signed-in member goes straight to
     * their dashboard.
     */
    private static final String HOME_URL = "https://unscripted-website.vercel.app/?app-launch=1";
    private static final String SITE_ORIGIN = "https://unscripted-website.vercel.app";
    private static final String SITE_HOST = "unscripted-website.vercel.app";

    /**
     * The website's public pages are replaced by the app's own screens
     * (app/src/main/assets/app). They are served at the website's address so
     * they share the website's login. Dashboards still come from the website.
     */
    private static final Set<String> SHELL_PAGES = new HashSet<>(Arrays.asList(
            "/", "/index.html",
            "/pages/login.html", "/pages/login",
            "/pages/members.html", "/pages/members",
            "/pages/videos.html", "/pages/videos"
    ));
    private static final String SHELL_ASSET_PREFIX = "/app/";

    // Automatic updates. The repository must stay public for these to work;
    // if it can't be reached the app simply keeps what it has.
    private static final String REPO = "unscripted-nitt/unscripted";
    /** Where updated screen files are downloaded from (the same files built into the APK). */
    private static final String SHELL_UPDATE_URL =
            "https://raw.githubusercontent.com/" + REPO + "/main/android-app/app/src/main/assets/app/";
    private static final String RELEASES_LATEST_URL = "https://github.com/" + REPO + "/releases/latest";
    private static final String RELEASE_APK_URL = "https://github.com/" + REPO + "/releases/download/app-v1.0.%d/Unscripted.apk";
    private static final long HOUR_MS = 60L * 60 * 1000;

    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html");
        MIME.put("js", "text/javascript");
        MIME.put("css", "text/css");
        MIME.put("json", "application/json");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("svg", "image/svg+xml");
        MIME.put("woff2", "font/woff2");
    }

    /** Tells the app the page's background colour, so the status bar area matches it (light or dark theme). */
    /**
     * On the dashboards (member, admin, guest), loads the app's phone layout
     * from assets/app (dash.css, dash.js). The website's own code still does
     * all the work; this only changes how it looks and is navigated. The page
     * stays hidden for a moment until the layout is ready (at most 2.5 s, so
     * if anything goes wrong the website's normal layout shows instead).
     */
    private static final String DASH_HOOK_JS =
            "(function(){\n" +
            "  var p = location.pathname;\n" +
            "  var kind = /\\/pages\\/admin-dashboard(\\.html)?$/.test(p) ? 'admin'\n" +
            "    : /\\/pages\\/guest-dashboard(\\.html)?$/.test(p) ? 'guest'\n" +
            "    : /\\/pages\\/dashboard(\\.html)?$/.test(p) ? 'member' : '';\n" +
            "  if (!kind || window.__uxHook) return;\n" +
            "  window.__uxHook = true;\n" +
            "  var hide = document.createElement('style');\n" +
            "  hide.textContent = 'html.ux-app:not(.ux-ready) body{opacity:0}';\n" +
            "  function inject(){\n" +
            "    var r = document.documentElement;\n" +
            "    if (!r) return false;\n" +
            "    r.classList.add('ux-app');\n" +
            "    r.setAttribute('data-ux', kind);\n" +
            "    var parent = document.head || r;\n" +
            "    parent.appendChild(hide);\n" +
            "    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/app/dash.css'; parent.appendChild(l);\n" +
            "    var s = document.createElement('script'); s.src = '/app/dash.js'; parent.appendChild(s);\n" +
            "    setTimeout(function(){ if (hide.parentNode) hide.parentNode.removeChild(hide); }, 2500);\n" +
            "    return true;\n" +
            "  }\n" +
            "  if (!inject()) {\n" +
            "    var mo = new MutationObserver(function(){ if (inject()) mo.disconnect(); });\n" +
            "    mo.observe(document, {childList:true, subtree:true});\n" +
            "  }\n" +
            "})();";

    private static final String BAR_HOOK_JS =
            "(function(){\n" +
            "  if (window.__unscriptedBar || !window.UnscriptedApp) return;\n" +
            "  window.__unscriptedBar = true;\n" +
            "  function report(){\n" +
            "    try {\n" +
            "      var c = document.body ? getComputedStyle(document.body).backgroundColor : '';\n" +
            "      if (!c || c === 'transparent' || /rgba\\(0, 0, 0, 0\\)/.test(c)) c = getComputedStyle(document.documentElement).backgroundColor;\n" +
            "      window.UnscriptedApp.postMessage(JSON.stringify({type:'bar', color:c}));\n" +
            "    } catch (e) {}\n" +
            "  }\n" +
            "  function later(){ setTimeout(report, 60); setTimeout(report, 400); }\n" +
            "  document.addEventListener('DOMContentLoaded', later);\n" +
            "  window.addEventListener('load', later);\n" +
            "  new MutationObserver(later).observe(document, {attributes:true, subtree:true, attributeFilter:['data-theme']});\n" +
            "})();";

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
    private boolean bridgeSupported = false;
    private boolean clearHistoryAfterNextPage = false;
    private String failedUrl = null;
    private boolean showingOffline = false;

    private ValueCallback<Uri[]> fileCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private ActivityResultLauncher<String> storagePermissionLauncher;
    private ActivityResultLauncher<Intent> installPermissionLauncher;

    private ShellUpdater shellUpdater;
    private final AppUpdater appUpdater = new AppUpdater(RELEASES_LATEST_URL, RELEASE_APK_URL);
    private int pageLoadToken = 0;
    private boolean shellSignalSeen = false;
    private boolean updateChecksStarted = false;
    private int pendingUpdateBuild = -1;

    /** Opens a dashboard section when the app is started from a notification. */
    static final String EXTRA_SECTION = "section";
    private ActivityResultLauncher<String> notifPermissionLauncher;
    private ActivityResultLauncher<ScanOptions> scanLauncher;
    private JavaScriptReplyProxy pendingScanReply;
    private int pendingScanId;
    private JavaScriptReplyProxy pendingPushReply;
    private int pendingPushId;

    // Unscripted Arena (assets/app/arena): microphone, camera and speech-to-text.
    private ActivityResultLauncher<String> micPermissionLauncher;
    private ActivityResultLauncher<String> cameraPermissionLauncher;
    private PermissionRequest pendingWebPermission;
    private Runnable afterMicGranted;
    private Runnable afterMicDenied;
    private Runnable afterCameraGranted;
    private Runnable afterCameraDenied;
    private ArenaFace arenaFace;
    private final ArenaSpeech arenaSpeech = new ArenaSpeech();
    private ArenaAsr arenaAsr;
    private float asrRate = 16000f;
    // Contest fair play: signing key, round evidence (ArenaTrust.java). Its own thread: making a key can take a second.
    private final ExecutorService trustIo = Executors.newSingleThreadExecutor();

    private ArenaAsr asr() {
        if (arenaAsr == null) arenaAsr = new ArenaAsr(this);
        return arenaAsr;
    }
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

        // Keep the logo on screen until the first screen is ready (at most 6 s).
        // For a signed-in member that is their dashboard, so they never see a
        // flash of the start screen.
        final long start = SystemClock.uptimeMillis();
        splash.setKeepOnScreenCondition(() -> !pageReady && SystemClock.uptimeMillis() - start < 6000);

        setUpShellUpdater();
        registerLaunchers();
        buildLayout();
        configureWebView();
        registerBackButton();

        String section = sectionFrom(getIntent());
        if (section != null && !section.isEmpty()) {
            webView.loadUrl(dashboardUrl(section));
        } else if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(HOME_URL);
        }
        main.postDelayed(this::startUpdateChecks, 5000);
        Notifier.ensureChannels(this);
        ReminderWorker.schedule(this);
        if (Session.signedIn(this) && Notifier.canNotify(this)) PushRegistrar.registerInBackground(this, false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String section = sectionFrom(intent);
        if (section != null && !section.isEmpty() && webView != null) webView.loadUrl(dashboardUrl(section));
    }

    /**
     * Section to open from a tapped notification. "silence" (the meet
     * reminder) also puts the phone on vibrate, then opens the home screen.
     */
    private String sectionFrom(Intent intent) {
        String section = intent == null ? null : intent.getStringExtra(EXTRA_SECTION);
        if ("silence".equals(section)) {
            intent.removeExtra(EXTRA_SECTION);
            NotificationActionReceiver.silence(this);
            return "progress";
        }
        return section;
    }

    /** The member dashboard, opened at a section ("chat", "voting" ...). Admins and guests are redirected by the site as usual. */
    private static String dashboardUrl(String section) {
        return SITE_ORIGIN + "/pages/dashboard.html?ux=" + Uri.encode(section);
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
        // Nobody can attach Chrome's developer tools to the release app (that would allow editing rounds).
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);        // Firebase keeps the login here
        s.setDatabaseEnabled(true);
        s.setSupportMultipleWindows(true);   // so target="_blank" links reach onCreateWindow
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setAllowFileAccess(false);
        // Lets the app's short celebration sounds play (Web Audio).
        s.setMediaPlaybackRequiresUserGesture(false);
        // Offline: use the saved copy of pages (the dashboard opens from it).
        applyCacheMode();
        watchNetwork();
        // "Arena/1" tells the screens this build has the Arena's microphone/camera support.
        s.setUserAgentString(s.getUserAgentString() + " UnscriptedApp/" + BuildConfig.VERSION_NAME + " Arena/1");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true); // YouTube embeds

        // Both of these are limited to pages on the Unscripted site, so
        // embedded YouTube players or other sites can't use them.
        Set<String> origins = Collections.singleton(SITE_ORIGIN);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            bridgeSupported = true;
            WebViewCompat.addWebMessageListener(webView, "UnscriptedApp", origins,
                    (view, message, sourceOrigin, isMainFrame, reply) -> {
                        if (isMainFrame && message.getData() != null) onPageMessage(message.getData(), reply);
                    });
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(webView, DOWNLOAD_HOOK_JS, origins);
            WebViewCompat.addDocumentStartJavaScript(webView, BAR_HOOK_JS, origins);
            WebViewCompat.addDocumentStartJavaScript(webView, DASH_HOOK_JS, origins);
        }

        // The website registers a service worker; requests it makes must get
        // the app's screens too, or it would fetch the website's own pages.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)
                && WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)) {
            ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(new ServiceWorkerClientCompat() {
                @Override
                public WebResourceResponse shouldInterceptRequest(@NonNull WebResourceRequest request) {
                    return interceptShell(request);
                }
            });
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return routeUrl(request.getUrl(), false);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return interceptShell(request);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                stopArenaDevices();
                if (url != null && url.startsWith("http")) showingOffline = false;
                watchShellLoad(url);
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                // After signing in, the dashboard becomes the first page, so
                // back closes the app instead of returning to the sign-in screen.
                if (clearHistoryAfterNextPage && !isShellUrl(url)) {
                    clearHistoryAfterNextPage = false;
                    view.clearHistory();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // The app's start screen says when it is ready itself (it may
                // be about to open the dashboard instead).
                if (!bridgeSupported || !isShellUrl(url)) pageReady = true;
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

    // ------------------------------------------------------ app screens

    private static boolean isShellUrl(String url) {
        if (url == null) return false;
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) || !SITE_HOST.equals(u.getHost())) return false;
        String path = u.getPath() == null || u.getPath().isEmpty() ? "/" : u.getPath();
        return SHELL_PAGES.contains(path) || path.startsWith(SHELL_ASSET_PREFIX);
    }

    /**
     * Serves the app's own screens (from app/src/main/assets/app) in place of
     * the website's public pages. Runs on a background thread.
     */
    private WebResourceResponse interceptShell(WebResourceRequest request) {
        if (!"GET".equalsIgnoreCase(request.getMethod())) return null;
        Uri u = request.getUrl();
        if (!"https".equals(u.getScheme()) || !SITE_HOST.equals(u.getHost())) return null;
        String path = u.getPath() == null || u.getPath().isEmpty() ? "/" : u.getPath();

        String asset;
        if (SHELL_PAGES.contains(path)) {
            asset = "app/index.html";
        } else if (path.startsWith(SHELL_ASSET_PREFIX)) {
            String rel = path.substring(SHELL_ASSET_PREFIX.length());
            if (rel.isEmpty() || rel.contains("..") || rel.startsWith("/")) return notFound();
            asset = "app/" + rel;
        } else {
            return null;
        }

        String ext = asset.substring(asset.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
        boolean text = mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml");
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        try {
            File updated = shellUpdater != null ? shellUpdater.fileFor(asset.substring("app/".length())) : null;
            InputStream in = updated != null ? new FileInputStream(updated) : getAssets().open(asset);
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", headers, in);
        } catch (IOException e) {
            return notFound();
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    private static final Pattern RGB = Pattern.compile("rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)\\s*(?:,\\s*([\\d.]+)\\s*)?\\)");

    /** Colours the status/navigation bar area like the page, with readable icons. */
    private void applyBarColor(String css) {
        if (css == null || fullscreenView != null) return;
        Matcher m = RGB.matcher(css);
        if (!m.find()) return;
        try {
            if (m.group(4) != null && Float.parseFloat(m.group(4)) < 0.5f) return;
            int r = Math.min(255, Integer.parseInt(m.group(1)));
            int g = Math.min(255, Integer.parseInt(m.group(2)));
            int b = Math.min(255, Integer.parseInt(m.group(3)));
            int color = Color.rgb(r, g, b);
            root.setBackgroundColor(color);
            boolean lightPage = (0.299 * r + 0.587 * g + 0.114 * b) > 150;
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            c.setAppearanceLightStatusBars(lightPage);
            c.setAppearanceLightNavigationBars(lightPage);
            if (Build.VERSION.SDK_INT < 35) getWindow().setNavigationBarColor(color);
        } catch (NumberFormatException ignored) {
            // Not a colour we understand; keep the current one.
        }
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

        /** Microphone for the Arena's voice games (our own pages only; never the camera). */
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            String origin = request.getOrigin() == null ? "" : request.getOrigin().toString();
            boolean audioOnly = request.getResources().length > 0;
            for (String r : request.getResources()) {
                if (!PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) audioOnly = false;
            }
            if (!origin.startsWith(SITE_ORIGIN) || !audioOnly) {
                request.deny();
                return;
            }
            if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
                request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                if (pendingWebPermission != null) pendingWebPermission.deny();
                pendingWebPermission = request;
                micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
            }
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (pendingWebPermission == request) pendingWebPermission = null;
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

        notifPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> sendPushToken());

        micPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> {
                    PermissionRequest web = pendingWebPermission;
                    pendingWebPermission = null;
                    if (web != null) {
                        if (granted) web.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE}); else web.deny();
                    }
                    Runnable r = granted ? afterMicGranted : afterMicDenied;
                    afterMicGranted = null;
                    afterMicDenied = null;
                    if (r != null) r.run();
                });

        cameraPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(), granted -> {
                    Runnable r = granted ? afterCameraGranted : afterCameraDenied;
                    afterCameraGranted = null;
                    afterCameraDenied = null;
                    if (r != null) r.run();
                });

        scanLauncher = registerForActivityResult(new ScanContract(), result -> {
            JSONObject r = new JSONObject();
            try {
                r.put("replyTo", pendingScanId);
                r.put("text", result.getContents() == null ? JSONObject.NULL : result.getContents());
            } catch (Exception ignored) { /* never */ }
            if (pendingScanReply != null) pendingScanReply.postMessage(r.toString());
            pendingScanReply = null;
        });

        installPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(), result -> {
                    int build = pendingUpdateBuild;
                    pendingUpdateBuild = -1;
                    if (build > 0 && canInstallUpdates()) downloadAndInstall(build);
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

    private void onPageMessage(String json, JavaScriptReplyProxy reply) {
        try {
            JSONObject msg = new JSONObject(json);
            String type = msg.optString("type");
            if (handleAppFeature(type, msg, reply)) return;
            if (type.equals("ready")) {
                pageReady = true;
                shellSignalSeen = true;
            } else if (type.equals("resetHistory")) {
                webView.clearHistory();
            } else if (type.equals("clearHistoryAfterNextPage")) {
                clearHistoryAfterNextPage = true;
                shellSignalSeen = true;
            } else if (type.equals("bar")) {
                applyBarColor(msg.optString("color"));
            } else if (type.equals("downloadError")) {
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
        stopArenaDevices();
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
        stopArenaDevices();
        if (arenaAsr != null) arenaAsr.shutdown();
        io.shutdown();
        if (netCallback != null) {
            try { ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netCallback); } catch (Exception ignored) { }
        }
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
        }
        super.onDestroy();
    }

    // ------------------------------------------------------------ updates

    private void setUpShellUpdater() {
        File dir = new File(getFilesDir(), "shell");
        // A freshly installed APK already contains the newest screens, so
        // drop any copy downloaded for an older version of the app.
        SharedPreferences prefs = getSharedPreferences("shell-updates", MODE_PRIVATE);
        if (prefs.getInt("forBuild", -1) != BuildConfig.VERSION_CODE) {
            ShellUpdater.deleteRecursive(dir);
            prefs.edit().putInt("forBuild", BuildConfig.VERSION_CODE).apply();
        }
        shellUpdater = new ShellUpdater(dir, SHELL_UPDATE_URL);
        shellUpdater.applyPendingUpdate();
    }

    /**
     * If downloaded screens fail to start (no sign of life within 12 s), stop
     * using them, remember that version as broken and reload with the copy
     * built into the APK.
     */
    private void watchShellLoad(String url) {
        final int token = ++pageLoadToken;
        if (!isShellUrl(url)) return;
        shellSignalSeen = false;
        if (!bridgeSupported || !shellUpdater.isActive()) return;
        main.postDelayed(() -> {
            if (token != pageLoadToken || shellSignalSeen || !shellUpdater.isActive()) return;
            shellUpdater.deactivate();
            io.execute(shellUpdater::discardCurrent);
            webView.loadUrl(HOME_URL);
        }, 12000);
    }

    /** Runs once per launch, after the first screen is showing. */
    private void startUpdateChecks() {
        if (updateChecksStarted || isFinishing()) return;
        if (!pageReady) { main.postDelayed(this::startUpdateChecks, 2000); return; }
        updateChecksStarted = true;
        // Without the page bridge the app can't tell if new screens work, so it
        // only uses the built-in ones.
        if (bridgeSupported) io.execute(shellUpdater::checkForUpdate);
        checkForAppUpdate();
    }

    private void checkForAppUpdate() {
        final SharedPreferences prefs = getSharedPreferences("app-updates", MODE_PRIVATE);
        final long now = System.currentTimeMillis();
        if (now - prefs.getLong("lastCheck", 0) < 6 * HOUR_MS) return;
        if (now < prefs.getLong("snoozeUntil", 0)) return;
        prefs.edit().putLong("lastCheck", now).apply();
        io.execute(() -> {
            int latest = appUpdater.latestBuild();
            if (latest > BuildConfig.VERSION_CODE) main.post(() -> offerAppUpdate(latest));
        });
    }

    private void offerAppUpdate(int build) {
        if (isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
                .setTitle("Update available")
                .setMessage("A new version of the Unscripted app is ready. It takes a few seconds and you'll stay signed in.")
                .setPositiveButton("Update", (d, w) -> startAppUpdate(build))
                .setNegativeButton("Later", (d, w) -> getSharedPreferences("app-updates", MODE_PRIVATE).edit()
                        .putLong("snoozeUntil", System.currentTimeMillis() + 24 * HOUR_MS).apply())
                .show();
    }

    private boolean canInstallUpdates() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private void startAppUpdate(int build) {
        if (canInstallUpdates()) { downloadAndInstall(build); return; }
        // Android 8+: the user allows this app to install its own updates, once.
        new AlertDialog.Builder(this)
                .setTitle("Allow updates")
                .setMessage("Android needs your permission for Unscripted to install its own updates. "
                        + "On the next screen, turn on \"Allow from this source\", then come back.")
                .setPositiveButton("Continue", (d, w) -> {
                    pendingUpdateBuild = build;
                    try {
                        installPermissionLauncher.launch(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName())));
                    } catch (ActivityNotFoundException e) {
                        pendingUpdateBuild = -1;
                        toast("Couldn't open settings. Download the new APK from GitHub instead.");
                    }
                })
                .setNegativeButton("Not now", null)
                .show();
    }

    private void downloadAndInstall(int build) {
        int pad = (int) (22 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad / 2, pad, 0);
        final ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        bar.setMax(100);
        final TextView label = new TextView(this);
        label.setText("Starting download…");
        label.setPadding(0, pad / 3, 0, 0);
        box.addView(bar);
        box.addView(label);
        final AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Downloading update")
                .setView(box)
                .setCancelable(false)
                .show();

        final File dir = new File(getCacheDir(), "updates");
        new Thread(() -> {
            try {
                File apk = appUpdater.download(build, dir, percent -> main.post(() -> {
                    bar.setIndeterminate(false);
                    bar.setProgress(percent);
                    label.setText(percent + "%");
                }));
                main.post(() -> {
                    if (dialog.isShowing()) dialog.dismiss();
                    installApk(apk);
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (dialog.isShowing()) dialog.dismiss();
                    toast("Couldn't download the update. Please try again later.");
                });
            }
        }, "app-update").start();
    }

    private void installApk(File apk) {
        try {
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".updates", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            toast("Couldn't open the installer. Download the new APK from GitHub instead.");
        }
    }

    // ------------------------------------------------------- app features
    // Messages from the app's dashboard layer (assets/app/feat.js).

    private boolean handleAppFeature(String type, JSONObject msg, JavaScriptReplyProxy reply) {
        int id = msg.optInt("id", 0);
        // Round signing is only for the Arena's own page.
        if (type.startsWith("trust") && !onArenaPage()) return true;
        switch (type) {
            case "haptic":
                haptic(msg.optString("kind", "click"));
                return true;
            case "keepAwake":
                if (msg.optBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                return true;
            case "shareImage":
                shareImage(msg.optString("data"), msg.optString("text"));
                return true;
            case "makeQr":
                io.execute(() -> {
                    String dataUrl = "";
                    try {
                        int size = Math.max(200, Math.min(1200, msg.optInt("size", 720)));
                        Bitmap bmp = new BarcodeEncoder().encodeBitmap(msg.optString("text"), BarcodeFormat.QR_CODE, size, size);
                        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                        bmp.compress(Bitmap.CompressFormat.PNG, 100, out);
                        dataUrl = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                    } catch (Exception ignored) { /* reply with empty image */ }
                    final String result = dataUrl;
                    main.post(() -> replyTo(reply, id, "dataUrl", result));
                });
                return true;
            case "scanQr":
                pendingScanReply = reply;
                pendingScanId = id;
                scanLauncher.launch(new ScanOptions()
                        .setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                        .setPrompt("Point at the attendance QR on the admin's phone")
                        .setBeepEnabled(false)
                        .setOrientationLocked(false));
                return true;
            case "push":
                pendingPushReply = reply;
                pendingPushId = id;
                if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                        != PackageManager.PERMISSION_GRANTED && msg.optBoolean("ask", false)) {
                    notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS);
                } else if (msg.optBoolean("ask", false) && !Notifier.canNotify(this)) {
                    // Permission was refused before or notifications are switched off: open the app's notification settings.
                    try {
                        startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                                .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
                    } catch (Exception ignored) { /* old Android */ }
                    sendPushToken();
                } else {
                    sendPushToken();
                }
                return true;
            case "session":
                Session.save(this, msg.optString("uid"), msg.optString("name"), msg.optString("photo"), msg.optString("refreshToken"));
                if (Notifier.canNotify(this)) PushRegistrar.registerInBackground(this, false);
                return true;
            case "signedOut":
                Session.clear(this);
                Store.prefs(this).edit().remove("snapshot").apply();
                MeetWidget.updateAll(this);
                return true;
            case "snapshot":
                JSONObject snap = msg.optJSONObject("data");
                if (snap != null) {
                    // Keep the background-refreshed meet if the page didn't send one.
                    JSONObject old = Store.snapshot(this);
                    try {
                        if (!snap.has("nextMeet") && old.has("nextMeet")) snap.put("nextMeet", old.get("nextMeet"));
                        if (!snap.has("defaultTime") && old.has("defaultTime")) snap.put("defaultTime", old.get("defaultTime"));
                    } catch (Exception ignored) { /* keep page data */ }
                    Store.saveSnapshot(this, snap);
                    MeetWidget.updateAll(this);
                }
                return true;
            case "reliability":
                openReliabilitySettings();
                return true;
            case "arenaDevice":
                arenaDeviceInfo(reply, id);
                return true;
            case "arenaMic":
                withPermission(Manifest.permission.RECORD_AUDIO, true,
                        () -> replyBool(reply, id, "granted", true),
                        () -> replyBool(reply, id, "granted", false));
                return true;
            case "arenaFaceWarm":
                // Fetch the face model ahead of time (Google Play services, once per phone).
                ArenaFace.warmUp();
                return true;
            case "arenaFace":
                if (!msg.optBoolean("on", false)) {
                    if (arenaFace != null) arenaFace.stop();
                    return true;
                }
                final boolean mouth = msg.optBoolean("mouth", false);
                withPermission(Manifest.permission.CAMERA, false, () -> startArenaFace(reply, id, mouth), () -> replyBool(reply, id, "ok", false));
                return true;
            case "speechStart":
                withPermission(Manifest.permission.RECORD_AUDIO, true, () -> {
                    boolean ok = arenaSpeech.start(this, msg.optString("lang", "en-IN"), m -> {
                        try { reply.postMessage(m.toString()); } catch (Exception ignored) { /* page gone */ }
                    });
                    replyBool(reply, id, "ok", ok);
                }, () -> replyBool(reply, id, "ok", false));
                return true;
            case "speechStop":
                arenaSpeech.stop();
                return true;
            // Offline speech-to-text for content checks (the speech pack is downloaded once).
            case "asrStatus": {
                JSONObject st = asr().status();
                try { st.put("replyTo", id); } catch (Exception ignored) { /* never */ }
                reply.postMessage(st.toString());
                return true;
            }
            case "asrDownload":
                asr().download(m -> reply.postMessage(m.toString()));
                replyBool(reply, id, "ok", true);
                return true;
            case "asrDelete":
                asr().delete();
                replyBool(reply, id, "ok", true);
                return true;
            case "asrStart": {
                String grammar = msg.optString("grammar", "");
                float rate = (float) msg.optDouble("rate", 16000);
                asrRate = rate > 0 ? rate : 16000f;
                final ArenaTrust trust = ArenaTrust.get(this);
                boolean ok = asr().start(grammar.isEmpty() ? null : grammar, rate, m -> { trust.onAsr(m); reply.postMessage(m.toString()); });
                replyBool(reply, id, "ok", ok);
                return true;
            }
            case "asrFeed":
                try {
                    byte[] pcm = Base64.decode(msg.optString("b64", ""), Base64.DEFAULT);
                    ArenaTrust.get(this).onAudio(pcm, asrRate);
                    asr().feed(pcm);
                } catch (IllegalArgumentException ignored) { /* bad chunk */ }
                return true;
            // The app's own signing-certificate fingerprint, so admins can mark the official app (Arena contest).
            case "appSignature": {
                JSONObject r = new JSONObject();
                try {
                    r.put("replyTo", id);
                    r.put("sigs", new JSONArray(appSignatures()));
                    r.put("version", BuildConfig.VERSION_NAME);
                } catch (Exception ignored) { /* never */ }
                reply.postMessage(r.toString());
                return true;
            }
            // Contest fair play (ArenaTrust.java)
            case "trustKey":
                trustIo.execute(() -> {
                    JSONObject k = ArenaTrust.get(this).keyInfo();
                    try { k.put("replyTo", id); } catch (Exception ignored) { /* never */ }
                    main.post(() -> { try { reply.postMessage(k.toString()); } catch (Exception ignored) { /* page gone */ } });
                });
                return true;
            case "trustReset":
                trustIo.execute(() -> ArenaTrust.get(this).reset());
                return true;
            case "trustRound":
                ArenaTrust.get(this).roundStart();
                return true;
            case "trustSign": {
                final String round = msg.optString("round", "{}");
                final ArenaTrust.Snapshot ended = ArenaTrust.get(this).end(); // the round ends now
                trustIo.execute(() -> {
                    JSONObject r = ArenaTrust.get(this).sign(round, ended);
                    try { r.put("replyTo", id); } catch (Exception ignored) { /* never */ }
                    main.post(() -> { try { reply.postMessage(r.toString()); } catch (Exception ignored) { /* page gone */ } });
                });
                return true;
            }
            case "asrStop":
                if (arenaAsr != null) arenaAsr.stop();
                return true;
            case "appInfo":
                JSONObject info = new JSONObject();
                try {
                    info.put("replyTo", id);
                    info.put("version", BuildConfig.VERSION_NAME);
                    info.put("net", networkType());
                    info.put("push", !FirebaseApp.getApps(this).isEmpty());
                    info.put("notifications", Notifier.canNotify(this));
                    info.put("brand", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(java.util.Locale.ROOT));
                    info.put("batteryOk", ignoresBatteryOptimizations());
                    info.put("lastPushAt", Store.prefs(this).getLong("lastPushAt", 0));
                    info.put("tokenError", Store.prefs(this).getString("tokenError", ""));
                    info.put("channelsOn", channelsOn());
                } catch (Exception ignored) { /* never */ }
                reply.postMessage(info.toString());
                return true;
            default:
                return false;
        }
    }

    /** SHA-256 of the certificates this APK is signed with (what key attestation reports as signature digests). */
    @SuppressWarnings("deprecation")
    private java.util.List<String> appSignatures() {
        java.util.List<String> out = new java.util.ArrayList<>();
        try {
            android.content.pm.Signature[] sigs;
            if (Build.VERSION.SDK_INT >= 28) {
                android.content.pm.PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES);
                sigs = pi.signingInfo.hasMultipleSigners() ? pi.signingInfo.getApkContentsSigners() : pi.signingInfo.getSigningCertificateHistory();
            } else {
                sigs = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES).signatures;
            }
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            for (android.content.pm.Signature sg : sigs) {
                byte[] h = md.digest(sg.toByteArray());
                StringBuilder sb = new StringBuilder();
                for (byte x : h) sb.append(String.format("%02x", x & 0xff));
                out.add(sb.toString());
            }
        } catch (Exception ignored) { /* none */ }
        return out;
    }

    private boolean onArenaPage() {
        String u = webView == null ? null : webView.getUrl();
        return u != null && u.startsWith(SITE_ORIGIN + "/app/arena/");
    }

    private void replyTo(JavaScriptReplyProxy reply, int id, String key, String value) {
        try {
            JSONObject r = new JSONObject();
            r.put("replyTo", id);
            r.put(key, value);
            reply.postMessage(r.toString());
        } catch (Exception ignored) { /* page went away */ }
    }

    /** Push token for this phone (empty if push isn't set up or notifications are off). */
    private void sendPushToken() {
        final JavaScriptReplyProxy reply = pendingPushReply;
        final int id = pendingPushId;
        pendingPushReply = null;
        if (reply == null) return;
        if (FirebaseApp.getApps(this).isEmpty() || !Notifier.canNotify(this)) {
            replyTo(reply, id, "token", "");
            return;
        }
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                String token = task.isSuccessful() && task.getResult() != null ? task.getResult() : "";
                if (!token.isEmpty()) {
                    Store.prefs(this).edit().putString("pushToken", token).apply();
                    if (Session.signedIn(this)) PushRegistrar.registerInBackground(this, false);
                }
                replyTo(reply, id, "token", token);
            });
        } catch (Exception e) {
            replyTo(reply, id, "token", "");
        }
    }

    /** False if the member switched off one of the app's notification channels. */
    private boolean channelsOn() {
        if (Build.VERSION.SDK_INT < 26) return true;
        try {
            android.app.NotificationManager nm = getSystemService(android.app.NotificationManager.class);
            for (String id : new String[]{Notifier.CH_CHAT, Notifier.CH_CLUB, Notifier.CH_REMIND}) {
                android.app.NotificationChannel ch = nm.getNotificationChannel(id);
                if (ch != null && ch.getImportance() == android.app.NotificationManager.IMPORTANCE_NONE) return false;
            }
        } catch (Exception ignored) { /* assume on */ }
        return true;
    }

    // ------------------------------------------------------------ arena

    private boolean hasPermission(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    /** Runs granted/denied after asking for a permission if needed (one request at a time). */
    private void withPermission(String permission, boolean mic, Runnable granted, Runnable denied) {
        if (hasPermission(permission)) { granted.run(); return; }
        if (mic) {
            if (afterMicDenied != null) afterMicDenied.run();
            afterMicGranted = granted;
            afterMicDenied = denied;
            micPermissionLauncher.launch(permission);
        } else {
            if (afterCameraDenied != null) afterCameraDenied.run();
            afterCameraGranted = granted;
            afterCameraDenied = denied;
            cameraPermissionLauncher.launch(permission);
        }
    }

    private void replyBool(JavaScriptReplyProxy reply, int id, String key, boolean value) {
        try {
            JSONObject r = new JSONObject();
            r.put("replyTo", id);
            r.put(key, value);
            reply.postMessage(r.toString());
        } catch (Exception ignored) { /* page went away */ }
    }

    /** What the Arena needs to pick its settings: lite mode, speech-to-text, camera. */
    private void arenaDeviceInfo(JavaScriptReplyProxy reply, int id) {
        JSONObject info = new JSONObject();
        try {
            info.put("replyTo", id);
            info.put("sdk", Build.VERSION.SDK_INT);
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            info.put("lowRam", am != null && am.isLowRamDevice());
            info.put("memClass", am != null ? am.getMemoryClass() : 0);
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            info.put("powerSave", pm != null && pm.isPowerSaveMode());
            info.put("onDeviceSpeech", ArenaSpeech.onDeviceAvailable(this));
            info.put("speech", ArenaSpeech.anyAvailable(this));
            info.put("camera", getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT));
            info.put("asr", !ArenaAsr.supported() ? "unsupported" : ArenaAsr.ready(this) ? "ready" : "missing");
            info.put("mouth", true); // the camera can measure the lips (contest checks)
            info.put("trust", true); // signs rounds for the contest (ArenaTrust)
        } catch (Exception ignored) { /* send what we have */ }
        reply.postMessage(info.toString());
    }

    private void startArenaFace(JavaScriptReplyProxy reply, int id, boolean mouth) {
        if (arenaFace != null) arenaFace.stop();
        arenaFace = new ArenaFace(this, new ArenaFace.Listener() {
            @Override
            public void onFace(boolean present, float yaw, float pitch, float smile, float mouthOpen) {
                ArenaTrust.get(MainActivity.this).onFace(present, mouthOpen);
                try {
                    JSONObject m = new JSONObject();
                    m.put("type", "face");
                    m.put("present", present);
                    m.put("yaw", Math.round(yaw));
                    m.put("pitch", Math.round(pitch));
                    m.put("smile", Math.round(smile * 100) / 100.0);
                    if (mouthOpen >= 0) m.put("mouth", Math.round(mouthOpen * 1000) / 1000.0);
                    reply.postMessage(m.toString());
                } catch (Exception ignored) { /* page went away */ }
            }

            @Override
            public void onStatus(String status) {
                try {
                    JSONObject m = new JSONObject();
                    m.put("type", "face");
                    m.put("status", status);
                    reply.postMessage(m.toString());
                } catch (Exception ignored) { /* page went away */ }
            }

            @Override
            public void onError(String why) {
                try {
                    JSONObject m = new JSONObject();
                    m.put("type", "face");
                    m.put("error", why);
                    reply.postMessage(m.toString());
                } catch (Exception ignored) { /* page went away */ }
            }
        }, mouth);
        arenaFace.start(() -> replyBool(reply, id, "ok", true), () -> replyBool(reply, id, "ok", false));
    }

    /** Releases the camera and speech recogniser (leaving the Arena or the app). */
    private void stopArenaDevices() {
        if (arenaFace != null) { arenaFace.stop(); arenaFace = null; }
        arenaSpeech.stop();
        if (arenaAsr != null) arenaAsr.stop();
    }

    private boolean ignoresBatteryOptimizations() {
        try {
            android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Helps notifications arrive when the app is closed: first asks Android
     * to stop battery-saving the app, then (on phones that also block apps
     * from starting in the background) opens the maker's "autostart" screen.
     */
    @SuppressLint("BatteryLife")
    private void openReliabilitySettings() {
        if (!ignoresBatteryOptimizations()) {
            try {
                startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getPackageName())));
                return;
            } catch (Exception ignored) { /* fall through */ }
        }
        String[][] autostart = {
                {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
                {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
                {"com.oplus.safecenter", "com.oplus.safecenter.startupapp.StartupAppListActivity"},
                {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                {"com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
                {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
        };
        for (String[] a : autostart) {
            try {
                Intent i = new Intent().setComponent(new android.content.ComponentName(a[0], a[1]));
                if (getPackageManager().resolveActivity(i, 0) != null) { startActivity(i); return; }
            } catch (Exception ignored) { /* try the next one */ }
        }
        try {
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } catch (Exception ignored) { /* no settings app */ }
    }

    private void applyCacheMode() {
        if (webView == null) return;
        boolean online = !"none".equals(networkType());
        webView.getSettings().setCacheMode(online ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
    }

    private ConnectivityManager.NetworkCallback netCallback;

    private void watchNetwork() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            netCallback = new ConnectivityManager.NetworkCallback() {
                @Override public void onAvailable(android.net.Network network) { runOnUiThread(MainActivity.this::applyCacheMode); }
                @Override public void onLost(android.net.Network network) { runOnUiThread(MainActivity.this::applyCacheMode); }
            };
            cm.registerDefaultNetworkCallback(netCallback);
        } catch (Exception ignored) { }
    }

    private String networkType() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            if (nc == null) return "none";
            if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "wifi";
            if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
            return cm.isActiveNetworkMetered() ? "cellular" : "wifi";
        } catch (Exception e) {
            return "unknown";
        }
    }

    /** Short vibrations: tick (tabs), click (taps), heavy, success (submitted), celebrate (badges, rank up). */
    @SuppressWarnings("deprecation")
    private void haptic(String kind) {
        Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        try {
            if ("celebrate".equals(kind)) {
                long[] t = {0, 40, 70, 40, 70, 90, 60, 140};
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(t, -1)); else v.vibrate(t, -1);
                return;
            }
            if ("success".equals(kind)) {
                long[] t = {0, 30, 60, 50};
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(t, -1)); else v.vibrate(t, -1);
                return;
            }
            if (Build.VERSION.SDK_INT >= 29) {
                int effect = "tick".equals(kind) ? VibrationEffect.EFFECT_TICK
                        : "heavy".equals(kind) ? VibrationEffect.EFFECT_HEAVY_CLICK : VibrationEffect.EFFECT_CLICK;
                v.vibrate(VibrationEffect.createPredefined(effect));
            } else if (Build.VERSION.SDK_INT >= 26) {
                v.vibrate(VibrationEffect.createOneShot("heavy".equals(kind) ? 35 : "tick".equals(kind) ? 8 : 15, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(15);
            }
        } catch (Exception ignored) { /* no vibration */ }
    }

    /** Shares a picture made by the app (role card, badge, month in review) to WhatsApp, Instagram... */
    private void shareImage(String dataUrl, String text) {
        io.execute(() -> {
            try {
                String b64 = dataUrl.substring(dataUrl.indexOf(',') + 1);
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                File dir = new File(getCacheDir(), "shares");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("no folder");
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                    f.delete();
                File out = new File(dir, "unscripted-" + System.currentTimeMillis() + ".png");
                try (FileOutputStream os = new FileOutputStream(out)) { os.write(bytes); }
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".updates", out);
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType("image/png")
                        .putExtra(Intent.EXTRA_STREAM, uri)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
                main.post(() -> {
                    try { startActivity(Intent.createChooser(send, "Share")); } catch (Exception e) { toast("No app to share with."); }
                });
            } catch (Exception e) {
                main.post(() -> toast("Couldn't create the picture."));
            }
        });
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }
}
