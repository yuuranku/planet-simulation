using System.IO;
using System.Text.Json;
using System.Windows;

namespace PlanetSimulation.Desktop;

internal static class WindowPlacementStore
{
    public static void Restore(Window window, string userDataFolder, bool isolated)
    {
        string settingsPath = GetSettingsPath(userDataFolder, isolated);
        if (!File.Exists(settingsPath))
            return;

        WindowPlacement? placement = JsonSerializer.Deserialize<WindowPlacement>(File.ReadAllText(settingsPath));
        if (placement is null || !IsFinite(placement.Left, placement.Top, placement.Width, placement.Height))
            return;

        window.WindowStartupLocation = WindowStartupLocation.Manual;
        Rect virtualScreen = new(
            SystemParameters.VirtualScreenLeft,
            SystemParameters.VirtualScreenTop,
            Math.Max(window.MinWidth, SystemParameters.VirtualScreenWidth),
            Math.Max(window.MinHeight, SystemParameters.VirtualScreenHeight));
        Rect workArea = new(
            SystemParameters.WorkArea.Left,
            SystemParameters.WorkArea.Top,
            Math.Max(window.MinWidth, SystemParameters.WorkArea.Width),
            Math.Max(window.MinHeight, SystemParameters.WorkArea.Height));

        double width = Math.Clamp(placement.Width, window.MinWidth, Math.Max(window.MinWidth, virtualScreen.Width));
        double height = Math.Clamp(placement.Height, window.MinHeight, Math.Max(window.MinHeight, virtualScreen.Height));
        double left = placement.Left;
        double top = placement.Top;

        if (!new Rect(left, top, width, height).IntersectsWith(virtualScreen))
        {
            left = workArea.Left + (workArea.Width - width) / 2;
            top = workArea.Top + (workArea.Height - height) / 2;
        }
        else
        {
            const double visibleTitleWidth = 120;
            const double visibleTitleHeight = 40;
            left = Math.Clamp(left, virtualScreen.Left - width + visibleTitleWidth, virtualScreen.Right - visibleTitleWidth);
            top = Math.Clamp(top, virtualScreen.Top, virtualScreen.Bottom - visibleTitleHeight);
        }

        window.Left = left;
        window.Top = top;
        window.Width = width;
        window.Height = height;
        if (placement.Maximized)
            window.WindowState = WindowState.Maximized;
    }

    public static void Save(Window window, string userDataFolder, bool isolated)
    {
        Rect bounds = window.WindowState == WindowState.Maximized
            ? window.RestoreBounds
            : new Rect(window.Left, window.Top, window.ActualWidth, window.ActualHeight);
        if (!IsFinite(bounds.Left, bounds.Top, bounds.Width, bounds.Height) || bounds.Width <= 0 || bounds.Height <= 0)
            return;

        string settingsPath = GetSettingsPath(userDataFolder, isolated);
        string? directory = Path.GetDirectoryName(settingsPath);
        if (directory is null)
            return;

        Directory.CreateDirectory(directory);
        string temporaryPath = settingsPath + ".tmp";
        string json = JsonSerializer.Serialize(new WindowPlacement(
            bounds.Left, bounds.Top, bounds.Width, bounds.Height, window.WindowState == WindowState.Maximized));
        File.WriteAllText(temporaryPath, json);
        File.Move(temporaryPath, settingsPath, overwrite: true);
    }

    private static string GetSettingsPath(string userDataFolder, bool isolated)
    {
        string root = isolated
            ? userDataFolder
            : Path.GetDirectoryName(userDataFolder) ?? userDataFolder;
        return Path.Combine(root, isolated ? "desktop-window.json" : "window.json");
    }

    private static bool IsFinite(params double[] values) => values.All(double.IsFinite);

    internal sealed record WindowPlacement(double Left, double Top, double Width, double Height, bool Maximized);
}
