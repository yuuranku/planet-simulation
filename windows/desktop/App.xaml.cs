using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Windows;
using System.Windows.Interop;
using Application = System.Windows.Application;

namespace PlanetSimulation.Desktop;

public partial class App : Application
{
    private Mutex? instanceMutex;
    private CancellationTokenSource? pipeCancellation;
    private bool ownsInstanceMutex;
    private bool delegatedToExistingInstance;

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        string userToken = WindowsIdentity.GetCurrent().User?.Value ?? Environment.UserName;
        string mutexName = $@"Local\PlanetSimulation.Desktop.{userToken}";
        string pipeName = $"PlanetSimulation.Desktop.{userToken}";

        try
        {
            instanceMutex = new Mutex(initiallyOwned: true, mutexName, out bool createdNew);
            if (!createdNew)
            {
                delegatedToExistingInstance = true;
                SignalExistingInstance(pipeName);
                Shutdown();
                return;
            }
            ownsInstanceMutex = true;

            pipeCancellation = new CancellationTokenSource();
            _ = Task.Run(() => ListenForActivationAsync(pipeName, pipeCancellation.Token));

            MainWindow = new MainWindow();
            MainWindow.Show();
            ClientLog.Write("app.started");
        }
        catch (Exception error)
        {
            ClientLog.Write("app.startup.failed", error);
            MessageBox.Show($"客户端启动失败。\n{error.Message}", "星球推演", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown(-1);
        }
    }

    private static void SignalExistingInstance(string pipeName)
    {
        for (int attempt = 0; attempt < 8; attempt++)
        {
            try
            {
                using var client = new NamedPipeClientStream(".", pipeName, PipeDirection.Out);
                client.Connect(300);
                using var writer = new StreamWriter(client) { AutoFlush = true };
                writer.WriteLine("ACTIVATE");
                return;
            }
            catch (TimeoutException)
            {
                Thread.Sleep(100);
            }
            catch (IOException)
            {
                Thread.Sleep(100);
            }
        }

        ClientLog.Write("app.instance.signal.failed");
    }

    private static async Task ListenForActivationAsync(string pipeName, CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            try
            {
                await using var server = new NamedPipeServerStream(
                    pipeName,
                    PipeDirection.In,
                    maxNumberOfServerInstances: 1,
                    PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await server.WaitForConnectionAsync(cancellationToken);
                using var reader = new StreamReader(server);
                string? command = await reader.ReadLineAsync(cancellationToken);
                if (command == "ACTIVATE")
            _ = Current.Dispatcher.BeginInvoke(ActivateMainWindow);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception error)
            {
                ClientLog.Write("app.instance.pipe.failed", error);
                try
                {
                    await Task.Delay(500, cancellationToken);
                }
                catch (OperationCanceledException)
                {
                    return;
                }
            }
        }
    }

    private static void ActivateMainWindow()
    {
        if (Current.MainWindow is not MainWindow window)
            return;

        if (!window.IsVisible)
            window.Show();
        if (window.WindowState == WindowState.Minimized)
            window.WindowState = WindowState.Normal;

        window.Activate();
        IntPtr handle = new WindowInteropHelper(window).Handle;
        if (!SetForegroundWindow(handle))
            FlashWindow(handle, invert: true);
    }

    protected override void OnExit(ExitEventArgs e)
    {
        pipeCancellation?.Cancel();
        pipeCancellation?.Dispose();
        if (instanceMutex is not null)
        {
            try
            {
                if (ownsInstanceMutex)
                    instanceMutex.ReleaseMutex();
            }
            catch (ApplicationException error)
            {
                ClientLog.Write("app.instance.mutex.release.failed", error);
            }
            finally
            {
                instanceMutex.Dispose();
            }
        }

        // A second launch that handed activation to the running instance owns no window or data folder and must not
        // write to the default (or any) client log; only the owning primary instance records app.stopped.
        if (!delegatedToExistingInstance)
            ClientLog.Write("app.stopped");
        base.OnExit(e);
    }

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool FlashWindow(IntPtr window, bool invert);
}
