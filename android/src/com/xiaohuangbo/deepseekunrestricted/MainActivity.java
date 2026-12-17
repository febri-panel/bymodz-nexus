package com.xiaohuangbo.deepseekunrestricted;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class MainActivity extends Activity {
    private static final int PORT = 18765;
    private static final String APP_AUTHORITY = "127.0.0.1:" + PORT;
    private static final String APP_ORIGIN = "http://" + APP_AUTHORITY;
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int CAPTURE_REQUEST = 1003;
    /** WebView 媒体权限统一请求码：麦克风 / 摄像头 / 两者同时申请都走这里（2.7.68 反馈修复） */
    private static final int MEDIA_REQUEST = 1004;

    private WebView webView;
    private LocalServer server;
    private ValueCallback<Uri[]> filePathCallback;
    private Uri captureOutputUri;
    private PermissionRequest pendingPermission;
    private boolean awaitingMicPermission;
    /** 挂起的 WebView 媒体请求想要哪些资源：授权回调按实际授予情况 grant 子集 */
    private boolean pendingWantsAudio;
    private boolean pendingWantsVideo;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 状态栏 / 导航栏 / 页面底色跟随系统深浅色（manifest 声明了 uiMode，切换不重建 Activity）
        boolean night = isSystemNight();
        applySystemBars(night);

        webView = new WebView(this);
        webView.setBackgroundColor(night ? Color.BLACK : Color.WHITE);
        webView.setFitsSystemWindows(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        // Camera captures and the document picker return content:// URIs.
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // Chromium can treat loopback as a trustworthy origin. Use compatibility mode
        // for mixed content to balance security with LAN resource access.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        // 版本号从包信息读取，避免每次发版都要回来改这一行
        String versionName = "unknown";
        try {
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {
            // 取不到时保留 unknown，不影响页面加载
        }
        settings.setUserAgentString(
            settings.getUserAgentString() + " DeepSeekUnrestrictedAndroid/" + versionName
        );

        webView.addJavascriptInterface(new DownloadBridge(), "AndroidDownload");
        // NanoVM Slim 的「切换输入法」按钮：WebView 里没法直接唤起输入法选择器
        webView.addJavascriptInterface(new KeyboardBridge(), "AndroidKeyboard");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isAppOrigin(uri)) {
                    return false;
                }
                if (!request.isForMainFrame()) {
                    // Unkernel loads from the app origin. Widget documents use srcdoc.
                    String url = uri.toString();
                    return !"about:blank".equals(url) && !"about:srcdoc".equals(url);
                }
                if (request.hasGesture()) {
                    openExternal(uri);
                }
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // Navigation overrides skip POST. Keep external network documents out of the
                // main frame even for POST, without intercepting LAN integration requests.
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && isWebUrl(uri) && !isAppOrigin(uri)) {
                    return new WebResourceResponse(
                        "text/plain", "UTF-8", 403, "Forbidden", Collections.emptyMap(),
                        new ByteArrayInputStream(new byte[0])
                    );
                }
                return null;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (isAppOrigin(Uri.parse(url))) {
                    pushNightModeToPage();
                    injectDownloadHook(view);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                WebView view,
                ValueCallback<Uri[]> callback,
                FileChooserParams params
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                // <input type="file" accept="image/*" capture>：直接调系统相机，
                // 结果通过 PhotoProvider 的 content:// URI 交回 WebView。
                if (params.isCaptureEnabled() && acceptsImages(params) && startPhotoCapture()) {
                    return true;
                }
                Intent intent;
                try {
                    intent = params.createIntent();
                } catch (Exception error) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                } catch (ActivityNotFoundException error) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }

            private boolean acceptsImages(FileChooserParams params) {
                String[] types = params.getAcceptTypes();
                if (types == null || types.length == 0) {
                    return true;
                }
                for (String type : types) {
                    if (type != null && type.trim().toLowerCase().startsWith("image/")) {
                        return true;
                    }
                }
                return false;
            }

            private boolean startPhotoCapture() {
                try {
                    File dir = PhotoProvider.captureDir(MainActivity.this);
                    File photo = new File(dir, "photo-" + System.currentTimeMillis() + ".jpg");
                    Uri output = PhotoProvider.uriFor(photo.getName());
                    Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    intent.putExtra(MediaStore.EXTRA_OUTPUT, output);
                    intent.addFlags(
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            | Intent.FLAG_GRANT_READ_URI_PERMISSION
                    );
                    if (intent.resolveActivity(getPackageManager()) == null) {
                        return false;
                    }
                    captureOutputUri = output;
                    startActivityForResult(intent, CAPTURE_REQUEST);
                    return true;
                } catch (RuntimeException error) {
                    captureOutputUri = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                boolean wantsAudio = false;
                boolean wantsVideo = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                        wantsAudio = true;
                    } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        wantsVideo = true;
                    }
                }
                if (!isAppOrigin(request.getOrigin())
                    || (!wantsAudio && !wantsVideo)
                    || awaitingMicPermission) {
                    request.deny();
                    return;
                }
                // 2.7.68 反馈修复：通话里打开摄像头时直接弹系统授权，
                // 不再因为只处理麦克风而把视频请求静默 deny（用户被迫去浏览器设置里找）
                boolean needMic = wantsAudio && checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED;
                boolean needCam = wantsVideo && checkSelfPermission(Manifest.permission.CAMERA)
                    != PackageManager.PERMISSION_GRANTED;
                if (!needMic && !needCam) {
                    List<String> immediate = new ArrayList<String>();
                    if (wantsAudio) {
                        immediate.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                    }
                    if (wantsVideo) {
                        immediate.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                    }
                    request.grant(immediate.toArray(new String[0]));
                    return;
                }
                pendingPermission = request;
                pendingWantsAudio = wantsAudio;
                pendingWantsVideo = wantsVideo;
                awaitingMicPermission = true;
                List<String> ask = new ArrayList<String>();
                if (needMic) {
                    ask.add(Manifest.permission.RECORD_AUDIO);
                }
                if (needCam) {
                    ask.add(Manifest.permission.CAMERA);
                }
                requestPermissions(ask.toArray(new String[0]), MEDIA_REQUEST);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingPermission == request) {
                    pendingPermission = null;
                    pendingWantsAudio = false;
                    pendingWantsVideo = false;
                    awaitingMicPermission = false;
                }
            }
        });

        setContentView(webView);
        try {
            // 复用进程内的本地服务：返回手势退出后立刻重进时端口可能仍被上一个实例监听，
            // 直接重绑会报 EADDRINUSE；这里优先复用，绑不上时先探测再报错。
            server = LocalServer.obtain(this, PORT);
            webView.loadUrl(APP_ORIGIN + "/index.html");
        } catch (Exception error) {
            showStartupError(error);
        }
    }

    /** 系统是否处于夜间（暗色）模式 */
    private boolean isSystemNight() {
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    /** 系统栏配色跟随深浅色：浅色下状态栏图标用深色，暗色下反过来 */
    private void applySystemBars(boolean night) {
        int color = night ? Color.BLACK : Color.WHITE;
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        int flags = getWindow().getDecorView().getSystemUiVisibility();
        flags &= ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        if (!night && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        }
        if (!night && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    /** 把系统深浅色告知页面：theme.ts 在 WebView 媒体查询不可靠时用它兜底 */
    private void pushNightModeToPage() {
        if (webView == null) {
            return;
        }
        String flag = isSystemNight() ? "1" : "0";
        webView.evaluateJavascript(
            "(function(){try{window.__dshNightMode=" + flag
                + ";window.dispatchEvent(new Event('dsh-night-mode'));}catch(e){}})()",
            null
        );
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        boolean night = (newConfig.uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
        applySystemBars(night);
        if (webView != null) {
            webView.setBackgroundColor(night ? Color.BLACK : Color.WHITE);
        }
        pushNightModeToPage();
    }

    private static boolean isAppOrigin(Uri uri) {
        return uri != null && "http".equalsIgnoreCase(uri.getScheme())
            && APP_AUTHORITY.equals(uri.getEncodedAuthority());
    }

    private static boolean isWebUrl(Uri uri) {
        String scheme = uri.getScheme();
        return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
    }

    private void openExternal(Uri uri) {
        String scheme = uri.getScheme();
        if (isWebUrl(uri) || "mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException ignored) {
                // Keep the app page visible if no external handler is installed.
            }
        }
    }

    /** Bridges the terminal's "switch keyboard" button to the system IME picker. */
    public class KeyboardBridge {
        @JavascriptInterface
        public boolean available() {
            return true;
        }

        @JavascriptInterface
        public void showInputMethodPicker() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        InputMethodManager manager =
                            (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                        if (manager != null) {
                            manager.showInputMethodPicker();
                        }
                    } catch (RuntimeException ignored) {
                        // Some vendor ROMs refuse the picker; the terminal keeps working.
                    }
                }
            });
        }
    }

    /** Blob/data downloads cannot be handled by WebView's DownloadListener; route them to MediaStore. */
    private void injectDownloadHook(WebView view) {
        String script = "(function(){"
            + "if(window.__androidDownloadHooked){return;}"
            + "window.__androidDownloadHooked=true;"
            + "function save(href,name){"
            + "fetch(href).then(function(response){return response.blob();}).then(function(blob){"
            // base64 桥接会把整个文件变成一条 JS UTF-16 字符串再传给 Java，几百 MB 会 OOM 崩进程。
            // 超过上限直接拒绝并提示用浏览器下载，不再尝试 base64。
            + "if(blob.size>134217728){"
            + "AndroidDownload.tooLarge(name||'download.bin',blob.size);"
            + "return;"
            + "}"
            + "var reader=new FileReader();"
            + "reader.onload=function(){"
            + "var data=String(reader.result||'');"
            + "var comma=data.indexOf(',');"
            + "AndroidDownload.saveBase64(name||'download.bin',blob.type||'application/octet-stream',data.slice(comma+1));"
            + "};"
            + "reader.readAsDataURL(blob);"
            + "}).catch(function(){});"
            + "}"
            + "var originalClick=HTMLAnchorElement.prototype.click;"
            + "HTMLAnchorElement.prototype.click=function(){"
            + "var href=this.href||'';"
            + "if(this.download&&(href.indexOf('blob:')===0||href.indexOf('data:')===0)){"
            + "save(href,this.download);return;"
            + "}"
            + "return originalClick.apply(this,arguments);"
            + "};"
            + "document.addEventListener('click',function(event){"
            + "var target=event.target;"
            + "var anchor=target&&target.closest?target.closest('a[download]'):null;"
            + "if(!anchor){return;}"
            + "var href=anchor.href||'';"
            + "if(href.indexOf('blob:')!==0&&href.indexOf('data:')!==0){return;}"
            + "event.preventDefault();event.stopPropagation();"
            + "save(href,anchor.download);"
            + "},true);"
            + "})()";
        view.evaluateJavascript(script, null);
    }

    public class DownloadBridge {
        /** 文件过大，base64 桥接会撑爆内存：拒绝并提示改用浏览器下载。 */
        @JavascriptInterface
        public void tooLarge(final String name, final long size) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    long mb = Math.max(1, size / (1024 * 1024));
                    Toast.makeText(
                        MainActivity.this,
                        "文件过大（" + mb + " MB），无法在应用内保存，请用浏览器下载",
                        Toast.LENGTH_LONG
                    ).show();
                }
            });
        }

        @JavascriptInterface
        public void saveBase64(String name, String mime, String base64) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String safeName = name == null ? "download.bin" : new File(name).getName();
                safeName = safeName.replaceAll("[\\\\/:*?\"<>|]", "_");
                if (safeName.trim().isEmpty()) {
                    safeName = "download.bin";
                }
                String safeMime = mime == null || mime.trim().isEmpty()
                    ? "application/octet-stream"
                    : mime;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    saveToMediaStore(safeName, safeMime, bytes);
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) {
                        dir = getFilesDir();
                    }
                    if (!dir.exists() && !dir.mkdirs()) {
                        throw new IllegalStateException("Cannot create download directory");
                    }
                    File file = new File(dir, safeName);
                    try (FileOutputStream out = new FileOutputStream(file)) {
                        out.write(bytes);
                    }
                    final String path = file.getAbsolutePath();
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            Toast.makeText(
                                MainActivity.this,
                                "已保存到 " + path,
                                Toast.LENGTH_LONG
                            ).show();
                        }
                    });
                }
            } catch (Exception error) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        Toast.makeText(
                            MainActivity.this,
                            "保存失败，请重试",
                            Toast.LENGTH_SHORT
                        ).show();
                    }
                });
            }
        }
    }

    private void saveToMediaStore(String name, String mime, byte[] bytes) throws Exception {
        ContentValues values = new ContentValues();
        values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        values.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
        if (uri == null) {
            throw new IllegalStateException("Cannot create MediaStore entry");
        }
        try {
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                if (out == null) {
                    throw new IllegalStateException("Cannot open output stream");
                }
                out.write(bytes);
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            getContentResolver().update(uri, done, null, null);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(
                        MainActivity.this,
                        "已保存到下载目录",
                        Toast.LENGTH_SHORT
                    ).show();
                }
            });
        } catch (Exception error) {
            getContentResolver().delete(uri, null, null);
            throw error;
        }
    }

    private void showStartupError(Exception error) {
        String message = error.getMessage() == null ? error.toString() : error.getMessage();
        String html = "<!doctype html><html><head><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<style>body{font-family:sans-serif;padding:28px;line-height:1.6;color:#222;background:#fff}"
            + "h1{font-size:20px}code{background:#f2f2f2;padding:2px 5px;border-radius:4px}"
            + "@media(prefers-color-scheme:dark){body{color:#ddd;background:#111}code{background:#2a2a2a}}</style></head><body>"
            + "<h1>本地服务启动失败</h1>"
            + "<p>应用需要在本机监听 <code>127.0.0.1:" + PORT + "</code> 来加载界面。</p>"
            + "<p>端口被其他程序占用：请从最近任务划掉本应用再打开；若仍失败，请关闭正在使用该端口的程序。</p>"
            + "<p><small>" + escapeHtml(message) + "</small></p>"
            + "</body></html>";
        webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    private static String escapeHtml(String value) {
        return value
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == CAPTURE_REQUEST) {
            if (filePathCallback != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK && captureOutputUri != null) {
                    result = new Uri[] { captureOutputUri };
                }
                filePathCallback.onReceiveValue(result);
                filePathCallback = null;
            }
            captureOutputUri = null;
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) {
                return;
            }
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        String[] permissions,
        int[] grantResults
    ) {
        if (requestCode == MEDIA_REQUEST) {
            PermissionRequest request = pendingPermission;
            boolean wantsAudio = pendingWantsAudio;
            boolean wantsVideo = pendingWantsVideo;
            pendingPermission = null;
            pendingWantsAudio = false;
            pendingWantsVideo = false;
            awaitingMicPermission = false;
            if (request == null) {
                return;
            }
            // 按系统授权的真实结果逐项 grant：麦克风与摄像头可能只批了一个
            List<String> granted = new ArrayList<String>();
            if (wantsAudio && checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED) {
                granted.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
            }
            if (wantsVideo && checkSelfPermission(Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
                granted.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
            }
            if (granted.isEmpty()) {
                request.deny();
            } else {
                request.grant(granted.toArray(new String[0]));
            }
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        // 返回手势优先级：页面浮层（分享选择 / 分享页 / 抽屉 / 文档 / 弹窗）→ 网页历史 → 退出
        webView.evaluateJavascript(
            "(function(){"
                + "try{if(window.__dshNativeBack&&window.__dshNativeBack()){return 'handled';}}catch(e){}"
                + "var d=document.querySelector('[role=dialog]');"
                + "if(d){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return 'handled';}"
                + "return 'none';})()",
            new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if ("\"handled\"".equals(value)) {
                        return;
                    }
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (webView != null && webView.canGoBack()) {
                                webView.goBack();
                                return;
                            }
                            finish();
                        }
                    });
                }
            }
        );
    }

    @Override
    protected void onDestroy() {
        // 本地服务不随 Activity 销毁：返回手势退出后进程通常还在，端口保持监听，
        // 重新进入直接复用（LocalServer.obtain），不会再出现 bind EADDRINUSE；
        // 进程真正被杀时端口由系统回收。
        server = null;
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
