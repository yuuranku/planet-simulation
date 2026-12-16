using System.Windows;
using Microsoft.Win32;

namespace PlanetSimulation.Desktop;

internal class DesktopDialogs
{
    internal virtual string? ChooseDownloadPath(Window owner, SaveFileDialog dialog) =>
        dialog.ShowDialog(owner) == true ? dialog.FileName : null;

    internal virtual MessageBoxResult ShowClosePrompt(Window owner, string text, string caption,
        MessageBoxButton buttons, MessageBoxImage image) =>
        MessageBox.Show(owner, text, caption, buttons, image);
}
