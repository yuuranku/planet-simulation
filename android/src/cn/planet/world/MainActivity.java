package cn.planet.world;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.window.OnBackInvokedDispatcher;
import java.io.InputStream;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String ORIGIN = "https://" + HOST;
    private static final int PICK_FILE = 11, SAVE_FILE = 12;
    private WebView webView;
    private LinearLayout content;
    private boolean timersPaused;
    private boolean handlingBack;
    private ValueCallback<Uri[]> fileCallback;
    private volatile String saveToken;
    private volatile OutputStream saveStream;
    private volatile Uri saveUri;
    private volatile JSONObject apkCatalog;
    private JSONObject catalog() throws Exception {
        if (apkCatalog == null) apkCatalog = ModTransfer.catalog(this);
        return apkCatalog;
    }
    private ModFiles mount;
    private ModTransfer transfer;
    private long navigation;
    private final DownloadBridge downloadBridge = new DownloadBridge();
    private final WorldDataBridge worldDataBridge = new WorldDataBridge();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        new Thread(() -> {
            try { ModFiles.sweep(new File(getFilesDir(), "mod-cache"), catalog(), null); }
            catch (Exception e) { android.util.Log.w("Planet", "模组缓存巡检未完成", e); }
        }, "Planet-ModCache").start();
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setBackgroundColor(0xff000000);
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= 28) {
            android.view.WindowManager.LayoutParams params = window.getAttributes();
            params.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30
                    ? android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
            if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                android.view.DisplayCutout cutout = insets.getDisplayCutout();
                int left = 0, right = 0, top = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= 30) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                    left = bars.left;
                    right = bars.right;
                    top = bars.top;
                    bottom = bars.bottom;
                } else {
                    bottom = insets.getSystemWindowInsetBottom();
                }
                if (cutout != null && downloadBridge.isCameraBarEnabled()) {
                    left = Math.max(left, cutout.getSafeInsetLeft());
                    right = Math.max(right, cutout.getSafeInsetRight());
                    top = Math.max(top, cutout.getSafeInsetTop());
                    bottom = Math.max(bottom, cutout.getSafeInsetBottom());
                }
                view.setPadding(left, top, right, bottom);
                return Build.VERSION.SDK_INT >= 30 ? WindowInsets.CONSUMED
                        : insets.consumeDisplayCutout().consumeSystemWindowInsets();
            });
        }
        setContentView(content);
        applySystemBars();
        content.requestApplyInsets();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        openPage(null);
    }

    private void stopTransfer(boolean notify) {
        if (transfer != null) transfer.cancel(notify);
        transfer = null;
    }

    private void openPage(ModFiles next) { openPage(next, ""); }

    private void openPage(ModFiles next, String worldHash) {
        if (saveToken != null) {
            if (next != null) next.close();
            Toast.makeText(this, "请先完成当前文件保存，再切换组合", Toast.LENGTH_LONG).show();
            return;
        }
        navigation++;
        stopTransfer(false);
        handlingBack = false;
        if (webView != null) {
            if (fileCallback != null) { fileCallback.onReceiveValue(null); fileCallback = null; }
            content.removeView(webView);
            webView.destroy();
        }
        if (mount != null) mount.close();
        mount = next;
        webView = new WebView(this);
        webView.setBackgroundColor(0xff141619);
        content.addView(webView, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setSupportZoom(false);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.addJavascriptInterface(downloadBridge, "AndroidDownload");
        webView.addJavascriptInterface(worldDataBridge, "AndroidWorldData");
        webView.setWebViewClient(new LocalClient(next));
        webView.setWebChromeClient(new ChromeClient());
        webView.loadUrl(ORIGIN + (next == null ? "/" : "/__mods/" + next.mountId + "/") + "index.html" + worldHash);
    }

    @SuppressWarnings("deprecation")
    private void applySystemBars() {
        Window window = getWindow();
        boolean landscape = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                if (landscape) controller.hide(WindowInsets.Type.systemBars());
                else controller.show(WindowInsets.Type.systemBars());
            }
        } else {
            View decor = window.getDecorView();
            int flags = View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
            int current = decor.getSystemUiVisibility();
            decor.setSystemUiVisibility(landscape ? current | flags : current & ~flags);
        }
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applySystemBars();
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        applySystemBars();
        content.requestApplyInsets();
    }

    @Override protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override protected void onStart() {
        super.onStart();
        restoreTimers();
    }

    @Override protected void onStop() {
        stopTransfer(true);
        // The app has one WebView. Leave it loaded so the current world survives a task switch.
        if (webView != null) {
            webView.pauseTimers();
            timersPaused = true;
        }
        super.onStop();
    }

    private void restoreTimers() {
        if (timersPaused && webView != null) {
            webView.resumeTimers();
            timersPaused = false;
        }
    }

    private WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }
    private static String mime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".txt")) return "text/plain";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }
    private static boolean local(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getEncodedAuthority());
    }
    private static boolean original(Uri url) {
        return local(url) && ("/index.html".equals(url.getEncodedPath()) || "/".equals(url.getEncodedPath()));
    }
    private void launch(WebView view) {
        if (view != webView || transfer != null || mount != null) return;
        long epoch = navigation;
        ModTransfer.Host host = new ModTransfer.Host() {
            public boolean current() {
                return view == webView && navigation == epoch && !isFinishing() && !isDestroyed()
                        && view.getUrl() != null && original(Uri.parse(view.getUrl()));
            }
            public void done(ModFiles result, String error, String worldHash) {
                transfer = null;
                if (result != null) openPage(result, worldHash);
                else Toast.makeText(MainActivity.this, error, Toast.LENGTH_LONG).show();
            }
        };
        if (!host.current()) return;
        transfer = new ModTransfer(this, view, host);
        transfer.start();
    }

    private final class LocalClient extends WebViewClient {
        private final ModFiles session;
        private final String prefix;
        LocalClient(ModFiles files) {
            session = files;
            prefix = files == null ? null : "/__mods/" + files.mountId + "/";
        }

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            if (webView == view) { navigation++; stopTransfer(false); }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (view != webView) return true;
            if (request.isForMainFrame() && "planetmods://launch".equals(url.toString())) {
                if (session == null) launch(view);
                return true;
            }
            if (request.isForMainFrame() && session != null) {
                if (original(url) || "planetmods://vanilla".equals(url.toString())) {
                    view.post(() -> { if (webView == view) openPage(null); });
                    return true;
                }
                return !local(url) || !url.getEncodedPath().startsWith(prefix);
            }
            return !local(url);
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String encoded = url.getEncodedPath();
            boolean head = "HEAD".equals(request.getMethod());
            if (!local(url) || !(head || "GET".equals(request.getMethod())) || encoded == null
                    || !encoded.startsWith("/") || encoded.matches("(?i).*%(?:2f|5c|2e|25).*")) return missing();
            boolean mounted = session != null && encoded.startsWith(prefix);
            boolean template = encoded.startsWith("/__mods/base/");
            String path = ModFiles.decodePath(encoded.substring(mounted ? prefix.length() : template ? "/__mods/base/".length() : 1));
            if (path == null) return missing();
            if (path.isEmpty() && !template) path = "index.html";
            if (!ModFiles.validPath(path) || path.startsWith("__mods/")) return missing();
            InputStream stream = null;
            try {
                ModFiles.Item item = mounted ? session.lookup(path) : null;
                String range = null;
                for (java.util.Map.Entry<String,String> header : request.getRequestHeaders().entrySet())
                    if ("range".equalsIgnoreCase(header.getKey())) range = header.getValue();
                String type;
                int size;
                if (item != null) {
                    type = item.mime;
                    try {
                        stream = session.open(item);
                    } catch (IOException corrupt) {
                        if (!session.revoked()) view.post(() -> {
                            if (webView == view && !isDestroyed()) {
                                Toast.makeText(MainActivity.this, "模组缓存损坏，请返回原版重试", Toast.LENGTH_LONG).show();
                                openPage(null);
                            }
                        });
                        return missing();
                    }
                    size = item.size;
                } else {
                    String asset;
                    if (template) {
                        JSONArray pages = catalog().getJSONArray("nativePages");
                        boolean allowed = false;
                        for (int i = 0; i < pages.length(); i++) if (path.equals(pages.getString(i))) allowed = true;
                        if (!allowed) return missing();
                        asset = "templates/" + path;
                    } else if (!mounted && path.equals("native-download.js")) asset = path;
                    else {
                        if (!path.equals("mod-catalog.json") && !catalog().getJSONObject("files").has(path)) return missing();
                        asset = "site/" + path;
                    }
                    type = mime(path);
                    stream = getAssets().open(asset);
                    size = stream.available(); // AssetInputStream reports the remaining uncompressed APK bytes.
                }
                ModResponse reply = new ModResponse(stream, size, head, range);
                if (session != null && session.revoked()) { reply.body.close(); return missing(); }
                String reason = reply.status == 206 ? "Partial Content" : reply.status == 416 ? "Range Not Satisfiable" : "OK";
                return new WebResourceResponse(type, null, reply.status, reason, reply.headers, reply.body);
            } catch (Exception lost) {
                if (stream != null) try { stream.close(); } catch (IOException ignored) {}
                return missing();
            }
        }
    }

    private final class ChromeClient extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            try { startActivityForResult(params.createIntent(), PICK_FILE); }
            catch (ActivityNotFoundException e) { fileCallback = null; callback.onReceiveValue(null); Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_LONG).show(); }
            return true;
        }
        @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            if (isFinishing() || isDestroyed()) { result.cancel(); return true; }
            AtomicBoolean settled = new AtomicBoolean(false);
            new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton("确定", (d, w) -> { if (settled.compareAndSet(false, true)) result.confirm(); })
                    .setOnCancelListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .setOnDismissListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .show();
            return true;
        }
        @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (isFinishing() || isDestroyed()) { result.cancel(); return true; }
            AtomicBoolean settled = new AtomicBoolean(false);
            new AlertDialog.Builder(MainActivity.this).setMessage(message)
                    .setPositiveButton("确定", (d, w) -> { if (settled.compareAndSet(false, true)) result.confirm(); })
                    .setNegativeButton("取消", (d, w) -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .setOnCancelListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .setOnDismissListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .show();
            return true;
        }
        @Override public boolean onJsPrompt(WebView view, String url, String message, String value, JsPromptResult result) {
            if (isFinishing() || isDestroyed()) { result.cancel(); return true; }
            AtomicBoolean settled = new AtomicBoolean(false);
            EditText input = new EditText(MainActivity.this); input.setSingleLine(true); input.setText(value);
            new AlertDialog.Builder(MainActivity.this).setMessage(message).setView(input)
                    .setPositiveButton("确定", (d, w) -> { if (settled.compareAndSet(false, true)) result.confirm(input.getText().toString()); })
                    .setNegativeButton("取消", (d, w) -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .setOnCancelListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .setOnDismissListener(d -> { if (settled.compareAndSet(false, true)) result.cancel(); })
                    .show();
            return true;
        }
    }

    private void callJs(String function, String token) {
        webView.evaluateJavascript("window." + function + "(" + JSONObject.quote(token) + ")", null);
    }
    private final class DownloadBridge {
        @JavascriptInterface public boolean isCameraBarEnabled() {
            return getSharedPreferences("display", MODE_PRIVATE).getBoolean("cameraBar", false);
        }

        @JavascriptInterface public void setCameraBarEnabled(boolean enabled) {
            getSharedPreferences("display", MODE_PRIVATE).edit().putBoolean("cameraBar", enabled).apply();
            runOnUiThread(() -> content.requestApplyInsets());
        }

        @JavascriptInterface public void open(String token, String filename, String type) {
            if (token == null || token.isEmpty()) return;
            runOnUiThread(() -> {
                synchronized (downloadBridge) {
                    if (saveToken != null) {
                        callJs("__atlasCancelSave", token);
                        Toast.makeText(MainActivity.this, "请先完成当前文件保存", Toast.LENGTH_SHORT).show();
                        return;
                    }
                    saveToken = token;
                }
                String normalizedType = Intent.normalizeMimeType(type);
                if (normalizedType == null || normalizedType.isEmpty()) normalizedType = "*/*";
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(normalizedType).putExtra(Intent.EXTRA_TITLE, filename);
                try { startActivityForResult(intent, SAVE_FILE); }
                catch (ActivityNotFoundException e) {
                    synchronized (downloadBridge) {
                        if (token.equals(saveToken)) saveToken = null;
                    }
                    callJs("__atlasCancelSave", token);
                    Toast.makeText(MainActivity.this, "无法打开保存对话框", Toast.LENGTH_LONG).show();
                }
            });
        }
        @JavascriptInterface public synchronized boolean write(String token, String data) {
            if (token == null || data == null || !token.equals(saveToken) || saveStream == null) return false;
            try { saveStream.write(Base64.decode(data, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public synchronized boolean finish(String token) {
            if (token == null || !token.equals(saveToken) || saveStream == null) return false;
            OutputStream stream = saveStream;
            saveStream = null; saveToken = null; saveUri = null;
            try {
                stream.close();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "文件已保存", Toast.LENGTH_SHORT).show());
                return true;
            } catch (IOException e) {
                return false;
            }
        }
        @JavascriptInterface public synchronized void abort(String token) {
            if (token == null || !token.equals(saveToken)) return;
            Uri abortedUri = saveUri;
            try { if (saveStream != null) saveStream.close(); } catch (IOException ignored) {}
            saveStream = null; saveToken = null; saveUri = null;
            if (abortedUri != null) {
                try { DocumentsContract.deleteDocument(getContentResolver(), abortedUri); } catch (Exception ignored) {}
            }
        }
    }

    private final class WorldDataBridge {
        private final Object dataLock = new Object();
        private final Pattern blobNameRe = Pattern.compile("^[a-f0-9]{64}$");
        private final Pattern kvStoreRe = Pattern.compile("^[a-z0-9][a-z0-9-]{0,63}$");
        private static final long MAX_BLOB_BYTES = 1L << 30;
        private static final long MAX_KV_BYTES = 64L << 20;
        private static final int MAX_KEY_UTF8_BYTES = 4096;

        private File dataRoot() {
            File base = getFilesDir();
            if (base == null) return null;
            return new File(base, "world-data");
        }

        private boolean isValidHash(String hash) {
            return hash != null && blobNameRe.matcher(hash).matches();
        }

        private boolean isValidStore(String store) {
            return store != null && !"contents".equals(store) && kvStoreRe.matcher(store).matches();
        }

        private void recoverBakIfMissing(File target) {
            if (target == null || target.exists()) return;
            File bak = new File(target.getParentFile(), target.getName() + ".bak");
            if (bak.isFile()) {
                //noinspection ResultOfMethodCallIgnored
                bak.renameTo(target);
            }
        }

        private boolean isValidKey(String key) {
            if (key == null || key.isEmpty()) return false;
            return key.getBytes(StandardCharsets.UTF_8).length <= MAX_KEY_UTF8_BYTES;
        }

        private String sha256Hex(byte[] data) throws Exception {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(data);
            char[] hex = new char[digest.length * 2];
            final char[] digits = "0123456789abcdef".toCharArray();
            for (int i = 0; i < digest.length; i++) {
                int v = digest[i] & 0xff;
                hex[i * 2] = digits[v >>> 4];
                hex[i * 2 + 1] = digits[v & 0x0f];
            }
            return new String(hex);
        }

        private String kvFileName(String key) throws Exception {
            return sha256Hex(key.getBytes(StandardCharsets.UTF_8)) + ".json";
        }

        private byte[] readFileBytes(File file, long maxBytes) throws IOException {
            long len = file.length();
            if (len > maxBytes) throw new IOException("file too large");
            int initSize = (int) Math.min(Math.max(len, 256L), 1024L * 1024L);
            ByteArrayOutputStream out = new ByteArrayOutputStream(initSize);
            byte[] buf = new byte[16384];
            long total = 0;
            try (FileInputStream in = new FileInputStream(file)) {
                int n;
                while ((n = in.read(buf)) >= 0) {
                    if (n == 0) continue;
                    total += n;
                    if (total > maxBytes) throw new IOException("file too large");
                    out.write(buf, 0, n);
                }
            }
            return out.toByteArray();
        }

        private boolean writeAtomic(File dir, String name, byte[] data, boolean skipIfSameLength) throws IOException {
            if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) return false;
            File target = new File(dir, name);
            if (skipIfSameLength && target.isFile() && target.length() == data.length) {
                return true;
            }
            File tmp = File.createTempFile(".tmp-", ".part", dir);
            boolean moved = false;
            try {
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(data);
                    fos.flush();
                    fos.getFD().sync();
                }
                if (tmp.renameTo(target)) {
                    moved = true;
                    return true;
                }
                File bak = new File(dir, name + ".bak");
                if (bak.exists()) bak.delete();
                boolean hadBak = false;
                if (target.exists()) {
                    if (!target.renameTo(bak)) return false;
                    hadBak = true;
                }
                moved = tmp.renameTo(target);
                if (!moved && hadBak) {
                    //noinspection ResultOfMethodCallIgnored
                    bak.renameTo(target);
                } else if (moved && hadBak) {
                    //noinspection ResultOfMethodCallIgnored
                    bak.delete();
                }
                return moved;
            } finally {
                if (!moved) {
                    //noinspection ResultOfMethodCallIgnored
                    tmp.delete();
                }
            }
        }

        private volatile boolean cleanedTmp;

        private void cleanupTempFilesOnce(File root) {
            if (cleanedTmp || root == null || !root.isDirectory()) return;
            synchronized (dataLock) {
                if (cleanedTmp) return;
                cleanedTmp = true;
                File[] dirs = root.listFiles();
                if (dirs == null) return;
                for (File sub : dirs) {
                    if (!sub.isDirectory()) continue;
                    File[] files = sub.listFiles();
                    if (files == null) continue;
                    for (File f : files) {
                        String fn = f.getName();
                        if (f.isFile() && fn.startsWith(".tmp-") && fn.endsWith(".part")) {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        }
                    }
                }
            }
        }

        @JavascriptInterface public String ping() {
            try {
                File root = dataRoot();
                if (root == null) return "";
                if (!root.isDirectory() && !root.mkdirs() && !root.isDirectory()) return "";
                cleanupTempFilesOnce(root);
                return "ok";
            } catch (Throwable ignored) {
                return "";
            }
        }

        @JavascriptInterface public boolean putBlob(String hash, String base64) {
            try {
                if (!isValidHash(hash) || base64 == null) return false;
                File root = dataRoot();
                if (root == null) return false;
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (data.length > MAX_BLOB_BYTES) return false;
                if (!sha256Hex(data).equals(hash)) return false;
                synchronized (dataLock) {
                    File dir = new File(root, "contents");
                    File existing = new File(dir, hash);
                    if (existing.isFile() && existing.length() == data.length) {
                        try {
                            if (sha256Hex(readFileBytes(existing, MAX_BLOB_BYTES)).equals(hash)) return true;
                        } catch (Exception ignored) {
                            // 已有块不可读或校验失败，下方强制覆写自愈。
                        }
                    }
                    return writeAtomic(dir, hash, data, false);
                }
            } catch (OutOfMemoryError oom) {
                Log.e("PlanetWorldData", "putBlob OOM: " + hash, oom);
                return false;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface public boolean headBlob(String hash) {
            try {
                if (!isValidHash(hash)) return false;
                File root = dataRoot();
                if (root == null) return false;
                synchronized (dataLock) {
                    File target = new File(new File(root, "contents"), hash);
                    recoverBakIfMissing(target);
                    return target.isFile();
                }
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface public String listBlobs() {
            try {
                File root = dataRoot();
                if (root == null) return "[]";
                File dir = new File(root, "contents");
                synchronized (dataLock) {
                    if (!dir.isDirectory()) return "[]";
                    File[] files = dir.listFiles();
                    if (files == null) return "[]";
                    JSONArray hashes = new JSONArray();
                    for (File f : files) {
                        if (f.isFile() && isValidHash(f.getName())) hashes.put(f.getName());
                    }
                    return hashes.toString();
                }
            } catch (Throwable ignored) {
                return "[]";
            }
        }

        @JavascriptInterface public String getBlob(String hash) {
            try {
                if (!isValidHash(hash)) return null;
                File root = dataRoot();
                if (root == null) return null;
                byte[] data;
                synchronized (dataLock) {
                    File target = new File(new File(root, "contents"), hash);
                    recoverBakIfMissing(target);
                    if (!target.isFile()) return null;
                    data = readFileBytes(target, MAX_BLOB_BYTES);
                }
                return Base64.encodeToString(data, Base64.NO_WRAP);
            } catch (OutOfMemoryError oom) {
                Log.e("PlanetWorldData", "getBlob OOM: " + hash, oom);
                return null;
            } catch (Exception ignored) {
                return null;
            }
        }

        @JavascriptInterface public boolean deleteBlob(String hash) {
            try {
                if (!isValidHash(hash)) return false;
                File root = dataRoot();
                if (root == null) return false;
                synchronized (dataLock) {
                    File dir = new File(root, "contents");
                    File target = new File(dir, hash);
                    File bak = new File(dir, hash + ".bak");
                    if (bak.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        bak.delete();
                    }
                    if (!target.exists()) return true;
                    return target.delete();
                }
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface public boolean putKV(String store, String key, String valueJson) {
            try {
                if (!isValidStore(store) || !isValidKey(key) || valueJson == null) return false;
                File root = dataRoot();
                if (root == null) return false;
                byte[] valueBytes = valueJson.getBytes(StandardCharsets.UTF_8);
                if (valueBytes.length > MAX_KV_BYTES) return false;
                JSONObject env = new JSONObject();
                env.put("k", key);
                env.put("v", Base64.encodeToString(valueBytes, Base64.NO_WRAP));
                byte[] envBytes = env.toString().getBytes(StandardCharsets.UTF_8);
                String name = kvFileName(key);
                synchronized (dataLock) {
                    return writeAtomic(new File(root, store), name, envBytes, false);
                }
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface public String getKV(String store, String key) {
            try {
                if (!isValidStore(store) || !isValidKey(key)) return "!kv-read-error";
                File root = dataRoot();
                if (root == null) return "!kv-read-error";
                String name = kvFileName(key);
                byte[] envBytes;
                synchronized (dataLock) {
                    File target = new File(new File(root, store), name);
                    recoverBakIfMissing(target);
                    if (!target.exists()) return null;
                    if (!target.isFile()) return "!kv-read-error";
                    envBytes = readFileBytes(target, MAX_KV_BYTES * 2L);
                }
                JSONObject env = new JSONObject(new String(envBytes, StandardCharsets.UTF_8));
                if (env.isNull("k") || !key.equals(env.optString("k", ""))) return "!kv-read-error";
                if (!env.has("v") || env.isNull("v")) return "!kv-read-error";
                String encoded = env.optString("v", "");
                byte[] raw = Base64.decode(encoded, Base64.DEFAULT);
                return new String(raw, StandardCharsets.UTF_8);
            } catch (OutOfMemoryError oom) {
                Log.e("PlanetWorldData", "getKV OOM: " + store + "/" + key, oom);
                return "!kv-read-error";
            } catch (Exception ignored) {
                return "!kv-read-error";
            }
        }

        @JavascriptInterface public boolean deleteKV(String store, String key) {
            try {
                if (!isValidStore(store) || !isValidKey(key)) return false;
                File root = dataRoot();
                if (root == null) return false;
                String name = kvFileName(key);
                synchronized (dataLock) {
                    File dir = new File(root, store);
                    File target = new File(dir, name);
                    File bak = new File(dir, name + ".bak");
                    if (bak.exists()) bak.delete();
                    if (!target.exists()) return true;
                    return target.delete();
                }
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface public String listKV(String store) {
            try {
                if (!isValidStore(store)) return null;
                File root = dataRoot();
                if (root == null) return null;
                File dir = new File(root, store);
                synchronized (dataLock) {
                    if (!dir.exists()) return "[]";
                    if (!dir.isDirectory()) return null;
                    File[] files = dir.listFiles();
                    if (files == null) return null;
                    // 先恢复崩溃遗留的孤儿 .json.bak，避免主文件缺失导致记录丢失。
                    for (File f : files) {
                        String fn = f.getName();
                        if (fn.endsWith(".json.bak") && f.isFile()) {
                            File orig = new File(dir, fn.substring(0, fn.length() - 4));
                            if (!orig.exists()) {
                                //noinspection ResultOfMethodCallIgnored
                                f.renameTo(orig);
                            }
                        }
                    }
                    files = dir.listFiles();
                    if (files == null) return null;
                    JSONArray keys = new JSONArray();
                    boolean incomplete = false;
                    for (File f : files) {
                        if (!f.getName().endsWith(".json")) continue;
                        try {
                            if (!f.isFile()) { incomplete = true; continue; }
                            byte[] envBytes = readFileBytes(f, MAX_KV_BYTES * 2L);
                            JSONObject env = new JSONObject(new String(envBytes, StandardCharsets.UTF_8));
                            String k = env.opt("k") instanceof String ? env.getString("k") : null;
                            if (k == null || !isValidKey(k) || !f.getName().equals(kvFileName(k)) || !(env.opt("v") instanceof String)) {
                                incomplete = true;
                                continue;
                            }
                            keys.put(k);
                        } catch (Exception badRecord) {
                            incomplete = true;
                        }
                    }
                    if (incomplete) return new JSONObject().put("incomplete", true).put("keys", keys).toString();
                    return keys.toString();
                }
            } catch (OutOfMemoryError oom) {
                Log.e("PlanetWorldData", "listKV OOM: " + store, oom);
                return null;
            } catch (Exception ignored) {
                return null;
            }
        }
    }
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == PICK_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data)); fileCallback = null;
        } else if (requestCode == SAVE_FILE) {
            final String token;
            synchronized (downloadBridge) {
                token = saveToken;
            }
            if (token == null) {
                if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                    Toast.makeText(this, "保存会话已失效，请重新保存", Toast.LENGTH_SHORT).show();
                }
                return;
            }
            restoreTimers();
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                synchronized (downloadBridge) {
                    if (token.equals(saveToken)) { saveToken = null; saveUri = null; }
                }
                callJs("__atlasCancelSave", token);
                Toast.makeText(this, "已取消保存文件", Toast.LENGTH_SHORT).show();
                return;
            }
            try {
                Uri uri = data.getData();
                OutputStream stream;
                try {
                    stream = getContentResolver().openOutputStream(uri, "wt");
                } catch (IllegalArgumentException fallbackMode) {
                    stream = getContentResolver().openOutputStream(uri, "w");
                }
                if (stream == null) throw new IOException("无法打开文件");
                synchronized (downloadBridge) {
                    if (!token.equals(saveToken)) {
                        try { stream.close(); } catch (IOException ignored) {}
                        return;
                    }
                    saveUri = uri;
                    saveStream = stream;
                }
                if (webView == null || isFinishing() || isDestroyed()) {
                    downloadBridge.abort(token);
                    return;
                }
                webView.evaluateJavascript("typeof window.__atlasWriteSave === 'function' && (window.__atlasWriteSave(" + JSONObject.quote(token) + "), true)", handled -> {
                    if (!"true".equals(handled)) {
                        downloadBridge.abort(token);
                        Toast.makeText(MainActivity.this, "页面已重置，保存已取消，请重新导出", Toast.LENGTH_LONG).show();
                    }
                });
            } catch (IOException | SecurityException e) {
                synchronized (downloadBridge) {
                    if (token.equals(saveToken)) { saveToken = null; saveUri = null; }
                }
                callJs("__atlasCancelSave", token);
                Toast.makeText(this, "无法保存文件", Toast.LENGTH_LONG).show();
            }
        }
    }
    @Override public void onBackPressed() {
        handleBack();
    }
    private void handleBack() {
        if (isFinishing()) return;
        if (transfer != null) { stopTransfer(true); return; }
        if (handlingBack) return;
        handlingBack = true;
        WebView current = webView;
        AtomicBoolean answered = new AtomicBoolean();
        ValueCallback<String> callback = handled -> {
            if (isFinishing() || isDestroyed() || webView != current || !answered.compareAndSet(false, true)) return;
            if ("true".equals(handled)) { handlingBack = false; return; }
            if (saveToken != null) {
                Toast.makeText(this, "请等待文件保存完成", Toast.LENGTH_LONG).show();
                handlingBack = false;
                return;
            }
            if (mount != null) {
                new AlertDialog.Builder(this).setMessage("返回原版？未保存的进度将丢失。")
                        .setNegativeButton("继续使用", null)
                        .setPositiveButton("返回原版", (d, w) -> openPage(null))
                        .setOnDismissListener(d -> handlingBack = false).show();
                return;
            }
            if (webView.canGoBack()) { webView.goBack(); handlingBack = false; return; }
            new AlertDialog.Builder(this).setMessage("退出星球推演？正在推演的任务将中断。")
                    .setNegativeButton("继续使用", null).setPositiveButton("退出", (d, w) -> finish())
                    .setOnDismissListener(d -> handlingBack = false).show();
        };
        current.evaluateJavascript("typeof window.__androidBack === 'function' && window.__androidBack() === true", callback);
        current.postDelayed(() -> callback.onReceiveValue("false"), 1500);
    }
    @Override protected void onDestroy() {
        stopTransfer(false);
        if (mount != null) mount.close();
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        String pendingSave;
        synchronized (downloadBridge) {
            pendingSave = saveToken;
        }
        if (pendingSave != null) downloadBridge.abort(pendingSave);
        restoreTimers();
        if (content != null && webView != null) content.removeView(webView);
        if (webView != null) webView.destroy();
        super.onDestroy();
    }
}
