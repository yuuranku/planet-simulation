using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Wpf;
using PlanetSimulation.Desktop;

internal static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        if (args is ["--policy-only"])
        {
            ProcessHealthChecks.Run();
            return 0;
        }

        if (args.Length == 0)
        {
            ProcessHealthChecks.Run();
            // Run in two processes so the persistence test cannot use a cached in-memory WebView.
            string folder = Directory.CreateTempSubdirectory("PlanetSimulation-Checks-").FullName;
            Console.WriteLine($"Test profile: {folder}");
            foreach (string phase in new[] { "write", "read" })
            {
                var start = new ProcessStartInfo(Environment.ProcessPath!)
                {
                    UseShellExecute = false,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    ArgumentList = { "--test-profile", folder, phase }
                };
                using var child = Process.Start(start)!;
                if (!child.WaitForExit(360000))
                {
                    child.Kill(entireProcessTree: true);
                    throw new TimeoutException(phase);
                }
                if (child.ExitCode != 0)
                    return child.ExitCode;
            }
            return 0;
        }

        if (args is not ["--test-profile", var profile, "write" or "read"] ||
            !Path.IsPathFullyQualified(profile) ||
            !Path.GetFileName(profile).StartsWith("PlanetSimulation-Checks-", StringComparison.Ordinal) ||
            !string.Equals(Directory.GetParent(profile)?.FullName, Path.TrimEndingDirectorySeparator(Path.GetTempPath()), StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Run DesktopChecks without arguments.");

        var app = new Application { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        var dialogs = new CheckDialogs();
        var window = new MainWindow(dialogs);
        dialogs.Window = window;
        var browser = (WebView2)window.FindName("Browser");
        int result = 1;
        window.Closed += (_, _) =>
        {
            if (result == 0 && args[2] == "write")
                dialogs.VerifyDiscard();
            if (result == 0 && args[2] == "read")
                dialogs.VerifyProcessGuardsBeforeClose();
            app.Shutdown(result);
        };
        window.Loaded += async (_, _) =>
        {
            try
            {
                using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(330));
                while (!browser.IsVisible || await browser.ExecuteScriptAsync(
                    "!!document.getElementById('engine')?.contentWindow?.MapImport") != "true")
                    await Task.Delay(200, deadline.Token);

                Console.WriteLine($"{args[2]} WebView2 {browser.CoreWebView2.Environment.BrowserVersionString}");
                var script = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "checks.js"));
                await browser.ExecuteScriptAsync($"window.phase = {JsonSerializer.Serialize(args[2])};\n" + script);
                while (true)
                {
                    await Task.Delay(250, deadline.Token);
                    string report = await browser.ExecuteScriptAsync("window.checkReport");
                    if (report == "null")
                        continue;
                    Console.WriteLine(JsonSerializer.Deserialize<string>(report));
                    if (!report.StartsWith("\"PASS ", StringComparison.Ordinal))
                        throw new InvalidOperationException("Desktop checks failed");
                    break;
                }

                if (args[2] == "write")
                {
                    await dialogs.CheckDownloadAsync(profile);
                    await dialogs.CheckCloseAsync();
                }
                if (args[2] == "read")
                {
                    await dialogs.CheckProcessHealthAsync();
                }
                result = 0;
                window.Close();
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error);
                app.Shutdown(1);
            }
        };
        return app.Run(window);
    }
}
