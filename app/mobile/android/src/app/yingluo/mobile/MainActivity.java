package app.yingluo.mobile;

import android.app.Activity;
import android.content.Intent;
import android.content.ClipData;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.webkit.ValueCallback;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final int CHAT_EXPORT = 4;
    private String pendingExport;
    private static final int FILE_CHOOSER = 1;
    private static final int CAMERA_PERMISSION = 2;
    private static final String ORIGIN_HOST = "app.yingluo.invalid";
    private static final String HOME = "https://" + ORIGIN_HOST + "/index.html";
    private static final Map<String, String> HTML_HEADERS = Collections.singletonMap(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob: https:; font-src 'self' data:; frame-src 'none'; "
            + "connect-src 'none'; form-action 'none'; base-uri 'none'");

    private WebView view;
    private NativeBridge bridge;
    private boolean ready;
    private int safeTop, safeBottom;
    private Uri pendingPair;
    private ValueCallback<Uri[]> fileChooser;
    private PermissionRequest cameraRequest;
    private String pendingReply;

    void requestReplyPermission() {
        if (android.os.Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED
                && !getPreferences(MODE_PRIVATE).getBoolean("replyPermissionAsked", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("replyPermissionAsked", true).apply();
            requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 3);
        } else if (OppoReplyService.supported() && !getPreferences(MODE_PRIVATE).getBoolean("replyBackgroundAsked", false)) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("replyBackgroundAsked", true).apply();
            requestReplyBackground();
        }
    }

    void requestReplyBackground() {
        android.os.PowerManager power = getSystemService(android.os.PowerManager.class);
        if (power.isIgnoringBatteryOptimizations(getPackageName())) {
            android.widget.Toast.makeText(this, "已允许后台运行", android.widget.Toast.LENGTH_SHORT).show();
            return;
        }
        startActivity(new Intent("android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", Uri.parse("package:" + getPackageName())));
    }

    @Override protected void onResume() { super.onResume(); OppoReplyService.visibility(true); }
    @Override protected void onPause() { OppoReplyService.visibility(false); super.onPause(); }

    private void attachEdgeToEdge() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams attrs = window.getAttributes();
            attrs.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attrs);
        }
        if (Build.VERSION.SDK_INT >= 29) window.setStatusBarContrastEnforced(false);
        FrameLayout frame = new FrameLayout(this);
        frame.addView(view);
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false);
            window.setNavigationBarContrastEnforced(false);
            frame.setOnApplyWindowInsetsListener((root, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
                // Resize the WebView for the keyboard only. Its background extends under both bars.
                root.setPadding(bars.left, 0, bars.right, keyboard);
                updateSafeArea(bars.top, Math.max(0, bars.bottom - keyboard));
                return WindowInsets.CONSUMED;
            });
        } else {
            // Keep the platform's adjustResize behavior and bottom navigation on older Android.
            View decor = window.getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility()
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
            frame.setOnApplyWindowInsetsListener((root, insets) -> {
                updateSafeArea(insets.getSystemWindowInsetTop(), 0);
                return insets;
            });
        }
        setContentView(frame);
    }

    private void updateSafeArea(int top, int bottom) {
        if (top == safeTop && bottom == safeBottom) return;
        safeTop = top;
        safeBottom = bottom;
        publishSafeArea();
    }

    private void publishSafeArea() {
        if (!ready) return;
        float density = getResources().getDisplayMetrics().density;
        view.evaluateJavascript("document.documentElement.style.setProperty('--android-top','"
                + safeTop / density + "px');document.documentElement.style.setProperty('--android-bottom','"
                + safeBottom / density + "px')", null);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        // Bundled assets must update immediately after an APK replacement.
        view.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        view.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        view.getSettings().setSupportMultipleWindows(false);
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (!ready || !trustedOrigin(request.getOrigin()) || resources.length != 1
                        || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]) || cameraRequest != null) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(resources);
                } else {
                    cameraRequest = request;
                    requestPermissions(new String[] { android.Manifest.permission.CAMERA }, CAMERA_PERMISSION);
                }
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }

            @Override
            public boolean onShowFileChooser(WebView sender, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!ready || !trustedPage(Uri.parse(sender.getUrl()))) return false;
                if (fileChooser != null) {
                    callback.onReceiveValue(null);
                    return true;
                }
                fileChooser = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER);
                } catch (android.content.ActivityNotFoundException unavailable) {
                    finishFileChooser(null);
                }
                return true;
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView sender, WebResourceRequest request) {
                Uri target = request.getUrl();
                if (request.isForMainFrame() && request.hasGesture() && !trustedOrigin(target)
                        && ("https".equals(target.getScheme()) || "http".equals(target.getScheme()))
                        && target.getUserInfo() == null) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, target).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (android.content.ActivityNotFoundException missingBrowser) {
                        android.widget.Toast.makeText(MainActivity.this, "未找到可打开网址的浏览器", android.widget.Toast.LENGTH_SHORT).show();
                    }
                    return true;
                }
                return !request.isForMainFrame() || !trustedPage(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView sender, WebResourceRequest request) {
                return serveAsset(request);
            }

            @Override
            public void onPageStarted(WebView sender, String url, android.graphics.Bitmap icon) {
                ready = false;
            }

            @Override
            public void onPageFinished(WebView sender, String url) {
                ready = trustedPage(Uri.parse(url));
                publishSafeArea();
                forwardPairLink();
                forwardReply();
            }
        });
        bridge = new NativeBridge(this, view);
        view.addJavascriptInterface(bridge, "YingluoNative");
        attachEdgeToEdge();
        acceptPairLink(getIntent());
        view.loadUrl(HOME);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        acceptPairLink(intent);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code == 3 && grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) { requestReplyPermission(); return; }
        if (code != CAMERA_PERMISSION || cameraRequest == null) return;
        PermissionRequest request = cameraRequest;
        cameraRequest = null;
        if (ready && grants.length == 1 && grants[0] == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            request.deny();
        }
    }

    void chooseExportFile(String content, String format) {
        if (pendingExport != null) return;
        String mime;
        String prefix = "mobile-AI-chats-";
        switch (format) {
            case "md": mime = "text/markdown"; break;
            case "txt": mime = "text/plain"; break;
            case "json": mime = "application/json"; break;
            case "backup": mime = "application/json"; format = "json"; prefix = "mobile-AI-"; break;
            default: bridge.toast("不支持的导出格式"); return;
        }
        pendingExport = content;
        try {
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                    .putExtra(Intent.EXTRA_TITLE, prefix + java.time.LocalDate.now() + "." + format), CHAT_EXPORT);
        } catch (android.content.ActivityNotFoundException unavailable) {
            pendingExport = null;
            bridge.toast("无法打开系统文件选择器");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == CHAT_EXPORT) {
            String content = pendingExport;
            pendingExport = null;
            if (resultCode == RESULT_OK) {
                Uri destination = data == null ? null : data.getData();
                if (content != null && destination != null && "content".equals(destination.getScheme())) {
                    bridge.saveExport(destination, content);
                } else bridge.toast("导出中断，请重试");
            }
            return;
        }
        if (requestCode != FILE_CHOOSER) return;
        ClipData clip = resultCode == RESULT_OK && data != null ? data.getClipData() : null;
        Uri[] picked = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        if (clip != null && clip.getItemCount() > 0) {
            picked = new Uri[clip.getItemCount()];
            for (int index = 0; index < picked.length; index++) picked[index] = clip.getItemAt(index).getUri();
        }
        if (picked != null) {
            for (Uri uri : picked) {
                if (uri == null || !"content".equals(uri.getScheme())) {
                    picked = null;
                    break;
                }
            }
        }
        finishFileChooser(picked);
    }

    private void finishFileChooser(Uri[] picked) {
        ValueCallback<Uri[]> callback = fileChooser;
        fileChooser = null;
        if (callback != null) callback.onReceiveValue(picked);
    }

    private void acceptPairLink(Intent intent) {
        String reply = intent.getStringExtra("reply_session");
        if (reply != null && reply.length() <= 128) { pendingReply = reply; forwardReply(); }
        Uri link = intent.getData();
        String scheme = getString(getResources().getIdentifier("pair_scheme", "string", getPackageName()));
        if (link != null && scheme.equals(link.getScheme()) && "pair".equals(link.getHost())) {
            pendingPair = link;
            forwardPairLink();
        }
        setIntent(new Intent(this, MainActivity.class));
    }

    private void forwardReply() {
        if (!ready || pendingReply == null) return;
        view.evaluateJavascript("window.yingluoOpenReply?.(" + JSONObject.quote(pendingReply) + ")", null);
        pendingReply = null;
    }

    private void forwardPairLink() {
        if (!ready || pendingPair == null) return;
        String url = pendingPair.getQueryParameter("url");
        String code = pendingPair.getQueryParameter("code");
        pendingPair = null;
        if (url == null || url.length() > 2048 || code == null || !code.matches("[A-Za-z0-9-]{4,32}")) return;
        try {
            NativeBridge.validatedHttpUri(url);
        } catch (IllegalArgumentException invalid) {
            return;
        }
        view.evaluateJavascript(
                "if (typeof window.yingluoPairLink === 'function') window.yingluoPairLink("
                + JSONObject.quote(url) + "," + JSONObject.quote(code) + ")", null);
    }

    private static boolean trustedOrigin(Uri url) {
        return "https".equals(url.getScheme()) && ORIGIN_HOST.equals(url.getHost())
                && url.getUserInfo() == null && (url.getPort() == -1 || url.getPort() == 443);
    }

    private static boolean trustedPage(Uri url) {
        return trustedOrigin(url) && ("/index.html".equals(url.getPath()) || "/".equals(url.getPath()));
    }

    private WebResourceResponse serveAsset(WebResourceRequest request) {
        Uri url = request.getUrl();
        // CSP permits remote HTTPS site icons, while scripts and frames remain local-only.
        if (!trustedOrigin(url) && !request.isForMainFrame() && "GET".equals(request.getMethod())
                && "https".equals(url.getScheme()) && url.getUserInfo() == null) return null;
        if (!trustedOrigin(url) || !"GET".equals(request.getMethod())) return blocked(403, "Forbidden");
        String path = "/".equals(url.getPath()) ? "index.html" : url.getPath();
        if (path == null || !path.matches("/?[a-zA-Z0-9_./-]+") || path.contains("..")) {
            return blocked(403, "Forbidden");
        }
        if (path.startsWith("/")) path = path.substring(1);
        String type = mimeType(path);
        if (type == null) return blocked(404, "Not found");
        try {
            Map<String, String> headers = "text/html".equals(type) ? HTML_HEADERS : Collections.emptyMap();
            return new WebResourceResponse(type, "UTF-8", 200, "OK", headers, getAssets().open("web/" + path));
        } catch (IOException missing) {
            return blocked(404, "Not found");
        }
    }

    private static WebResourceResponse blocked(int code, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, Collections.emptyMap(),
                new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeType(String path) {
        String name = path.toLowerCase(Locale.ROOT);
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".js") || name.endsWith(".mjs")) return "text/javascript";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".woff2")) return "font/woff2";
        return null;
    }

    @Override
    public void onBackPressed() {
        if (!ready) { super.onBackPressed(); return; }
        view.evaluateJavascript("Boolean(window.yingluoBack && window.yingluoBack())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (cameraRequest != null) cameraRequest.deny();
        finishFileChooser(null);
        bridge.close();
        view.removeJavascriptInterface("YingluoNative");
        view.stopLoading();
        view.destroy();
        super.onDestroy();
    }
}
