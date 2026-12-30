package cn.planet.world;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** One native approval and one immutable manifest per original-page navigation.
 * Only the background thread waits for evaluateJavascript. No JavaScript interface is installed.
 */
final class ModTransfer {
    interface Host {
        boolean current();
        void done(ModFiles result, String error, String worldHash);
    }

    private static final String API = "window.__planetModTransfer";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Activity activity;
    private final WebView view;
    private final Host host;
    private final Thread worker;
    private volatile boolean stopped;
    private AlertDialog dialog;
    private volatile String job;
    private volatile boolean committing;
    private String command(String suffix) {
        return API + " && " + API + ".job === '" + job + "' && " + API + suffix;
    }

    ModTransfer(Activity activity, WebView view, Host host) {
        this.activity = activity;
        this.view = view;
        this.host = host;
        worker = new Thread(this::run, "Planet-ModTransfer");
    }
    void start() { worker.start(); }

    void cancel(boolean notify) {
        if (stopped) return;
        stopped = true;
        worker.interrupt();
        if (dialog != null) dialog.dismiss();
        if (notify && host.current()) {
            final String js = job != null
                    ? command(".cancel('原生启动已取消')")
                    : API + " && " + API + ".cancel && " + API + ".cancel('原生启动已取消')";
            main.post(() -> view.evaluateJavascript(js, null));
            host.done(null, committing ? "已进入提交阶段，停止切页。请检查已保存的组合" : "已取消启动", "");
        }
    }

    private boolean valid() { return !stopped && host.current(); }
    private String evaluate(String suffix) throws Exception {
        CompletableFuture<String> answer = new CompletableFuture<>();
        main.post(() -> {
            if (!valid()) { answer.cancel(false); return; }
            if (suffix.equals(".complete()")) committing = true;
            view.evaluateJavascript(job == null ? API + " && " + API + ".accept()" : command(suffix), json -> {
                if (valid()) answer.complete(json); else answer.cancel(false);
            });
        });
        return answer.get(15, TimeUnit.SECONDS);
    }

    private void approve(ModFiles files, String entries) throws Exception {
        CompletableFuture<Boolean> approved = new CompletableFuture<>();
        main.post(() -> {
            if (!valid()) { approved.cancel(false); return; }
            dialog = new AlertDialog.Builder(activity).setTitle("允许本次运行第三方代码？")
                    .setMessage("模组可读取和修改游戏存档，并能调用现有 Android 数据和下载接口。请只运行可信来源。\n\n" + files.summary + "\n\n执行入口（页面声明）\n" + entries)
                    .setNegativeButton("取消", (d,w) -> approved.complete(false))
                    .setPositiveButton("仅此次允许", (d,w) -> approved.complete(valid()))
                    .setOnCancelListener(d -> approved.complete(false)).show();
        });
        ModFiles.check(approved.get(3, TimeUnit.MINUTES), "已取消启动");
    }

    static JSONObject catalog(Activity activity) throws Exception {
        try (InputStream in = activity.getAssets().open("site/mod-catalog.json")) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            int n;
            while ((n = in.read(block)) >= 0) buffer.write(block, 0, n);
            return new JSONObject(buffer.toString("UTF-8"));
        }
    }

    private void receive(ModFiles files, int index) throws Exception {
        ModFiles.Item item = files.files.get(index);
        if (files.cached(item)) return;
        try (ModFiles.Upload target = files.new Upload(item)) {
            int wait = 8;
            long start = System.nanoTime();
            while (!stopped) {
                int offset = target.offset();
                String raw = evaluate(".next(" + index + "," + offset + ")");
                ModFiles.check(raw != null && raw.length() <= 90000, "分块响应过大");
                JSONObject reply = new JSONObject(raw);
                String state = ModFiles.text(reply, "state");
                if ("pending".equals(state)) {
                    ModFiles.check(System.nanoTime() - start < TimeUnit.SECONDS.toNanos(30), "等待分块超时");
                    Thread.sleep(wait);
                    wait = Math.min(250, wait * 2);
                    continue;
                }
                ModFiles.check("ready".equals(state) || "eof".equals(state), "读取模组文件失败");
                ModFiles.check(ModFiles.integer(reply, "fileIndex") == index && ModFiles.integer(reply, "offset") == offset,
                        "分块顺序错误");
                int length = ModFiles.integer(reply, "length");
                if ("eof".equals(state)) {
                    ModFiles.check(length == 0 && !reply.has("data"), "无效文件结尾");
                    target.finish(offset);
                    return;
                }
                byte[] bytes = Base64.getDecoder().decode(ModFiles.text(reply, "data"));
                ModFiles.check(length == bytes.length, "分块长度错误");
                target.write(offset, bytes);
                wait = 8;
                start = System.nanoTime();
            }
            throw new InterruptedException();
        }
    }

    private void run() {
        ModFiles files = null;
        String error = "无法加载模组，请返回原版重试";
        try {
            File root = new File(activity.getFilesDir(), "mod-cache");
            Object token = new org.json.JSONArray("[" + evaluate(".accept()") + "]").get(0);
            ModFiles.check(token instanceof String && UUID.fromString(token.toString()).toString().equals(token), "原生接单已失效，请重试");
            job = token.toString();
            JSONObject catalog = catalog(activity);
            files = new ModFiles(root, catalog, evaluate(".info()"));
            String entries = evaluate(".entries()");
            approve(files, files.describeEntries(entries));
            for (int i = 0; i < files.files.size(); i++) {
                if (stopped) throw new InterruptedException();
                try { receive(files, i); }
                catch (IOException invalid) {
                    throw new IOException("第 " + (i + 1) + " 项 " + files.files.get(i).path + "：" + invalid.getMessage(), invalid);
                }
            }
            try (ModFiles current = new ModFiles(root, catalog, evaluate(".info()"))) {
                ModFiles.check(files.manifestDigest.equals(current.manifestDigest), "确认后文件表已变化");
            }
            if (stopped) throw new InterruptedException();
            String raw = evaluate(".worldHash()");
            ModFiles.check(raw != null && raw.length() <= 65536, "世界地址过长");
            Object hash = new org.json.JSONArray("[" + raw + "]").get(0);
            ModFiles.check(hash instanceof String && (hash.equals("") || hash.toString().startsWith("#w="))
                    && !hash.toString().matches("(?s).*\\p{Cc}.*"), "世界地址错误");
            files.validateForPublish();
            ModFiles.check("true".equals(evaluate(".complete()")), "授权失效，请重新启动");
            long start = System.nanoTime();
            while (true) {
                String committed = evaluate(".committed()");
                if ("true".equals(committed)) break;
                ModFiles.check("false".equals(committed) && System.nanoTime() - start < TimeUnit.SECONDS.toNanos(30),
                        "组合提交失败或超时");
                Thread.sleep(50);
            }
            files.publish();
            ModFiles.check("true".equals(evaluate(".ack()")), "原生确认失败，请重试");
            ModFiles ready = files;
            main.post(() -> {
                if (valid()) host.done(ready, null, hash.toString());
                else ready.close();
            });
            files = null;
            return;
        } catch (TimeoutException timeout) {
            error = "原生端等待响应超时，请保持前台并重试";
        } catch (org.json.JSONException | IllegalArgumentException invalid) {
            error = "原生传输格式不符，请更新应用并检查包内容";
        } catch (IOException e) {
            if (e.getMessage() != null) error = e.getMessage();
        } catch (Exception | StackOverflowError ignored) {
            // Malformed JSON, a destroyed navigation or a timed-out callback cannot authorize a launch.
        } finally {
            if (files != null) files.discard();
        }
        String message = (committing ? "已进入提交阶段，请核对组合状态。" : "") + error;
        main.post(() -> {
            if (dialog != null) dialog.dismiss();
            if (!valid()) return;
            if (job != null) {
                String reason = message.contains("超时") ? "原生启动超时，请重试"
                        : message.contains("取消") ? "已取消启动" : "原生校验或提交失败，请核对文件和存储空间";
                view.evaluateJavascript(command(".cancel(" + JSONObject.quote(reason) + ")"), null);
            }
            host.done(null, message, "");
        });
    }
}
