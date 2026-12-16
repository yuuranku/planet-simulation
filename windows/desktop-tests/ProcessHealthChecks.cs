using PlanetSimulation.Desktop;

// 纯策略单测：输入为测试注入的 WebView2 进程故障枚举/时间，不启动 WebView，不结束任何进程。
internal static class ProcessHealthChecks
{
    private static void Assert(bool condition, string label)
    {
        if (!condition)
            throw new InvalidOperationException("ProcessHealth check failed: " + label);
    }

    private static ProcessHealthDecision Fail(WebViewProcessHealth h, ProcessFailureKind kind,
        ProcessFailureReason reason, int code, long now) =>
        h.OnFailure(new ProcessFailureInfo(kind, reason, code), now);

    public static void Run()
    {
        int cases = 0;
        // 暂时无响应：只第一次显示提示、重复事件只计数不刷屏；确认恢复前保持 Unresponsive。
        {
            var h = new WebViewProcessHealth();
            var first = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            Assert(first.State == ProcessHealthState.Unresponsive && first.Action == ProcessHealthAction.ShowUnresponsive && first.StateChanged, "first unresponsive shows notice");
            var second = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 200);
            Assert(second.State == ProcessHealthState.Unresponsive && second.Action == ProcessHealthAction.None && second.ConsecutiveUnresponsive == 2 && second.ShouldLog, "repeated unresponsive muted with sampled diagnostics");
            var third = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 250);
            Assert(third.Action == ProcessHealthAction.None && third.ConsecutiveUnresponsive == 3 && !third.ShouldLog, "third consecutive event fully quiet");
            for (int i = 0; i < 7; i++) _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 300);
            Assert(h.ConsecutiveUnresponsive == 10 && h.UnresponsiveEpisodes == 1 && h.State == ProcessHealthState.Unresponsive, "repeat counter no duplicate episode");
            Assert(h.TryBeginProbe(1000, 2000) > 0, "probe starts after unresponsive");
            Assert(h.TryBeginProbe(1100, 2000) == -1, "single in-flight probe");
            cases++;
        }
        // 只有成功探针能让状态恢复；失败/超时探针保持提示；完成间隔限制生效。
        {
            var h = new WebViewProcessHealth();
            _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            long token = h.TryBeginProbe(1000, 2000);
            var failed = h.CompleteProbe(token, false, 1200);
            Assert(failed.State == ProcessHealthState.Unresponsive && failed.Action == ProcessHealthAction.None && !failed.StateChanged, "failed probe keeps unresponsive");
            Assert(h.TryBeginProbe(1500, 2000) == -1, "probe interval enforced after finished");
            long second = h.TryBeginProbe(3200, 2000);
            Assert(second > token, "next probe token advances");
            var stale = h.CompleteProbe(token, true, 3300);
            Assert(stale.State == ProcessHealthState.Unresponsive && stale.Action == ProcessHealthAction.None, "stale probe ignored");
            var recovered = h.CompleteProbe(second, true, 3400);
            Assert(recovered.State == ProcessHealthState.Healthy && recovered.Action == ProcessHealthAction.ClearNotice && recovered.StateChanged && recovered.ShouldLog, "successful probe recovers");
            Assert(h.State == ProcessHealthState.Healthy && !h.ProbeInFlight && h.ConsecutiveUnresponsive == 0, "healthy clears streak");
            Assert(h.TryBeginProbe(5000, 2000) == -1, "no probe when healthy");
            Assert(h.CompleteProbe(second, true, 5000).Action == ProcessHealthAction.None, "duplicate completion ignored");
            cases++;
        }
        // 恢复后再次无响应是新的 episode，会再次提示；非主框架子进程只诊断，不影响当前页。
        {
            var h = new WebViewProcessHealth();
            _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            long token = h.TryBeginProbe(1000, 2000);
            _ = h.CompleteProbe(token, true, 1200);
            foreach (var kind in new[] { ProcessFailureKind.GpuProcessExited, ProcessFailureKind.UtilityProcessExited, ProcessFailureKind.SandboxHelperProcessExited, ProcessFailureKind.PpapiPluginProcessExited, ProcessFailureKind.PpapiBrokerProcessExited, ProcessFailureKind.FrameRenderProcessExited, ProcessFailureKind.UnknownProcessExited })
            {
                var d = Fail(h, kind, ProcessFailureReason.Crashed, 3, 1300);
                Assert(d.State == ProcessHealthState.Healthy && d.Action == ProcessHealthAction.DiagnoseOnly && d.ShouldLog, "non-fatal " + kind);
            }
            Assert(h.State == ProcessHealthState.Healthy && h.UnresponsiveEpisodes == 1 && h.DiagnosticEvents == 7, "diagnostics do not poison page state");
            var again = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 2000);
            Assert(again.StateChanged && again.Action == ProcessHealthAction.ShowUnresponsive && h.UnresponsiveEpisodes == 2 && h.ConsecutiveUnresponsive == 1, "second episode notifies");
            cases++;
        }
        // 主框架退出：页面不可继续；之后的无响应不能把严重状态降级；子进程退出也不能覆盖。
        {
            var h = new WebViewProcessHealth();
            _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            _ = h.CompleteProbe(h.TryBeginProbe(1000, 2000), true, 1100);
            var exited = Fail(h, ProcessFailureKind.RendererExited, ProcessFailureReason.Crashed, 5, 2000);
            Assert(exited.State == ProcessHealthState.PageUnavailable && exited.Action == ProcessHealthAction.ShowPageUnavailable, "renderer exit requires restart guidance");
            var again = Fail(h, ProcessFailureKind.RendererExited, ProcessFailureReason.Crashed, 5, 2001);
            Assert(again.Action == ProcessHealthAction.None && !again.StateChanged && !again.ShouldLog, "duplicate renderer exit quiet");
            var unresponsive = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 2100);
            Assert(unresponsive.State == ProcessHealthState.PageUnavailable && unresponsive.Action == ProcessHealthAction.None, "no downgrade to unresponsive");
            var gpu = Fail(h, ProcessFailureKind.GpuProcessExited, ProcessFailureReason.Crashed, 1, 2200);
            Assert(gpu.State == ProcessHealthState.PageUnavailable && gpu.Action == ProcessHealthAction.DiagnoseOnly, "gpu event does not overwrite page failure");
            Assert(h.TryBeginProbe(3000, 2000) == -1, "no probe for unavailable page");
            cases++;
        }
        // Browser 进程退出：环境不可继续，覆盖较轻状态，无响应迟到事件不得回退。
        {
            var h = new WebViewProcessHealth();
            _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            long token = h.TryBeginProbe(1000, 2000);
            var browser = Fail(h, ProcessFailureKind.BrowserExited, ProcessFailureReason.Unexpected, 1, 1100);
            Assert(browser.State == ProcessHealthState.EnvironmentUnavailable && browser.Action == ProcessHealthAction.ShowEnvironmentUnavailable, "browser exit environment unavailable");
            var late = h.CompleteProbe(token, true, 1200);
            Assert(late.State == ProcessHealthState.EnvironmentUnavailable && late.Action == ProcessHealthAction.None && late.StateChanged == false, "late probe cannot revive browser exit");
            var lateFailure = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 1300);
            Assert(lateFailure.State == ProcessHealthState.EnvironmentUnavailable && lateFailure.Action == ProcessHealthAction.None, "unresponsive after browser exit suppressed");
            Assert(h.TryBeginProbe(5000, 2000) == -1, "no probing after environment unavailable");
            cases++;
        }
        // 已关闭窗口的所有迟到事件/探针均为 no-op。
        {
            var h = new WebViewProcessHealth();
            _ = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259, 100);
            long token = h.TryBeginProbe(1000, 2000);
            h.MarkClosed();
            Assert(h.State == ProcessHealthState.Closed && !h.ProbeInFlight, "closed invalidates probe");
            Assert(h.CompleteProbe(token, true, 1100).Action == ProcessHealthAction.None, "closed probe ignored");
            foreach (var kind in new[] { ProcessFailureKind.RendererUnresponsive, ProcessFailureKind.RendererExited, ProcessFailureKind.BrowserExited, ProcessFailureKind.GpuProcessExited })
                Assert(Fail(h, kind, ProcessFailureReason.Unexpected, 1, 1200).Action == ProcessHealthAction.None && h.State == ProcessHealthState.Closed, "closed event ignored " + kind);
            Assert(h.TryBeginProbe(9000, 2000) == -1, "closed cannot probe");
            cases++;
        }
        // Reason/ExitCode 可组合（例如 Terminated/OOM/LaunchFailed）都作为暂时无响应；GPU 崩溃不会弹错误。
        {
            var h = new WebViewProcessHealth();
            var d = Fail(h, ProcessFailureKind.GpuProcessExited, ProcessFailureReason.Crashed, unchecked((int)0x8000ffff), 100);
            Assert(d.Action == ProcessHealthAction.DiagnoseOnly && h.State == ProcessHealthState.Healthy, "GPU crash non-fatal");
            var u = Fail(h, ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.OutOfMemory, 259, 200);
            Assert(u.State == ProcessHealthState.Unresponsive && u.Action == ProcessHealthAction.ShowUnresponsive, "unresponsive reason variant");
            cases++;
        }
        Console.WriteLine($"ProcessHealth policy checks PASS ({cases} cases)");
    }
}
