using System.IO;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using PlanetSimulation.Desktop;

// Keep the production WebView2, download events, close handler and draft bridge.
// Only replace user choices. Never open a real file chooser in unattended checks.
internal sealed class CheckDialogs : DesktopDialogs
{
    public MainWindow Window { get; set; } = null!;
    private readonly List<string> prompts = [];
    private MessageBoxResult choice = MessageBoxResult.Cancel;
    private string? destination;
    private WebView2 View => (WebView2)Window.FindName("Browser");

    internal override string? ChooseDownloadPath(Window owner, SaveFileDialog dialog) =>
        dialog.OverwritePrompt ? destination : throw new InvalidOperationException("Overwrite prompt disabled");

    internal override MessageBoxResult ShowClosePrompt(Window owner, string text, string caption, MessageBoxButton buttons, MessageBoxImage image)
    {
        prompts.Add(caption);
        return buttons == MessageBoxButton.OK ? MessageBoxResult.OK : choice;
    }

    private async Task ExpectBlockedAsync(params string[] expected)
    {
        prompts.Clear();
        Window.Close();
        Window.Close();
        for (int i = 0; i < 100 && prompts.Count < expected.Length; i++)
            await Task.Delay(100);
        if (!Window.IsVisible || !prompts.SequenceEqual(expected))
            throw new InvalidOperationException($"Expected {string.Join(",", expected)}, got {string.Join(",", prompts)}");
        Console.WriteLine("Blocked: " + string.Join(", ", prompts));
    }

    public async Task CheckCloseAsync()
    {
        await View.ExecuteScriptAsync("window.__planetDesktopIsExporting = () => true");
        await ExpectBlockedAsync("正在导出");
        await View.ExecuteScriptAsync("window.__planetDesktopIsExporting = () => false; window.__planetDesktopIsSavingWorld = () => true");
        await ExpectBlockedAsync("正在保存世界");
        await View.ExecuteScriptAsync("""
            window.__planetDesktopIsSavingWorld = () => false;
            window.__planetDesktopHasUnsavedChanges = () => true;
            window.__planetDesktopSaveDraft = requestId => chrome.webview.postMessage(JSON.stringify({
                type: 'draft-save-result', requestId, saved: false
            }));
            """);
        choice = MessageBoxResult.Yes;
        await ExpectBlockedAsync("保存地图编辑", "草稿保存失败");
        choice = MessageBoxResult.No;
    }

    public void VerifyDiscard()
    {
        if (prompts.Count != 3 || prompts[^1] != "保存地图编辑")
            throw new InvalidOperationException("Missing discard confirmation");
        Console.WriteLine("Closed after discard");
    }

    public void VerifyProcessGuardsBeforeClose()
    {
        if (prompts.Count != 2 || prompts.Any(p => p != "无法确认编辑是否已保存"))
            throw new InvalidOperationException("Missing process health close guards: " + string.Join(",", prompts));
        Console.WriteLine("Closed after explicit confirmation from unavailable page");
    }

    public async Task CheckDownloadAsync(string profile)
    {
        string path = Path.Combine(profile, "同名 输出.json");
        await File.WriteAllTextAsync(path, "fixture");
        destination = path;
        bool blocked = false;
        View.CoreWebView2.DownloadStarting += (_, _) =>
        {
            prompts.Clear();
            Window.Close();
            blocked = prompts.SequenceEqual(["正在保存文件"]) && Window.IsVisible;
        };
        await View.ExecuteScriptAsync("document.getElementById('engine').contentDocument.getElementById('speciesExport').click()");
        var notice = (TextBlock)Window.FindName("DownloadNoticeText");
        for (int i = 0; i < 200 && !notice.Text.StartsWith("已保存"); i++)
            await Task.Delay(100);
        if (!blocked || !notice.IsVisible || !notice.Text.StartsWith("已保存") ||
            !File.ReadAllText(path).Contains("planet-species-libraries-v2"))
            throw new InvalidOperationException($"Download failed, blocked={blocked}, status={notice.Text}");
        Console.WriteLine("Download blocked close and replaced fixture");
    }

    // 以下检查只在隔离 profile 中运行：进程事件用 WebView2 公共事件处理器注入真实事件形状；
    // 不终止任何进程、不关闭真实浏览器。探针确认路径使用窗口内部只读注入点，不刷新或改写页面状态。
    public async Task CheckProcessHealthAsync()
    {
        ProcessHealthState Health() => Window.ProcessHealthStateForChecks;
        var health = Health();
        if (health != ProcessHealthState.Healthy)
            throw new InvalidOperationException("Expected healthy before process event checks, got " + health);
        void Raise(ProcessFailureInfo f)
        {
            // 仅测试注入：ProcessFailedEventArgs 不能在真实事件之外构造；此入口走与 OnProcessFailed 相同的决策/界面应用路径。
            // 不终止任何进程、不关闭真实浏览器；自然故障由长测单独观察。
            Window.InjectProcessFailureForChecks(f);
        }
        string NoticeText() => Window.ProcessNoticeTextForChecks;
        bool NoticeVisible() => Window.ProcessNoticeVisibleForChecks;
        Raise(new ProcessFailureInfo(ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259));
        if (Health() != ProcessHealthState.Unresponsive || !NoticeVisible() || !NoticeText().Contains("暂时无响应"))
            throw new InvalidOperationException("Unresponsive notice not shown: " + Health() + " " + NoticeText());
        // 同轮重复事件不改变提示文本；可让实际只读探针恢复健康。
        string firstNotice = NoticeText();
        Raise(new ProcessFailureInfo(ProcessFailureKind.RendererUnresponsive, ProcessFailureReason.Unresponsive, 259));
        if (NoticeText() != firstNotice || Health() != ProcessHealthState.Unresponsive || !Window.IsVisible)
            throw new InvalidOperationException("Duplicate unresponsive replaced notice");
        // 由窗口真实定时器发起只读探针（ExecuteScriptAsync），确认可以自动恢复并清除提示。
        for (int i = 0; i < 100 && Health() == ProcessHealthState.Unresponsive; i++)
            await Task.Delay(100);
        if (Health() != ProcessHealthState.Healthy || NoticeVisible() || NoticeText().Length != 0)
            throw new InvalidOperationException($"Healthy probe did not clear notice: {Health()} visible={NoticeVisible()} notice={NoticeText()}");
        Console.WriteLine("Process health: unresponsive shown once, real read-only probe recovered and cleared notice");

        // Renderer 退出：页面不可继续，不自动刷新，仍显示恢复说明并让关闭走原生确认。
        prompts.Clear();
        Raise(new ProcessFailureInfo(ProcessFailureKind.RendererExited, ProcessFailureReason.Crashed, 1234));
        if (Health() != ProcessHealthState.PageUnavailable || !NoticeVisible() || !NoticeText().Contains("当前页面") || NoticeText().Contains("暂时无响应"))
            throw new InvalidOperationException("Renderer exit notice wrong: " + Health() + " " + NoticeText());
        string before = await View.ExecuteScriptAsync("location.href + ':' + document.readyState + ':' + Boolean(document.getElementById('engine'))");
        await Task.Delay(500);
        string after = await View.ExecuteScriptAsync("location.href + ':' + document.readyState + ':' + Boolean(document.getElementById('engine'))");
        if (before != after)
            throw new InvalidOperationException("Renderer exit must not auto-reload page: " + before + " -> " + after);
        choice = MessageBoxResult.No;
        Window.Close();
        for (int i = 0; i < 50 && prompts.Count == 0; i++)
            await Task.Delay(100);
        if (!Window.IsVisible || prompts.Count == 0 || prompts[^1] != "无法确认编辑是否已保存")
            throw new InvalidOperationException("Unavailable page close not guarded: " + string.Join(",", prompts));
        // 用户明确选择退出：“是”才放行，不伪造自动成功。
        choice = MessageBoxResult.Yes;
        Console.WriteLine("Process health: renderer exit keeps page without auto-reload; close prompt blocks on No and allows explicit Yes");
    }
}
