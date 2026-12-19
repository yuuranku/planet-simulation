package cn.planet.world;

import android.content.Context;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceResponse;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;

/** Content-addressed overlay in app-private storage. JS cannot specify a filesystem path. */
final class ModFiles {
    private final File root;
    private final Context context;
    private String mounted;
    private Map<String, String> table;
    ModFiles(Context context) {
        this.context = context;
        root = new File(context.getFilesDir(), "mod-files-v1");
        root.mkdirs();
    }
    private static boolean valid(String s) { return s != null && s.matches("[a-f0-9]{64}"); }
    private String digest(InputStream stream) throws Exception {
        try (InputStream input = stream) {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[32768];
            int n;
            while ((n = input.read(buf)) != -1) hash.update(buf, 0, n);
            StringBuilder out = new StringBuilder();
            for (byte b : hash.digest()) out.append(Integer.toHexString((b & 255) + 256).substring(1));
            return out.toString();
        }
    }
    @JavascriptInterface public String original(String name) {
        if (name == null || !name.matches("[a-zA-Z0-9_/-]+[.]html")) return "";
        try (InputStream in = context.getAssets().open("site/original-pages/" + name);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (IOException error) { return ""; }
    }
    @JavascriptInterface public synchronized boolean has(String key) {
        if (!valid(key)) return false;
        File blob = new File(root, key);
        try { return blob.isFile() && digest(new FileInputStream(blob)).equals(key); }
        catch (Exception error) { return false; }
    }
    @JavascriptInterface public synchronized boolean write(String key, int offset, String chunk) {
        if (!valid(key) || chunk == null || chunk.length() > 32768 || offset < 0) return false;
        File temp = new File(root, key + ".tmp");
        if (offset > 0 && temp.length() != offset) return false;
        try (FileOutputStream out = new FileOutputStream(temp, offset > 0)) {
            byte[] bytes = Base64.decode(chunk, Base64.NO_WRAP);
            if (bytes.length + offset > 128 * 1024 * 1024) return false;
            out.write(bytes);
            return true;
        } catch (Exception error) { return false; }
    }
    @JavascriptInterface public synchronized boolean finish(String key) {
        if (!valid(key)) return false;
        File temp = new File(root, key + ".tmp");
        try {
            return digest(new FileInputStream(temp)).equals(key) && temp.renameTo(new File(root, key));
        } catch (Exception error) { return false; }
    }
    private Map<String, String> parse(String raw) throws Exception {
        JSONObject lock = new JSONObject(raw);
        String catalog;
        try (InputStream in = context.getAssets().open("site/mod-catalog.json");
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            catalog = out.toString("UTF-8");
        }
        // Hash the original JSON object bytes, never a platform-dependent re-serialization.
        int start = catalog.indexOf("\"files\":");
        if (start < 0 || !digest(new java.io.ByteArrayInputStream(
                catalog.substring(start + 8, catalog.length()-1).getBytes(StandardCharsets.UTF_8))).equals(lock.getString("base")))
            throw new IOException("Application resources changed");
        JSONArray files = lock.getJSONArray("files");
        Map<String, String> result = new HashMap<>();
        for (int i = 0; i < files.length(); i++) {
            JSONArray row = files.getJSONArray(i);
            String value = row.isNull(1) ? "" : row.getString(1);
            if (!value.isEmpty() && !has(value)) throw new IOException("Missing mod file");
            result.put(row.getString(0), value);
        }
        return result;
    }
    @JavascriptInterface public synchronized boolean mount(String key, String raw) {
        if (!valid(key) || raw == null || raw.length() > 4194304) return false;
        try {
            byte[] bytes = raw.getBytes(StandardCharsets.UTF_8);
            if (!key.equals(digest(new java.io.ByteArrayInputStream(bytes)))) return false;
            Map<String, String> files = parse(raw);
            File tmp = new File(root, key + ".pending");
            try (FileOutputStream out = new FileOutputStream(tmp)) { out.write(bytes); }
            if (!tmp.renameTo(new File(root, key + ".json"))) return false;
            mounted = key;
            table = files;
            return true;
        } catch (Exception error) { return false; }
    }
    synchronized WebResourceResponse serve(String key, String path, String type) {
        if (!valid(key) || path.contains("..") || path.contains("\\") || path.startsWith("/")) return null;
        try {
            if (!key.equals(mounted)) {
                File lock = new File(root, key + ".json");
                if (!digest(new FileInputStream(lock)).equals(key)) return null;
                table = parse(new String(java.nio.file.Files.readAllBytes(lock.toPath()), StandardCharsets.UTF_8));
                mounted = key;
            }
            String blob = table.get(path);
            if ("".equals(blob)) return null;
            InputStream data = blob == null ? context.getAssets().open("site/" + path)
                : new FileInputStream(new File(root, blob));
            if (blob != null && path.endsWith(".html")) {
                try (InputStream stream = data; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[8192]; int n;
                    while ((n = stream.read(buf)) != -1) out.write(buf, 0, n);
                    String page = out.toString("UTF-8").replace("<head>", "<head><script src='/native-download.js'></script>");
                    data = new java.io.ByteArrayInputStream(page.getBytes(StandardCharsets.UTF_8));
                }
            }
            return new WebResourceResponse(type, null, data);
        } catch (Exception error) { return null; }
    }
}
