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
import androidx.webkit.WebViewAssetLoader;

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
    private WebViewAssetLoader assetLoader;
    private final DownloadBridge downloadBridge = new DownloadBridge();
    private final WorldDataBridge worldDataBridge = new WorldDataBridge();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(this);
        ModFiles mods = new ModFiles(this);
        assetLoader = new WebViewAssetLoader.Builder().addPathHandler("/", path -> {
            if (path.contains("..") || path.contains("\\")) return missing();
            if (path.isEmpty()) path = "index.html";
            if (path.startsWith("__mods/")) {
                String[] parts = path.split("/", 3);
                if (parts.length != 3) return missing();
                WebResourceResponse response = mods.serve(parts[1], parts[2], mime(parts[2]));
                return response == null ? missing() : response;
            }
            WebResourceResponse response = assets.handle(path.equals("native-download.js") ? path : "site/" + path);
            if (response == null || response.getData() == null) return missing();
            response.setMimeType(mime(path));
            return response;
        }).build();
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setBackgroundColor(0xff000000);
        webView = new WebView(this);
        webView.setBackgroundColor(0xff141619);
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
        content.addView(webView, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(content);
        applySystemBars();
        content.requestApplyInsets();
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setSupportZoom(false);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.addJavascriptInterface(downloadBridge, "AndroidDownload");
        webView.addJavascriptInterface(mods, "AndroidModFiles");
        webView.addJavascriptInterface(worldDataBridge, "AndroidWorldData");
        webView.setWebViewClient(new LocalClient());
        webView.setWebChromeClient(new ChromeClient());
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        webView.loadUrl(ORIGIN + "/index.html");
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
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }
    private final class LocalClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            return !"https".equals(url.getScheme()) || !HOST.equals(url.getHost());
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!"https".equals(url.getScheme()) || !HOST.equals(url.getHost())) return missing();
            WebResourceResponse response = assetLoader.shouldInterceptRequest(url);
            return response == null ? missing() : response;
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
            try { if (saveStream != null) saveStream.close(); } catch (IOException ignored) {}
            Uri emptyUri = saveUri;
            saveStream = null; saveToken = null; saveUri = null;
            if (emptyUri != null) {
                try { DocumentsContract.deleteDocument(getContentResolver(), emptyUri); } catch (Exception ignored) {}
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
            return store != null && kvStoreRe.matcher(store).matches();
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

        @JavascriptInterface public String ping() {
            try {
                File root = dataRoot();
                if (root == null) return "";
                if (!root.isDirectory() && !root.mkdirs() && !root.isDirectory()) return "";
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
                    return writeAtomic(new File(root, "contents"), hash, data, true);
                }
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface public boolean headBlob(String hash) {
            try {
                if (!isValidHash(hash)) return false;
                File root = dataRoot();
                if (root == null) return false;
                synchronized (dataLock) {
                    return new File(new File(root, "contents"), hash).isFile();
                }
            } catch (Throwable ignored) {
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
                    if (!target.isFile()) return null;
                    data = readFileBytes(target, MAX_BLOB_BYTES);
                }
                return Base64.encodeToString(data, Base64.NO_WRAP);
            } catch (Throwable ignored) {
                return null;
            }
        }

        @JavascriptInterface public boolean deleteBlob(String hash) {
            try {
                if (!isValidHash(hash)) return false;
                File root = dataRoot();
                if (root == null) return false;
                synchronized (dataLock) {
                    File target = new File(new File(root, "contents"), hash);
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
                if (!isValidStore(store) || !isValidKey(key)) return null;
                File root = dataRoot();
                if (root == null) return null;
                String name = kvFileName(key);
                byte[] envBytes;
                synchronized (dataLock) {
                    File target = new File(new File(root, store), name);
                    if (!target.isFile()) return null;
                    envBytes = readFileBytes(target, MAX_KV_BYTES * 2L);
                }
                JSONObject env = new JSONObject(new String(envBytes, StandardCharsets.UTF_8));
                if (env.isNull("k") || !key.equals(env.optString("k", ""))) return null;
                if (!env.has("v") || env.isNull("v")) return null;
                String encoded = env.optString("v", "");
                byte[] raw = Base64.decode(encoded, Base64.DEFAULT);
                return new String(raw, StandardCharsets.UTF_8);
            } catch (Throwable ignored) {
                return null;
            }
        }

        @JavascriptInterface public boolean deleteKV(String store, String key) {
            try {
                if (!isValidStore(store) || !isValidKey(key)) return false;
                File root = dataRoot();
                if (root == null) return false;
                String name = kvFileName(key);
                synchronized (dataLock) {
                    File target = new File(new File(root, store), name);
                    if (!target.exists()) return true;
                    return target.delete();
                }
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface public String listKV(String store) {
            try {
                if (!isValidStore(store)) return "[]";
                File root = dataRoot();
                if (root == null) return "[]";
                File dir = new File(root, store);
                synchronized (dataLock) {
                    if (!dir.isDirectory()) return "[]";
                    File[] files = dir.listFiles();
                    if (files == null) return "[]";
                    JSONArray keys = new JSONArray();
                    for (File f : files) {
                        if (!f.isFile() || !f.getName().endsWith(".json")) continue;
                        try {
                            byte[] envBytes = readFileBytes(f, MAX_KV_BYTES * 2L);
                            JSONObject env = new JSONObject(new String(envBytes, StandardCharsets.UTF_8));
                            if (!env.isNull("k")) {
                                String k = env.optString("k", "");
                                if (!k.isEmpty()) keys.put(k);
                            }
                        } catch (Throwable ignoredItem) {
                            // skip corrupted entry
                        }
                    }
                    return keys.toString();
                }
            } catch (Throwable ignored) {
                return "[]";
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
                    try { DocumentsContract.deleteDocument(getContentResolver(), data.getData()); } catch (Exception ignored) {}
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
        if (handlingBack || isFinishing()) return;
        handlingBack = true;
        webView.evaluateJavascript("typeof window.__androidBack === 'function' && window.__androidBack() === true", handled -> {
            if (isFinishing() || isDestroyed()) return;
            if ("true".equals(handled)) { handlingBack = false; return; }
            if (webView.canGoBack()) { webView.goBack(); handlingBack = false; return; }
            new AlertDialog.Builder(this).setMessage("退出星球推演？正在推演的任务将中断。")
                    .setNegativeButton("继续使用", null).setPositiveButton("退出", (d, w) -> finish())
                    .setOnDismissListener(d -> handlingBack = false).show();
        });
    }
    @Override protected void onDestroy() {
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
