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
}
