using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using MessageBox = System.Windows.MessageBox;
using MessageBoxButton = System.Windows.MessageBoxButton;
using MessageBoxImage = System.Windows.MessageBoxImage;
using MessageBoxResult = System.Windows.MessageBoxResult;
using SaveFileDialog = Microsoft.Win32.SaveFileDialog;

[assembly: System.Runtime.CompilerServices.InternalsVisibleTo("DesktopChecks")]

namespace PlanetSimulation.Desktop;

public partial class MainWindow : Window
{
    private const string AppHost = "planet-simulation.example";
    private const string CloudLicense = "/engine/globe/cloud-texture-license.txt";

    private readonly string siteDirectory = Path.Combine(AppContext.BaseDirectory, "site");
    private readonly string userDataFolder;
    private readonly bool isolatedProfile;
    private readonly DispatcherTimer placementTimer;
    private readonly DispatcherTimer noticeTimer;
    private readonly DispatcherTimer healthProbeTimer;
    private readonly WebViewProcessHealth processHealth = new();
    private const int HealthProbeIntervalMs = 2000;
    private const int HealthProbeTimeoutMs = 2000;
    private readonly HashSet<CoreWebView2DownloadOperation> activeDownloads = [];
    private TaskCompletionSource<bool>? draftSaveCompletion;
    private string? draftSaveRequestId;
    private bool closed;
    private bool webViewReady;
    private bool initialLoaded;
    private bool closeAllowed;
    private bool closeCheckInProgress;
    private bool restoringPlacement;

    private readonly DesktopDialogs dialogs;

    public MainWindow() : this(new DesktopDialogs()) { }

    internal MainWindow(DesktopDialogs dialogs)
    {
        this.dialogs = dialogs;
        InitializeComponent();
        bool isolated;
        userDataFolder = ResolveUserDataFolder(out isolated);
        isolatedProfile = isolated;
        ClientLog.Configure(userDataFolder, isolatedProfile);
        placementTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(350) };
        placementTimer.Tick += (_, _) =>
        {
            placementTimer.Stop();
            SaveWindowPlacement();
        };
        noticeTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(8) };
        noticeTimer.Tick += (_, _) =>
        {
            noticeTimer.Stop();
            DownloadNotice.Visibility = Visibility.Collapsed;
        };
        healthProbeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(750) };
        healthProbeTimer.Tick += (_, _) => ProbeHealthAsync();
        StateChanged += (_, _) => QueueWindowPlacementSave();
        LocationChanged += (_, _) => QueueWindowPlacementSave();
        SizeChanged += (_, _) => QueueWindowPlacementSave();
        RestoreWindowPlacement();
    }

    private async void InitializeAsync(object sender, RoutedEventArgs e)
    {
        Loaded -= InitializeAsync;
        ClientLog.Write("webview.initialize.begin");
        try
        {
            if (!File.Exists(Path.Combine(siteDirectory, "index.html")))
                throw new FileNotFoundException("缺少 site/index.html，请重新构建或完整解压客户端。");

            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: userDataFolder);
            if (closed || processHealth.State == ProcessHealthState.EnvironmentUnavailable)
                return;

            await Browser.EnsureCoreWebView2Async(environment);
            if (closed || processHealth.State == ProcessHealthState.EnvironmentUnavailable)
                return;

            var webView = Browser.CoreWebView2;
            webView.Settings.AreHostObjectsAllowed = false;
            webView.Settings.IsWebMessageEnabled = true;
            webView.SetVirtualHostNameToFolderMapping(AppHost, siteDirectory, CoreWebView2HostResourceAccessKind.Deny);
            await webView.AddScriptToExecuteOnDocumentCreatedAsync(
                "Object.defineProperty(window, '__planetDesktopHost', { value: true, configurable: false });");
            if (closed || processHealth.State == ProcessHealthState.EnvironmentUnavailable)
                return;
            webView.NavigationStarting += OnNavigationStarting;
            webView.FrameNavigationStarting += (_, args) =>
                args.Cancel = args.Uri != "about:blank" && !IsAppUri(args.Uri);
            webView.NewWindowRequested += OnNewWindowRequested;
            webView.DownloadStarting += OnDownloadStarting;
            webView.WebMessageReceived += OnWebMessageReceived;
            webView.ProcessFailed += OnProcessFailed;
            webView.NavigationCompleted += (_, args) =>
            {
                if (args.IsSuccess)
                {
                    initialLoaded = true;
                    webViewReady = true;
                    Status.Visibility = Visibility.Collapsed;
                    Browser.Visibility = Visibility.Visible;
                    ClientLog.Write("webview.navigation.completed");
                }
                else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                {
                    if (closed)
                        return;
                    ClientLog.Write($"webview.navigation.failed.{args.WebErrorStatus}");
                    if (PageProcessInterrupted)
                        return;
                    if (!initialLoaded)
                        ShowStartupError($"页面加载失败（{args.WebErrorStatus}）。本机存档仍保存在独立用户数据目录中。");
                    else
                        MessageBox.Show(this, $"页面加载失败（{args.WebErrorStatus}）。本机存档仍保存在独立用户数据目录中，可重试或重启客户端。", "加载提示", MessageBoxButton.OK, MessageBoxImage.Warning);
                }
            };
            webView.Navigate($"https://{AppHost}/index.html");
        }
        catch (WebView2RuntimeNotFoundException error)
        {
            ClientLog.Write("webview.runtime.missing", error);
            ShowStartupError("未找到 Microsoft Edge WebView2 Runtime。请安装 Evergreen Runtime 后重新启动。");
        }
        catch (Exception error)
        {
            ClientLog.Write("webview.initialize.failed", error);
            ShowStartupError($"客户端启动失败。\n{error.Message}");
        }
    }

    private static bool IsAppUri(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && uri.Host == AppHost &&
        uri.IsDefaultPort && uri.UserInfo.Length == 0;

    private static string ResolveUserDataFolder(out bool isolated)
    {
        isolated = false;
        string defaultFolder = Path.GetFullPath(Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "PlanetSimulation", "WebView2"));
        string[] args = Environment.GetCommandLineArgs();
        for (int i = 1; i < args.Length; i++)
        {
            if (!string.Equals(args[i], "--test-profile", StringComparison.Ordinal))
                continue;

            if (i + 1 >= args.Length || !Path.IsPathRooted(args[i + 1]))
                throw new ArgumentException("--test-profile 需要一个独立的绝对目录路径。");

            string testFolder = Path.GetFullPath(args[i + 1]);
            string normalizedDefault = defaultFolder.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            string normalizedTest = testFolder.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (string.Equals(normalizedTest, normalizedDefault, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("隔离测试目录不能使用客户端的默认用户数据目录。");

            isolated = true;
            return testFolder;
        }

        return defaultFolder;
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (IsAppUri(e.Uri))
            return;

        e.Cancel = true;
        if (e.IsUserInitiated)
            OpenExternalLink(e.Uri);
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (!e.IsUserInitiated)
            return;

        if (IsAppUri(e.Uri))
        {
            if (new Uri(e.Uri).AbsolutePath == CloudLicense)
                ShowCloudLicense();
        }
        else
        {
            OpenExternalLink(e.Uri);
        }
    }

    private void OpenExternalLink(string address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            uri.Host == AppHost || uri.UserInfo.Length != 0)
            return;

        try
        {
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Exception error) when (error is Win32Exception or InvalidOperationException)
        {
            ClientLog.Write("navigation.external.failed", error);
            MessageBox.Show(this, "无法使用系统默认浏览器打开该链接。", "无法打开链接", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private void OnDownloadStarting(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var deferral = e.GetDeferral();
        e.Handled = true;
        try
        {
            var operation = e.DownloadOperation;
            string suggestedName = GetSuggestedFileName(e);
            string extension = Path.GetExtension(suggestedName);
            var dialog = new SaveFileDialog
            {
                Title = "保存文件",
                FileName = suggestedName,
                DefaultExt = extension,
                AddExtension = !string.IsNullOrEmpty(extension),
                Filter = "所有文件 (*.*)|*.*",
                CheckPathExists = true,
                OverwritePrompt = true,
                ValidateNames = true,
                RestoreDirectory = true
            };

            string? target = dialogs.ChooseDownloadPath(this, dialog);
            if (target is null)
            {
                e.Cancel = true;
                ReportDownload("已取消保存");
                ClientLog.Write("download.cancelled");
                return;
            }

            e.ResultFilePath = target;
            TrackDownload(operation, Path.GetFileName(target));
            ClientLog.Write("download.started");
        }
        catch (Exception error)
        {
            e.Cancel = true;
            ClientLog.Write("download.start.failed", error);
            ReportDownload("保存失败。请检查目录权限和磁盘空间后重试。");
        }
        finally
        {
            deferral.Complete();
        }
    }

    private static string GetSuggestedFileName(CoreWebView2DownloadStartingEventArgs args)
    {
        string? candidate = args.ResultFilePath;
        if (string.IsNullOrWhiteSpace(candidate))
        {
            string source = args.DownloadOperation.Uri;
            if (Uri.TryCreate(source, UriKind.Absolute, out var uri))
                candidate = Uri.UnescapeDataString(uri.AbsolutePath);
        }

        string name = Path.GetFileName(candidate ?? string.Empty);
        if (string.IsNullOrWhiteSpace(name))
            return "星球推演导出文件";

        foreach (char invalid in Path.GetInvalidFileNameChars())
            name = name.Replace(invalid, '_');
        return name;
    }

    private void TrackDownload(CoreWebView2DownloadOperation operation, string fileName)
    {
        activeDownloads.Add(operation);
        ReportDownload($"正在保存：{fileName}");

        EventHandler<object>? stateChanged = null;
        stateChanged = (_, _) => Dispatcher.BeginInvoke(() =>
        {
            if (operation.State == CoreWebView2DownloadState.InProgress)
                return;

            operation.StateChanged -= stateChanged;
            activeDownloads.Remove(operation);
            if (operation.State == CoreWebView2DownloadState.Completed)
            {
                ReportDownload($"已保存：{fileName}");
                ClientLog.Write("download.completed");
            }
            else if (operation.InterruptReason == CoreWebView2DownloadInterruptReason.UserCanceled)
            {
                ReportDownload("已取消保存");
                ClientLog.Write("download.cancelled");
            }
            else
            {
                ReportDownload($"保存失败（{operation.InterruptReason}）。请检查目录权限、磁盘空间或文件名后重试。");
                ClientLog.Write($"download.interrupted.{operation.InterruptReason}");
            }
        });

        operation.StateChanged += stateChanged;
        if (operation.State != CoreWebView2DownloadState.InProgress)
            stateChanged(operation, EventArgs.Empty);
    }

    private void ReportDownload(string message)
    {
        DownloadNoticeText.Text = message;
        DownloadNotice.Visibility = Visibility.Visible;
        noticeTimer.Stop();
        if (!message.StartsWith("正在保存", StringComparison.Ordinal))
            noticeTimer.Start();
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsAppUri(e.Source))
            return;

        try
        {
            using var message = JsonDocument.Parse(e.TryGetWebMessageAsString());
            JsonElement root = message.RootElement;
            if (root.GetProperty("type").GetString() != "draft-save-result")
                return;
            if (root.GetProperty("requestId").GetString() != draftSaveRequestId)
                return;

            draftSaveCompletion?.TrySetResult(root.GetProperty("saved").GetBoolean());
        }
        catch (Exception error) when (error is JsonException or InvalidOperationException or KeyNotFoundException)
        {
            ClientLog.Write("webview.message.invalid", error);
        }
    }

    private void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        if (closed)
            return;
        var kind = MapProcessFailureKind(e.ProcessFailedKind);
        var reason = MapProcessFailureReason(e.Reason);
        int exitCode = e.ExitCode;
        long now = Environment.TickCount64;
        ProcessHealthDecision decision = processHealth.OnFailure(new ProcessFailureInfo(kind, reason, exitCode), now);
        if (decision.ShouldLog)
            ClientLog.Write($"webview.process.failed.{kind}.reason.{reason}.exit.{exitCode}.state.{decision.State}.episode.{decision.ConsecutiveUnresponsive}");
        ApplyProcessHealth(decision);
    }

    private bool PageProcessInterrupted => processHealth.State is ProcessHealthState.Unresponsive
        or ProcessHealthState.PageUnavailable or ProcessHealthState.EnvironmentUnavailable;

    // DesktopChecks 内部观察/注入入口（仅测试程序集可见）：不暴露给网页，不改变正式实例的行为。
    internal ProcessHealthState ProcessHealthStateForChecks => processHealth.State;
    internal string ProcessNoticeTextForChecks => ProcessNoticeText.Text;
    internal bool ProcessNoticeVisibleForChecks => ProcessNotice.Visibility == Visibility.Visible;

    internal void InjectProcessFailureForChecks(ProcessFailureInfo failure)
    {
        if (closed)
            return;
        ProcessHealthDecision decision = processHealth.OnFailure(failure, Environment.TickCount64);
        if (decision.ShouldLog)
            ClientLog.Write($"webview.process.injected.{failure.Kind}.reason.{failure.Reason}.exit.{failure.ExitCode}.state.{decision.State}.episode.{decision.ConsecutiveUnresponsive}");
        ApplyProcessHealth(decision);
    }

    private static ProcessFailureKind MapProcessFailureKind(CoreWebView2ProcessFailedKind kind) => kind switch
    {
        CoreWebView2ProcessFailedKind.BrowserProcessExited => ProcessFailureKind.BrowserExited,
        CoreWebView2ProcessFailedKind.RenderProcessExited => ProcessFailureKind.RendererExited,
        CoreWebView2ProcessFailedKind.RenderProcessUnresponsive => ProcessFailureKind.RendererUnresponsive,
        CoreWebView2ProcessFailedKind.FrameRenderProcessExited => ProcessFailureKind.FrameRenderProcessExited,
        CoreWebView2ProcessFailedKind.UtilityProcessExited => ProcessFailureKind.UtilityProcessExited,
        CoreWebView2ProcessFailedKind.SandboxHelperProcessExited => ProcessFailureKind.SandboxHelperProcessExited,
        CoreWebView2ProcessFailedKind.GpuProcessExited => ProcessFailureKind.GpuProcessExited,
        CoreWebView2ProcessFailedKind.PpapiPluginProcessExited => ProcessFailureKind.PpapiPluginProcessExited,
        CoreWebView2ProcessFailedKind.PpapiBrokerProcessExited => ProcessFailureKind.PpapiBrokerProcessExited,
        _ => ProcessFailureKind.UnknownProcessExited
    };

    private static ProcessFailureReason MapProcessFailureReason(CoreWebView2ProcessFailedReason reason) => reason switch
    {
        CoreWebView2ProcessFailedReason.Unexpected => ProcessFailureReason.Unexpected,
        CoreWebView2ProcessFailedReason.Unresponsive => ProcessFailureReason.Unresponsive,
        CoreWebView2ProcessFailedReason.Terminated => ProcessFailureReason.Terminated,
        CoreWebView2ProcessFailedReason.Crashed => ProcessFailureReason.Crashed,
        CoreWebView2ProcessFailedReason.LaunchFailed => ProcessFailureReason.LaunchFailed,
        CoreWebView2ProcessFailedReason.OutOfMemory => ProcessFailureReason.OutOfMemory,
        CoreWebView2ProcessFailedReason.ProfileDeleted => ProcessFailureReason.ProfileDeleted,
        CoreWebView2ProcessFailedReason.NormalExit => ProcessFailureReason.NormalExit,
        CoreWebView2ProcessFailedReason.AbnormalExit => ProcessFailureReason.AbnormalExit,
        CoreWebView2ProcessFailedReason.IntegrityFailure => ProcessFailureReason.IntegrityFailure,
        _ => ProcessFailureReason.Unexpected
    };

    private void ApplyProcessHealth(ProcessHealthDecision decision)
    {
        if (closed)
            return;
        switch (decision.Action)
        {
            case ProcessHealthAction.DiagnoseOnly:
            case ProcessHealthAction.None:
                return;
            case ProcessHealthAction.ShowUnresponsive:
                ShowProcessNotice("网页暂时无响应，可能正在执行耗时计算。客户端不会关闭窗口或自动刷新页面，正在等待页面恢复；若长时间没有恢复，您可以关闭客户端后重新打开，已写入的草稿和存档不会因此被清除。");
                healthProbeTimer.Start();
                break;
            case ProcessHealthAction.ShowPageUnavailable:
                healthProbeTimer.Stop();
                ShowProcessNotice("当前页面的渲染进程已退出，本页无法继续使用，最近的编辑可能尚未写入。客户端不会自动刷新页面；请关闭并重新启动客户端，已写入的存档和草稿仍保存在用户数据目录中。");
                break;
            case ProcessHealthAction.ShowEnvironmentUnavailable:
                healthProbeTimer.Stop();
                ShowProcessNotice("网页运行环境已退出，当前窗口无法继续显示页面，最近的编辑可能尚未写入。请关闭并重新启动客户端；已写入的存档和草稿仍保存在用户数据目录中。");
                break;
            case ProcessHealthAction.ClearNotice:
                ProcessNotice.Visibility = Visibility.Collapsed;
                ProcessNoticeText.Text = string.Empty;
                ClientLog.Write($"webview.process.recovered.notice={decision.StateChanged}");
                break;
        }
    }

    private void ShowProcessNotice(string message)
    {
        ProcessNoticeText.Text = message;
        ProcessNotice.Visibility = Visibility.Visible;
    }

    private async void ProbeHealthAsync()
    {
        if (closed || Browser.CoreWebView2 is null)
            return;
        long now = Environment.TickCount64;
        long token = processHealth.TryBeginProbe(now, HealthProbeIntervalMs);
        if (token < 0)
            return;
        Task<string> pending;
        try
        {
            // 只读探针：不执行页面业务、不改状态、不保存/刷新；同一时刻仅一个且完成间隔受限。
            pending = Browser.CoreWebView2.ExecuteScriptAsync("1");
        }
        catch (Exception error) when (error is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException)
        {
            FinishProbe(token, false);
            return;
        }
        try
        {
            string result = await pending.WaitAsync(TimeSpan.FromMilliseconds(HealthProbeTimeoutMs));
            FinishProbe(token, result == "1");
        }
        catch (TimeoutException)
        {
            // 超时不等于底层脚本已结束：保留这唯一一只在途探针，不继续堆积；它真正完成后再判恢复或允许下一次。
            _ = pending.ContinueWith(task =>
            {
                bool responsive = task.Status == TaskStatus.RanToCompletion && task.Result == "1";
                try
                {
                    _ = Dispatcher.BeginInvoke(() => FinishProbe(token, responsive));
                }
                catch (Exception error) when (error is TaskCanceledException or InvalidOperationException)
                {
                    // 窗口关闭后不再回写任何界面或状态。
                }
            }, TaskScheduler.Default);
        }
        catch (Exception error) when (error is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException or TaskCanceledException)
        {
            FinishProbe(token, false);
        }
    }

    private void FinishProbe(long token, bool responsive)
    {
        if (closed)
            return;
        ProcessHealthDecision decision = processHealth.CompleteProbe(token, responsive, Environment.TickCount64);
        if (decision.State == ProcessHealthState.Healthy)
            healthProbeTimer.Stop();
        ApplyProcessHealth(decision);
    }

    private MessageBoxResult ShowClosePrompt(string text, string caption, MessageBoxButton buttons, MessageBoxImage image) =>
        dialogs.ShowClosePrompt(this, text, caption, buttons, image);

    private bool DownloadBlocksClose()
    {
        if (activeDownloads.Count == 0)
            return false;
        ShowClosePrompt("文件正在保存。请等保存完成后再关闭客户端。", "正在保存文件", MessageBoxButton.OK, MessageBoxImage.Information);
        return true;
    }

    private void OnWindowClosing(object? sender, CancelEventArgs e)
    {
        if (closeAllowed)
            return;

        ClientLog.Write($"window.closing.requested.ready={webViewReady}.health={processHealth.State}.downloads={activeDownloads.Count}.checking={closeCheckInProgress}");
        if (closeCheckInProgress || DownloadBlocksClose())
        {
            e.Cancel = true;
            return;
        }

        if (PageProcessInterrupted)
        {
            string detail = processHealth.State == ProcessHealthState.Unresponsive
                ? "网页渲染组件暂时无响应"
                : "网页渲染组件已退出，当前页面无法继续使用";
            MessageBoxResult choice = ShowClosePrompt(
                detail + "，客户端无法检查或保存当前编辑。选择“是”退出（最近尚未写入草稿的修改可能丢失），选择“否”保持窗口打开；若页面稍后恢复，客户端会自动解除此提示并恢复正常关闭保护。",
                "无法确认编辑是否已保存", MessageBoxButton.YesNo, MessageBoxImage.Warning);
            e.Cancel = choice != MessageBoxResult.Yes;
            return;
        }

        if (!webViewReady || Browser.CoreWebView2 is null)
            return;

        e.Cancel = true;
        _ = ConfirmCloseAsync();
    }

    private async Task ConfirmCloseAsync()
    {
        closeCheckInProgress = true;
        try
        {
            string result = await Browser.CoreWebView2.ExecuteScriptAsync(
                "({ dirty: Boolean(window.__planetDesktopHasUnsavedChanges?.()), exporting: Boolean(window.__planetDesktopIsExporting?.()), savingWorld: Boolean(window.__planetDesktopIsSavingWorld?.()) })")
                .WaitAsync(TimeSpan.FromSeconds(5));
            using var state = JsonDocument.Parse(result);
            JsonElement root = state.RootElement;
            // 查询期间进程故障可能已到达：故障处理器已展示对应原生提示，这里不再沿用过期结果放行关闭。
            if (closed || PageProcessInterrupted)
                return;
            if (root.GetProperty("savingWorld").GetBoolean())
            {
                ShowClosePrompt("世界文件仍在保存，请等待完成后再关闭客户端。", "正在保存世界", MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }
            if (root.GetProperty("exporting").GetBoolean())
            {
                ShowClosePrompt("地图导出仍在进行。请等待导出完成或使用页面中的“停止”按钮后再关闭。", "正在导出", MessageBoxButton.OK, MessageBoxImage.Information);
                return;
            }

            if (root.GetProperty("dirty").GetBoolean())
            {
                MessageBoxResult choice = ShowClosePrompt(
                    "地图编辑中有尚未写入草稿的修改。选择“是”先保存草稿，选择“否”丢弃尚未保存的修改并退出，选择“取消”返回继续编辑。",
                    "保存地图编辑", MessageBoxButton.YesNoCancel, MessageBoxImage.Warning);
                if (choice == MessageBoxResult.Cancel)
                    return;
                if (choice == MessageBoxResult.Yes && !await RequestDraftSaveAsync())
                {
                    ShowClosePrompt("草稿未能保存，客户端仍保持打开。请检查磁盘空间和用户数据目录权限后重试。", "草稿保存失败", MessageBoxButton.OK, MessageBoxImage.Error);
                    return;
                }
            }

            if (DownloadBlocksClose() || closed || PageProcessInterrupted)
                return;

            ClientLog.Write("window.close.allowed");
            closeAllowed = true;
            _ = Dispatcher.BeginInvoke(Close);
        }
        catch (Exception error)
        {
            if (closed || PageProcessInterrupted)
            {
                ClientLog.Write("window.close.check.interrupted", error);
                return;
            }
            ClientLog.Write("window.close.check.failed", error);
            ShowClosePrompt("无法确认编辑草稿是否已保存。客户端保持打开，请检查页面状态后再试。", "无法安全关闭", MessageBoxButton.OK, MessageBoxImage.Error);
        }
        finally
        {
            closeCheckInProgress = false;
        }
    }

    private async Task<bool> RequestDraftSaveAsync()
    {
        string requestId = Guid.NewGuid().ToString("N");
        var completion = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        draftSaveRequestId = requestId;
        draftSaveCompletion = completion;
        try
        {
            await Browser.CoreWebView2.ExecuteScriptAsync(
                $"window.__planetDesktopSaveDraft?.({JsonSerializer.Serialize(requestId)});")
                .WaitAsync(TimeSpan.FromSeconds(5));
            return await completion.Task.WaitAsync(TimeSpan.FromSeconds(30));
        }
        catch (TimeoutException error)
        {
            ClientLog.Write("draft.save.timeout", error);
            return false;
        }
        finally
        {
            if (draftSaveRequestId == requestId)
            {
                draftSaveRequestId = null;
                draftSaveCompletion = null;
            }
        }
    }

    private void RestoreWindowPlacement()
    {
        restoringPlacement = true;
        try
        {
            WindowPlacementStore.Restore(this, userDataFolder, isolatedProfile);
        }
        catch (Exception error)
        {
            ClientLog.Write("window.placement.restore.failed", error);
        }
        finally
        {
            restoringPlacement = false;
        }
    }

    private void QueueWindowPlacementSave()
    {
        if (restoringPlacement || closed)
            return;
        placementTimer.Stop();
        placementTimer.Start();
    }

    private void SaveWindowPlacement()
    {
        try
        {
            WindowPlacementStore.Save(this, userDataFolder, isolatedProfile);
        }
        catch (Exception error)
        {
            ClientLog.Write("window.placement.save.failed", error);
        }
    }

    private void ShowCloudLicense()
    {
        try
        {
            string license = File.ReadAllText(Path.Combine(siteDirectory, "engine", "globe", "cloud-texture-license.txt"));
            var viewer = new Window
            {
                Owner = this,
                Title = "云层贴图许可",
                WindowStartupLocation = WindowStartupLocation.CenterOwner,
                Width = 640,
                Height = 360,
                Content = new System.Windows.Controls.TextBox
                {
                    Text = license,
                    IsReadOnly = true,
                    TextWrapping = TextWrapping.Wrap,
                    VerticalScrollBarVisibility = System.Windows.Controls.ScrollBarVisibility.Auto,
                    Margin = new Thickness(16)
                }
            };
            viewer.ShowDialog();
        }
        catch (IOException error)
        {
            ClientLog.Write("license.open.failed", error);
            MessageBox.Show(this, "无法读取本地许可文件。请确认客户端文件已完整解压。", "无法打开许可文件", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private void ShowStartupError(string message)
    {
        if (closed)
            return;

        Browser.Visibility = Visibility.Collapsed;
        Status.Text = message;
        Status.Visibility = Visibility.Visible;
    }

    protected override void OnClosed(EventArgs e)
    {
        ClientLog.Write($"window.closed.allowed={closeAllowed}");
        closed = true;
        processHealth.MarkClosed();
        placementTimer.Stop();
        noticeTimer.Stop();
        healthProbeTimer.Stop();
        SaveWindowPlacement();
        try
        {
            Browser.Dispose();
        }
        catch (Exception error)
        {
            ClientLog.Write("webview.dispose.failed", error);
        }
        base.OnClosed(e);
    }
}
