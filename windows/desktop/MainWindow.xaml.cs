using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;

namespace PlanetSimulation.Desktop;

public partial class MainWindow : Window
{
    private const string AppHost = "planet-simulation.example";
    private const string CloudLicense = "/engine/globe/cloud-texture-license.txt";

    private readonly string siteDirectory = Path.Combine(AppContext.BaseDirectory, "site");
    private bool closed;
    private bool initialLoaded;

    public MainWindow()
    {
        InitializeComponent();
    }

    private async void InitializeAsync(object sender, RoutedEventArgs e)
    {
        Loaded -= InitializeAsync;
        try
        {
            if (!File.Exists(Path.Combine(siteDirectory, "index.html")))
                throw new FileNotFoundException("缺少 site/index.html，请重新构建或完整解压客户端。");

            string profile = ResolveUserDataFolder();
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: profile);
            if (closed)
                return;

            await Browser.EnsureCoreWebView2Async(environment);
            if (closed)
                return;

            var webView = Browser.CoreWebView2;
            webView.Settings.AreHostObjectsAllowed = false;
            webView.Settings.IsWebMessageEnabled = false;
            webView.SetVirtualHostNameToFolderMapping(AppHost, siteDirectory, CoreWebView2HostResourceAccessKind.Deny);
            webView.NavigationStarting += OnNavigationStarting;
            webView.FrameNavigationStarting += (_, args) =>
                args.Cancel = args.Uri != "about:blank" && !IsAppUri(args.Uri);
            webView.NewWindowRequested += OnNewWindowRequested;
            webView.NavigationCompleted += (_, args) =>
            {
                if (args.IsSuccess)
                {
                    initialLoaded = true;
                    Status.Visibility = Visibility.Collapsed;
                    Browser.Visibility = Visibility.Visible;
                }
                else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                {
                    if (!initialLoaded)
                        ShowStartupError($"页面加载失败（{args.WebErrorStatus}）。");
                    else
                        MessageBox.Show(this, $"页面加载失败（{args.WebErrorStatus}），请重试。", "加载提示", MessageBoxButton.OK, MessageBoxImage.Warning);
                }
            };
            webView.Navigate($"https://{AppHost}/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            ShowStartupError("未找到 Microsoft Edge WebView2 Runtime。请安装 Evergreen Runtime 后重新启动。");
        }
        catch (Exception error)
        {
            ShowStartupError($"客户端启动失败。\n{error.Message}");
        }
    }

    private static bool IsAppUri(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri) &&
        uri.Scheme == Uri.UriSchemeHttps && uri.Host == AppHost &&
        uri.IsDefaultPort && uri.UserInfo.Length == 0;

    private static string ResolveUserDataFolder()
    {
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
            if (string.Equals(testFolder.TrimEnd(Path.DirectorySeparatorChar),
                defaultFolder.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("隔离测试目录不能使用客户端的默认用户数据目录。");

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
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show(this, error.Message, "无法打开链接", MessageBoxButton.OK, MessageBoxImage.Warning);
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
                Content = new TextBox
                {
                    Text = license,
                    IsReadOnly = true,
                    TextWrapping = TextWrapping.Wrap,
                    VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                    Margin = new Thickness(16)
                }
            };
            viewer.ShowDialog();
        }
        catch (IOException error)
        {
            MessageBox.Show(this, error.Message, "无法打开许可文件", MessageBoxButton.OK, MessageBoxImage.Warning);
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
        closed = true;
        Browser.Dispose();
        base.OnClosed(e);
    }
}
