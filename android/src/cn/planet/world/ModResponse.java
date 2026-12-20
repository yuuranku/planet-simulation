package cn.planet.world;

import java.io.*;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Single-range HTTP semantics shared by APK assets and mounted files. */
final class ModResponse {
    private static final Pattern RANGE = Pattern.compile("bytes=([0-9]*)-([0-9]*)", Pattern.CASE_INSENSITIVE);
    final int status;
    final Map<String, String> headers = new HashMap<>();
    final InputStream body;

    ModResponse(InputStream in, long size, boolean head, String range) throws IOException {
        headers.put("Cache-Control", "no-store");
        headers.put("Accept-Ranges", "bytes");
        long first = 0, end = size;
        if (range != null && !head) {
            try {
                Matcher m = RANGE.matcher(range.trim());
                if (!m.matches()) throw new NumberFormatException();
                if (m.group(1).isEmpty()) first = Math.max(0, size - Long.parseLong(m.group(2)));
                else {
                    first = Long.parseLong(m.group(1));
                    if (!m.group(2).isEmpty()) end = Math.min(size - 1, Long.parseLong(m.group(2))) + 1;
                }
            } catch (NumberFormatException invalid) { first = size; }
            if (first >= end) {
                in.close();
                status = 416;
                headers.put("Content-Range", "bytes */" + size);
                headers.put("Content-Length", "0");
                body = new ByteArrayInputStream(new byte[0]);
                return;
            }
            headers.put("Content-Range", "bytes " + first + "-" + (end - 1) + "/" + size);
            status = 206;
        } else status = 200;
        long length = end - first;
        headers.put("Content-Length", Long.toString(length));
        if (head) {
            in.close();
            body = new ByteArrayInputStream(new byte[0]);
            return;
        }
        try {
            while (first > 0) {
                long count = in.skip(first);
                if (count <= 0) {
                    if (in.read() < 0) throw new EOFException();
                    count = 1;
                }
                first -= count;
            }
        } catch (IOException e) { in.close(); throw e; }
        body = new FilterInputStream(in) {
            long left = length;
            @Override public int read() throws IOException {
                if (left == 0) return -1;
                int value = super.read();
                if (value >= 0) left--;
                return value;
            }
            @Override public int read(byte[] bytes, int start, int len) throws IOException {
                if (len == 0) return 0;
                if (left == 0) return -1;
                int count = super.read(bytes, start, (int)Math.min(left, len));
                if (count > 0) left -= count;
                return count;
            }
            @Override public long skip(long count) throws IOException {
                if (count <= 0 || left == 0) return 0;
                long skipped = super.skip(Math.min(left, count));
                left -= skipped;
                return skipped;
            }
            @Override public int available() throws IOException { return (int)Math.min(left, super.available()); }
            @Override public boolean markSupported() { return false; }
            @Override public void reset() throws IOException { throw new IOException("不支持重置分段读取"); }
        };
    }
}
