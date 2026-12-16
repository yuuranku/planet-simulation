using System.Diagnostics;
using System.IO;
using System.Text;

namespace PlanetSimulation.Desktop;

internal static class ClientLog
{
    private static readonly object Sync = new();
    private static readonly string DefaultLogPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "PlanetSimulation", "logs", "client.log");
    private static string logPath = DefaultLogPath;

    public static void Configure(string userDataFolder, bool isolated)
    {
        string root = isolated
            ? userDataFolder
            : Path.GetDirectoryName(userDataFolder) ?? Path.GetDirectoryName(DefaultLogPath)!;
        lock (Sync)
            logPath = Path.Combine(root, "logs", "client.log");
    }

    public static void Write(string eventName, Exception? error = null)
    {
        try
        {
            lock (Sync)
            {
                string currentLogPath = logPath;
                string? directory = Path.GetDirectoryName(currentLogPath);
                if (directory is not null)
                    Directory.CreateDirectory(directory);

                var info = new FileInfo(currentLogPath);
                if (info.Exists && info.Length > 1_000_000)
                {
                    string previous = currentLogPath + ".1";
                    if (File.Exists(previous))
                        File.Delete(previous);
                    File.Move(currentLogPath, previous);
                }

                string failure = error is null
                    ? string.Empty
                    : $" type={error.GetType().Name} hresult=0x{error.HResult:X8}";
                File.AppendAllText(currentLogPath,
                    $"{DateTimeOffset.Now:O} {eventName}{failure}{Environment.NewLine}",
                    new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
            }
        }
        catch (Exception logError)
        {
            Debug.WriteLine($"Desktop diagnostic logging failed: {logError.GetType().Name}");
        }
    }
}
