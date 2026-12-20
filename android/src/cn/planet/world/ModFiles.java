package cn.planet.world;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** APK-backed overlay. Web paths are map keys only, never private filesystem names. */
final class ModFiles implements Closeable {
    static final int BLOCK = 65536;
    private final Set<String> templates = new HashSet<>();
    private final JSONObject catalog;
    private static final Pattern HASH = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern BAD = Pattern.compile("[\\\\%?#:\\p{Cc}\\p{Cs}\\uFEFF]");
    // Disk transactions run on worker threads. The UI only releases a lock-free reference.
    private static final Object disk = new Object();
    private static final Set<ModFiles> live = java.util.concurrent.ConcurrentHashMap.newKeySet();
    final String mountId, manifestDigest, summary;
    final List<Item> files;
    private final Map<String, Item> byPath;
    private final File root;
    private volatile boolean closed;
    private final byte[] receipt;
    private volatile boolean published;

    static final class Item {
        final String path, digest, mime;
        final int size;
        private Item(JSONObject file) throws Exception {
            path = text(file, "path");
            digest = hashField(file, "digest");
            mime = text(file, "mime");
            size = integer(file, "size");
            check(file.length() == 5 && size >= 0 && size <= 64 * 1024 * 1024 && validPath(path), "文件路径或长度错误");
        }
    }

    static void check(boolean ok, String message) throws IOException {
        if (!ok) throw new IOException(message);
    }

    // Decode percent escapes exactly once. A literal U+FFFD is valid, malformed UTF-8 is not.
    static String decodePath(String encoded) {
        if (encoded.indexOf('%') < 0) return encoded;
        StringBuilder result = new StringBuilder();
        java.nio.ByteBuffer bytes = java.nio.ByteBuffer.allocate(encoded.length() / 3);
        java.nio.charset.CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder();
        for (int i = 0; i < encoded.length();) {
            if (encoded.charAt(i) != '%') {
                result.append(encoded.charAt(i++));
                continue;
            }
            bytes.clear();
            while (i < encoded.length() && encoded.charAt(i) == '%') {
                if (i + 2 >= encoded.length()) return null;
                char a = encoded.charAt(i + 1), b = encoded.charAt(i + 2);
                int hi = Character.digit(a, 16), lo = Character.digit(b, 16);
                if (a > 127 || b > 127 || hi < 0 || lo < 0) return null;
                bytes.put((byte) ((hi << 4) | lo));
                i += 3;
            }
            bytes.flip();
            try { result.append(decoder.decode(bytes)); }
            catch (java.nio.charset.CharacterCodingException invalid) { return null; }
        }
        return result.toString();
    }

    static boolean validPath(String path) {
        if (path == null || path.length() > 4096 || BAD.matcher(path).find()
                || !Normalizer.isNormalized(path, Normalizer.Form.NFC)) return false;
        for (String part : path.split("/", -1))
            if (part.isEmpty() || part.equals(".") || part.equals("..")) return false;
        return true;
    }

    static String mime(String path) {
        int dot = path.lastIndexOf('.');
        if (dot <= path.lastIndexOf('/') + 1) return "application/octet-stream";
        switch (path.substring(dot + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "wasm": return "application/wasm";
            case "svg": return "image/svg+xml";
            case "webp": return "image/webp";
            case "png": return "image/png";
            case "jpg": case "jpeg": return "image/jpeg";
            case "woff2": return "font/woff2";
            case "ttf": return "font/ttf";
            case "zip": return "application/zip";
            case "md": return "text/markdown";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    static int integer(JSONObject obj, String key) throws Exception {
        Object value = obj.get(key);
        check(value instanceof Integer, "无效整数 " + key);
        return (int)value;
    }
    static String text(JSONObject obj, String key) throws Exception {
        Object value = obj.get(key);
        check(value instanceof String, "无效文本 " + key);
        return (String)value;
    }
    private static String hashField(JSONObject obj, String key) throws Exception {
        String value = text(obj, key);
        check(HASH.matcher(value).matches(), "无效摘要 " + key);
        return value;
    }
    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(64);
        for (byte b : bytes) out.append(Integer.toHexString(256 + (b & 255)), 1, 3);
        return out.toString();
    }
    static String sha(byte[] value) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(value));
    }
    // Receipt fields have already been restricted to objects, arrays, non-control strings and bounded integers.
    static String canonical(Object value) throws Exception {
        StringBuilder result = new StringBuilder();
        if (value instanceof JSONObject) {
            JSONObject obj = (JSONObject)value;
            TreeSet<String> keys = new TreeSet<>();
            Iterator<String> it = obj.keys();
            while (it.hasNext()) keys.add(it.next());
            result.append('{');
            for (String key : keys) {
                if (result.length() > 1) result.append(',');
                result.append(canonical(key)).append(':').append(canonical(obj.get(key)));
            }
            return result.append('}').toString();
        }
        if (value instanceof JSONArray) {
            JSONArray array = (JSONArray)value;
            result.append('[');
            for (int i = 0; i < array.length(); i++) {
                if (i > 0) result.append(',');
                result.append(canonical(array.get(i)));
            }
            return result.append(']').toString();
        }
        if (value instanceof Integer) return value.toString();
        check(value instanceof String, "收据类型错误");
        return "\"" + value.toString().replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    private static boolean before(byte[] a, byte[] b) {
        for (int i = 0; i < Math.min(a.length, b.length); i++)
            if (a[i] != b[i]) return (a[i] & 255) < (b[i] & 255);
        return a.length < b.length;
    }

    ModFiles(File root, JSONObject catalog, String json) throws Exception {
        this(root, catalog, json, true);
    }
    private ModFiles(File root, JSONObject catalog, String json, boolean attach) throws Exception {
        this.root = root;
        this.catalog = catalog;
        JSONArray pages = catalog.getJSONArray("nativePages");
        for (int i = 0; i < pages.length(); i++) templates.add(pages.getString(i));
        check(json != null && json.length() <= 4 * 1024 * 1024 && json.getBytes(StandardCharsets.UTF_8).length <= 4 * 1024 * 1024, "文件清单过大");
        JSONObject info = new JSONObject(json);
        String code = hashField(info, "codeKey"), build = hashField(info, "build");
        check(info.length() == 8 && "android".equals(text(info, "platform"))
                && integer(info, "templateVersion") == 1 && build.equals(catalog.getString("build"))
                && integer(catalog, "version") == 1, "构建或协议已变化");
        manifestDigest = hashField(info, "manifestDigest");
        mountId = hashField(info, "mountId");
        JSONArray identity = new JSONArray().put(code).put(build).put(1).put("android");
        check(mountId.equals(sha(canonical(identity).getBytes(StandardCharsets.UTF_8))), "挂载身份错误");
        Set<String> ids = new LinkedHashSet<>(), slots = new HashSet<>();
        JSONArray packages = info.getJSONArray("packages");
        check(packages.length() > 0 && packages.length() <= 256, "包数量错误");
        List<String> labels = new ArrayList<>();
        for (int i = 0; i < packages.length(); i++) {
            JSONObject ref = packages.getJSONObject(i);
            String id = text(ref, "id");
            String version = text(ref, "version");
            check(ref.length() == 3 && id.length() <= 64 && id.matches("[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*")
                    && ids.add(id) && version.matches("(?:0|[1-9][0-9]{0,8})(?:\\.(?:0|[1-9][0-9]{0,8})){2}"), "包标识无效");
            labels.add(id + "@" + version + " (" + hashField(ref, "content").substring(0, 12) + ")");
        }
        JSONObject entries = catalog.getJSONObject("entries"), originals = catalog.getJSONObject("files");
        Iterator<String> contexts = entries.keys();
        while (contexts.hasNext()) slots.add(entries.getJSONObject(contexts.next()).getString("path"));
        JSONArray list = info.getJSONArray("files");
        check(list.length() > 0 && list.length() <= 65536, "文件数量超限");
        Map<String, Item> map = new LinkedHashMap<>();
        Set<String> names = new HashSet<>();
        StringBuilder changes = new StringBuilder();
        long total = 0;
        byte[] previous = new byte[0];
        for (int i = 0; i < list.length(); i++) {
            JSONObject row = list.optJSONObject(i);
            check(row != null, "文件表第 " + (i + 1) + " 项格式无效");
            try {
                Item item = new Item(row);
                String path = item.path, source = text(row, "source");
                byte[] key = path.getBytes(StandardCharsets.UTF_8);
                check(before(previous, key) && names.add(path.toLowerCase(Locale.ROOT)), "文件重复或未排序");
                previous = key;
                if ("add".equals(source)) {
                    String[] parts = path.split("/", 3);
                    check(parts.length == 3 && parts[0].equals("mods") && ids.contains(parts[1])
                            && mime(path).equals(item.mime), "新增文件地址或类型不符");
                } else {
                    changes.append("\n").append(source.equals("wrapped") ? "包装 " : "替换 ").append(path);
                    JSONObject original = originals.optJSONObject(path);
                    check(original != null && original.getBoolean("replaceable")
                            && original.getString("mime").equals(item.mime)
                            && ("override".equals(source) || ("wrapped".equals(source) && slots.contains(path))),
                            "不允许替换此资源");
                }
                total += item.size;
                check(total <= 256L * 1024 * 1024, "组合展开容量超限");
                map.put(path, item);
            } catch (Exception invalid) {
                throw new IOException("第 " + (i + 1) + " 项 " + row.optString("path", "?") + "：" + invalid.getMessage(), invalid);
            }
        }
        info.remove("manifestDigest");
        check(manifestDigest.equals(sha(canonical(info).getBytes(StandardCharsets.UTF_8))), "文件表摘要错误");
        receipt = json.getBytes(StandardCharsets.UTF_8);
        byPath = Collections.unmodifiableMap(map);
        files = Collections.unmodifiableList(new ArrayList<>(map.values()));
        summary = ids.size() + " 个代码包 " + labels + "\n" + files.size() + " 个文件，" + total
                + " 字节\n组合 " + code + "\n清单 " + manifestDigest + changes;
        if (attach) synchronized (disk) { live.add(this); }
    }

    String describeEntries(String raw) throws Exception {
        check(raw != null && raw.length() < 4 * 1024 * 1024, "执行入口过多");
        JSONArray list = new JSONArray(raw);
        StringBuilder summary = new StringBuilder();
        for (int i = 0; i < list.length(); i++) {
            JSONObject entry = list.getJSONObject(i);
            String path = text(entry, "path"), context = text(entry, "context");
            check(catalog.getJSONObject("entries").has(context) && byPath.containsKey(path)
                    && path.startsWith("mods/" + text(entry, "owner") + "/") && path.endsWith(".js") && !path.endsWith("/.js"), "入口引用错误 " + path);
            summary.append(context).append(" → ").append(path).append('\n');
        }
        return list.length() == 0 ? "无显式入口；替换内容也可能执行代码。" : summary.toString();
    }

    boolean revoked() { return closed; }
    Item lookup(String path) throws IOException {
        check(!closed, "挂载已撤销");
        return published ? byPath.get(path) : null;
    }

    private static boolean matches(Item item, InputStream in) throws IOException {
        MessageDigest md;
        try { md = MessageDigest.getInstance("SHA-256"); }
        catch (java.security.NoSuchAlgorithmException impossible) { throw new IOException(impossible); }
        byte[] block = new byte[BLOCK];
        int n;
        while ((n = in.read(block)) >= 0) md.update(block, 0, n);
        return hex(md.digest()).equals(item.digest);
    }
    InputStream open(Item item) throws IOException {
        check(lookup(item.path) == item, "文件未发布");
        FileInputStream in = new FileInputStream(new File(root, item.digest));
        try {
            check(in.getChannel().size() == item.size && matches(item, in), "模组缓存损坏");
            in.getChannel().position(0);
            check(!closed, "挂载已撤销");
            return in;
        } catch (IOException e) { in.close(); throw e; }
    }

    boolean cached(Item item) throws IOException {
        File file = new File(root, item.digest);
        if (!file.isFile() || file.length() != item.size) return false;
        try (InputStream in = new FileInputStream(file)) {
            if (!matches(item, in)) return false;
        }
        checkSlot(item, file);
        return true;
    }

    private static final Pattern PREFIX = Pattern.compile(
            "(?i)^[\\s\\uFEFF]*<!doctype html>\\s*<html(?:\\s+lang=\"[a-z0-9_-]+\")?>\\s*<head>");
    private static final String BRIDGE = "<script src=\"/native-download.js\"></script>";
    private static final Pattern HEAD = Pattern.compile("(?i)^<head(?=[\\s/>])");
    private static final Pattern ATTR = Pattern.compile(
            "(?i)\"[^\"]*\"|'[^']*'|[\\s/](src)\\s*=\\s*['\"]?/native-download\\.js(?=['\"\\s>?#])");
    private static final Pattern RAW = Pattern.compile("(?i)^<(script|style|title|textarea)(?=[\\s/>])");

    private static void skipText(BufferedReader in, String name) throws IOException {
        String end = "</" + name;
        int ch;
        while ((ch = in.read()) != -1) {
            if (ch != '<') continue;
            in.mark(end.length() + 1);
            int i = 1;
            while (i < end.length() && Character.toLowerCase(in.read()) == end.charAt(i)) i++;
            if (i == end.length()) {
                int next = in.read();
                if (next == '>' || next == '/' || Character.isWhitespace(next)) return;
            }
            in.reset();
        }
    }

    private void checkSlot(Item item, File file) throws IOException {
        if (!templates.contains(item.path)) return;
        try (BufferedReader in = Files.newBufferedReader(file.toPath(), StandardCharsets.UTF_8)) {
            in.mark(4097);
            StringBuilder prefix = new StringBuilder();
            int ch;
            while (prefix.length() < 4096 && (ch = in.read()) != -1) prefix.append((char)ch);
            java.util.regex.Matcher head = PREFIX.matcher(prefix);
            check(head.find() && head.end() <= 4000 && prefix.indexOf(BRIDGE, head.end()) == head.end(), "下载桥缺失或重复");
            in.reset();
            in.skip(head.end() + BRIDGE.length());
            // The required bridge is consumed. Scan for additional tags without buffering script bodies.
            while ((ch = in.read()) != -1) {
                if (ch != '<') continue;
                in.mark(4);
                int first = in.read();
                if (first == '!' && in.read() == '-' && in.read() == '-') {
                    // Match the same abrupt empty and --!> endings as nativeHead.
                    int a = 0, b = 0, c = 0, length = 0;
                    while ((ch = in.read()) != -1) {
                        if (ch == '>' && (length == 0 || length == 1 && c == '-'
                                || b == '-' && c == '-' || a == '-' && b == '-' && c == '!')) break;
                        a = b; b = c; c = ch; length++;
                    }
                    continue;
                }
                in.reset();
                if (!(first >= 'a' && first <= 'z' || first >= 'A' && first <= 'Z')) continue;
                StringBuilder tag = new StringBuilder("<");
                int quote = 0;
                boolean value = false;
                while ((ch = in.read()) != -1) {
                    tag.append((char)ch);
                    check(tag.length() <= 65536, "HTML 标记过长");
                    if (quote != 0) {
                        if (quote == ch) quote = 0;
                    } else if (ch == '>') break;
                    else if (!Character.isWhitespace(ch)) {
                        if (value && (ch == '"' || ch == '\'')) quote = ch;
                        value = ch == '=';
                    }
                }
                check(!HEAD.matcher(tag).find(), "下载桥缺失或重复");
                java.util.regex.Matcher raw = RAW.matcher(tag);
                if (!raw.find()) continue;
                String name = raw.group(1).toLowerCase(Locale.ROOT);
                if ("script".equals(name)) {
                    java.util.regex.Matcher attr = ATTR.matcher(tag);
                    while (attr.find()) check(attr.group(1) == null, "下载桥缺失或重复");
                }
                skipText(in, name);
            }
        }
    }

    private File temp() throws IOException {
        check(root.isDirectory() || root.mkdirs() || root.isDirectory(), "无法创建模组缓存");
        return File.createTempFile("part-", ".tmp", root);
    }
    private static void move(File from, File to) throws IOException {
        Files.move(from.toPath(), to.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
    }

    final class Upload implements Closeable {
        private final File part;
        private final Item item;
        private final FileOutputStream stream;
        private final MessageDigest hash;
        private int offset;
        Upload(Item item) throws Exception {
            this.item = item;
            hash = MessageDigest.getInstance("SHA-256");
            part = temp();
            stream = new FileOutputStream(part);
        }
        int offset() { return offset; }
        void write(int at, byte[] data) throws IOException {
            check(at == offset && data.length > 0 && data.length == Math.min(BLOCK, item.size - at), "分块长度或位置错误");
            stream.write(data);
            hash.update(data);
            offset += data.length;
        }
        void finish(int at) throws Exception {
            check(at == offset && at == item.size && item.digest.equals(hex(hash.digest())), "文件校验失败");
            stream.getFD().sync();
            stream.close();
            checkSlot(item, part);
            move(part, new File(root, item.digest));

        }
        @Override public void close() throws IOException {
            try { stream.close(); } finally { part.delete(); }
        }
    }

    // Only parse bounded indexes that agree with the APK and their canonical digest.
    private static ModFiles readIndex(File index, JSONObject catalog) {
        if (!index.isFile() || index.length() > 4 * 1024 * 1024) return null;
        try {
            String json = new String(Files.readAllBytes(index.toPath()), StandardCharsets.UTF_8);
            ModFiles old = new ModFiles(index.getParentFile(), catalog, json, false);
            return index.getName().equals(old.mountId + ".json") ? old : null;
        } catch (Exception | StackOverflowError invalid) { return null; }
    }

    private void checkIndex(File index) throws IOException {
        ModFiles old = readIndex(index, catalog);
        check(old == null || manifestDigest.equals(old.manifestDigest), "已有同地址的不同收据");
    }

    void validateForPublish() throws IOException {
        check(!closed, "启动已撤销");
        for (Item item : files) check(cached(item), "文件尚未传输完成或内容损坏 " + item.path);
        checkIndex(new File(root, mountId + ".json"));
    }

    void publish() throws Exception {
        validateForPublish();
        File index = new File(root, mountId + ".json");
        File stage = temp();
        try {
            try (FileOutputStream out = new FileOutputStream(stage)) {
                out.write(receipt);
                out.getFD().sync();
            }
            synchronized (disk) {
                check(!closed, "启动已撤销");
                checkIndex(index);
                move(stage, index);
                published = true;
            }
        } finally { stage.delete(); }
        sweep(root, catalog, this);
    }

    private void protect(Set<String> keep) {
        keep.add(mountId + ".json");
        for (Item item : files) keep.add(item.digest);
    }

    static void sweep(File root, JSONObject catalog, ModFiles newest) {
        synchronized (disk) {
            File[] all = root.listFiles();
            if (all == null) return;
            Set<String> keep = new HashSet<>();
            boolean active = false;
            for (ModFiles session : live) {
                if (!session.root.equals(root)) continue;
                active = true;
                session.protect(keep);
            }
            if (newest == null) {
                // Recheck at cold start or after interruption. Preserve the last good warm cache.
                Arrays.sort(all, Comparator.comparingLong(File::lastModified).reversed());
                for (File index : all) {
                    if (!index.getName().matches("[0-9a-f]{64}\\.json")) continue;
                    ModFiles old = readIndex(index, catalog);
                    if (old == null) continue;
                    boolean intact = true;
                    for (Item item : old.files) {
                        File file = new File(root, item.digest);
                        if (!file.isFile() || file.length() != item.size) { intact = false; break; }
                    }
                    if (intact) { old.protect(keep); break; }
                }
            }
            for (File file : all) {
                String name = file.getName();
                if (!keep.contains(name) && (name.matches("[0-9a-f]{64}(\\.json)?")
                        || ((!active || newest != null && live.size() == 1)
                            && name.startsWith("part-") && name.endsWith(".tmp")))) file.delete();
            }
        }
    }

    void discard() { close(); sweep(root, catalog, null); }

    @Override public void close() {
        closed = true;
        published = false;
        live.remove(this);
    }
}
