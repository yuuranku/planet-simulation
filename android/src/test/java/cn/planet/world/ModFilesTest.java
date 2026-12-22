package cn.planet.world;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.FutureTask;

import static org.junit.Assert.*;

public final class ModFilesTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();
    private static final String H = new String(new char[64]).replace('\0','0');
    // Computed independently by ModOverlay.hash([codeKey, build, 1, "android"]).
    private static final String ID = "54b5fe1feebebe4698a1623c002222199e7aaf12d7dabb11893edc4c7fdce39a";
    private static final String ADD = "mods/demo/测试.js";
    private static final String SLOT = "<!doctype html><html lang=\"zh-CN\"><head><script src=\"/native-download.js\"></script>";

    private JSONObject catalog() throws Exception {
        JSONObject html = new JSONObject().put("mime", "text/html").put("replaceable", true);
        return new JSONObject().put("version", 1).put("build", H).put("nativePages", new JSONArray().put("index.html"))
                .put("files", new JSONObject().put("index.html", html))
                .put("entries", new JSONObject().put("shell", new JSONObject().put("path", "index.html")));
    }

    private JSONObject receipt(String path, byte[] data) throws Exception {
        JSONObject row = new JSONObject().put("path", path).put("size", data.length)
                .put("digest", ModFiles.sha(data)).put("mime", ModFiles.mime(path))
                .put("source", path.startsWith("mods/") ? "add" : "wrapped");
        JSONObject pkg = new JSONObject().put("id", "demo").put("version", "1.0.0").put("content", H);
        JSONObject body = new JSONObject().put("codeKey", H).put("build", H).put("platform", "android")
                .put("mountId", ID).put("templateVersion", 1)
                .put("files", new JSONArray().put(row)).put("packages", new JSONArray().put(pkg));
        return body.put("manifestDigest", ModFiles.sha(ModFiles.canonical(body).getBytes(StandardCharsets.UTF_8)));
    }

    private ModFiles read(JSONObject receipt) throws Exception {
        return new ModFiles(folder.getRoot(), catalog(), receipt.toString());
    }
    private static void send(ModFiles mount, byte[] data) throws Exception {
        try (ModFiles.Upload writer = mount.new Upload(mount.files.get(0))) {
            for (int i = 0; i < data.length; i += ModFiles.BLOCK)
                writer.write(i, java.util.Arrays.copyOfRange(data, i, Math.min(data.length, i + ModFiles.BLOCK)));
            writer.finish(data.length);
        }
    }

    @Test public void receiptAgreesWithWebAndRejectsTampering() throws Exception {
        JSONObject body = receipt(ADD, new byte[0]);
        assertEquals("05d512069cf6cc05028190f15c35bab10319845bea2585d96d41ce9f70277d18", body.getString("manifestDigest"));
        try (ModFiles m = read(body)) {
            send(m, new byte[0]);
            m.publish();
            assertNotNull(m.lookup(ADD));
        }
        assertThrows(IOException.class, () -> read(body.put("manifestDigest", H)));
        assertThrows(IOException.class, () -> read(receipt("mods/other/test.js", new byte[0])));
        assertThrows(IOException.class, () -> read(receipt("native-download.js", new byte[0])));
        assertThrows(IOException.class, () -> read(receipt(ADD, new byte[0]).put("platform", "web")));
    }

    @Test public void resourcePathsDistinguishReplacementCharacterFromInvalidBytes() {
        String path = ModFiles.decodePath("mods/demo/%EF%BF%BD+%e5%9f%8e.js");
        assertEquals("mods/demo/\uFFFD+城.js", path);
        assertTrue(ModFiles.validPath(path));
        assertEquals("x\uFFFD.js", ModFiles.decodePath("x\uFFFD.js"));
        for (String invalid : new String[]{"%", "%2", "%GG", "%ff", "%C0%AF", "%ED%A0%80", "%EF%BF", "%E2x%82%AC"})
            assertNull(invalid, ModFiles.decodePath(invalid));
    }

    @Test public void noPathAliases() {
        for (String path : new String[] {"", "/a", "x/", "x//a", "../x", "x/./z", "C:x", "x\\y", "%2F",
                "a#b", "a?b", "x\ny", "e\u0301", "\uD800"}) assertFalse(path, ModFiles.validPath(path));
        assertTrue(ModFiles.validPath(ADD));
        assertEquals("application/octet-stream", ModFiles.mime("mods/demo/.js"));
        assertEquals("text/javascript", ModFiles.mime("mods/demo/.entry.js"));
    }

    @Test public void interruptedChunksNeverPublishAndCancelledJobsCannotReactivate() throws Exception {
        byte[] data = new byte[ModFiles.BLOCK + 1];
        try (ModFiles m = read(receipt(ADD, data))) {
            try (ModFiles.Upload w = m.new Upload(m.files.get(0))) {
                w.write(0, new byte[ModFiles.BLOCK]);
                assertThrows(IOException.class, () -> w.write(0, new byte[1]));
                assertThrows(IOException.class, () -> w.finish(data.length));
            }
            assertThrows(IOException.class, m::publish);
            assertFalse(new File(folder.getRoot(), ID + ".json").exists());
            try (ModFiles.Upload w = m.new Upload(m.files.get(0))) {
                w.write(0, new byte[ModFiles.BLOCK]);
                w.write(ModFiles.BLOCK, new byte[1]);
                w.finish(data.length);
            }
            m.close();
            assertThrows(IOException.class, m::publish);
        }
    }

    private void assertRejectedPage(String html) throws Exception {
        byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
        try (ModFiles m = read(receipt("index.html", bytes))) {
            assertThrows(IOException.class, () -> send(m, bytes));
        }
    }

    @Test public void rawTextAndLanguageVariantsDoNotHideDuplicateSlots() throws Exception {
        String body = "<script data-doc='example src=/native-download.js '>for(let i=0; i<n; i++){} // don't <head>" + new String(new char[70000]).replace('\0','x')
                + "</SCRIPT><style>/* <head> */</style>人口 < 100 don't <'";
        for (String prefix : new String[]{SLOT.replace(" lang=\"zh-CN\"", ""), "\uFEFF" + SLOT.replace("zh-CN","zh-Hans")}) {
            byte[] data = (prefix + body).getBytes(StandardCharsets.UTF_8);
            try (ModFiles m = read(receipt("index.html", data))) { send(m, data); }
        }
        for (String extra : new String[]{"<head>", "<script src='/native-download.js'></script>"}) {
            assertRejectedPage(SLOT + body + extra);
        }
    }

    @Test public void originalDownloadSlotRequiredExactlyOnce() throws Exception {
        for (String html : new String[]{"<head>", SLOT + SLOT, SLOT + "<head>", SLOT + "<script src='/native-download.js'></script>"}) {
            assertRejectedPage(html);
        }
        byte[] valid = (SLOT + "<!--<head><script src='/native-download.js'></script>-->"
                + "<script src='mods/demo/native-download.js'></script>native-download.js").getBytes(StandardCharsets.UTF_8);
        try (ModFiles m = read(receipt("index.html", valid))) {
            send(m, valid);
            assertNull(m.lookup("index.html"));
            m.publish();
            assertNotNull(m.lookup("index.html"));
            assertNull(m.lookup("engine/index.html")); // unmodified pages fall back to assets
        }
    }

    @Test public void concurrentPublicationWarmReuseAndCorruptionRecovery() throws Exception {
        byte[] bytes = new byte[]{42};
        JSONObject body = receipt(ADD, bytes);
        File orphan = new File(folder.getRoot(), "part-orphan.tmp");
        assertTrue(orphan.createNewFile());
        try (ModFiles a = read(body); ModFiles b = read(body)) {
            send(a, bytes);
            assertTrue(b.cached(b.files.get(0)));
            FutureTask<Void> task = new FutureTask<>(() -> { a.publish(); return null; });
            new Thread(task).start();
            b.publish();
            task.get();
            try (InputStream in = a.open(a.lookup(ADD))) { assertEquals(42, in.read()); }
        }
        Files.write(new File(folder.getRoot(), ModFiles.sha(bytes)).toPath(), new byte[]{99});
        try (ModFiles fresh = read(body)) {
            assertFalse(fresh.cached(fresh.files.get(0)));
            assertThrows(IOException.class, () -> send(fresh, new byte[]{99}));
            send(fresh, bytes);
            fresh.publish();
            assertFalse(orphan.exists());
        }
        try (ModFiles conflict = read(receipt(ADD, new byte[]{1}))) {
            send(conflict, new byte[]{1});
            assertThrows(IOException.class, conflict::publish);
        }
    }

    @Test public void brokenIndexRebuildAndRevokedReads() throws Exception {
        byte[] data = {7};
        File index = new File(folder.getRoot(), ID + ".json");
        Files.write(index.toPath(), new byte[]{'{'});
        try (ModFiles m = read(receipt(ADD, data))) {
            send(m, data);
            m.publish();
            assertTrue(index.length() > 1);
            ModFiles.Item item = m.lookup(ADD);
            Files.write(new File(folder.getRoot(), item.digest).toPath(), new byte[]{8});
            assertFalse(m.cached(item));
            assertThrows(IOException.class, () -> m.open(item));
            m.close();
            assertThrows(IOException.class, () -> m.lookup("engine/index.html"));
        }
        Files.write(index.toPath(), new byte[]{'{'});
        ModFiles.sweep(folder.getRoot(), catalog(), null);
        assertFalse(index.exists());
        assertFalse(new File(folder.getRoot(), ModFiles.sha(data)).exists());
    }

    @Test public void cancelledCacheRetainsOtherActiveOwners() throws Exception {
        byte[] data = {31};
        try (ModFiles a = read(receipt(ADD, data)); ModFiles b = read(receipt(ADD, data))) {
            send(a, data);
            a.discard();
            assertTrue(b.cached(b.files.get(0)));
            b.discard();
            assertFalse(new File(folder.getRoot(), ModFiles.sha(data)).exists());
        }
    }

    @Test public void commentEndingsCannotHideAdditionalTags() throws Exception {
        for (String end : new String[]{"<!-->", "<!--->", "<!-- note --!>", "<!---->"}) {
            for (String tag : new String[]{"<head>", "<script src='/native-download.js'></script>"}) {
                assertRejectedPage(SLOT + end + tag);
            }
        }
    }

    @Test public void negativeSkipCannotEscapeRange() throws Exception {
        File file = folder.newFile();
        Files.write(file.toPath(), new byte[]{1,2,3,4});
        try (InputStream in = new ModResponse(new FileInputStream(file), 4, false, "bytes=1-2").body) {
            assertEquals(0, in.skip(-1));
            assertEquals(2, in.read());
            assertEquals(1, in.skip(8));
            assertEquals(0, in.skip(-2));
            assertEquals(-1, in.read());
        }
        InputStream broken = new ByteArrayInputStream(new byte[]{1,2,3,4}) {
            @Override public long skip(long n) { return -1; }
        };
        try (InputStream in = new ModResponse(broken, 4, false, "bytes=2-2").body) {
            assertEquals(3, in.read());
            assertEquals(-1, in.read());
        }
    }

    private ModResponse response(boolean head, String range) throws IOException {
        return new ModResponse(new ByteArrayInputStream(new byte[]{1,2,3,4}), 4, head, range);
    }

    @Test public void resourceRangeSemantics() throws Exception {
        ModResponse full = response(false, null);
        assertEquals(200, full.status);
        assertEquals("4", full.headers.get("Content-Length"));
        ModResponse head = response(true, null);
        assertEquals(200, head.status);
        assertEquals("4", head.headers.get("Content-Length"));
        assertEquals(-1, head.body.read());
        for (String range : new String[]{"bytes=0-1", "bytes=80-90"}) {
            ModResponse rangedHead = response(true, range);
            assertEquals(200, rangedHead.status);
            assertEquals("4", rangedHead.headers.get("Content-Length"));
            assertFalse(rangedHead.headers.containsKey("Content-Range"));
            assertEquals(-1, rangedHead.body.read());
        }
        ModResponse partial = response(false, "bytes=1-2");
        assertEquals(206, partial.status);
        assertEquals("bytes 1-2/4", partial.headers.get("Content-Range"));
        assertEquals(2, partial.body.read());
        assertEquals(3, partial.body.read());
        assertEquals(-1, partial.body.read());
        assertEquals(4, response(false, "bytes=-1").body.read());
        assertEquals(2, response(false, "bytes=1-").body.read());
        for (String invalid : new String[]{"bytes=4-", "bytes=-0", "bytes=3-1", "bytes=1-2,3-4"}) {
            ModResponse result = response(false, invalid);
            assertEquals(416, result.status);
            assertEquals("bytes */4", result.headers.get("Content-Range"));
            assertEquals(-1, result.body.read());
        }
    }
}
