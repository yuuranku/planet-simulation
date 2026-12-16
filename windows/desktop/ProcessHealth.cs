namespace PlanetSimulation.Desktop;

// 轻量、无 WPF/WebView2 依赖的进程健康策略。MainWindow 只把 WebView2 事件映射为这里的枚举并执行决策。
// 权威语义：GPU/Utility/Sandbox 等子进程退出会自动重建，不是页面级故障；主框架 Renderer 无响应会重复报告，
// 直到恢复；主框架 Renderer 退出后当前文档已不可继续；Browser 进程退出后必须由用户重启客户端（不自动重建丢数据）。
internal enum ProcessHealthState
{
    Healthy,
    Unresponsive,
    PageUnavailable,
    EnvironmentUnavailable,
    Closed
}

internal enum ProcessFailureKind
{
    BrowserExited,
    RendererExited,
    RendererUnresponsive,
    FrameRenderProcessExited,
    UtilityProcessExited,
    SandboxHelperProcessExited,
    GpuProcessExited,
    PpapiPluginProcessExited,
    PpapiBrokerProcessExited,
    UnknownProcessExited
}

internal enum ProcessFailureReason
{
    Unexpected,
    Unresponsive,
    Terminated,
    Crashed,
    LaunchFailed,
    OutOfMemory,
    ProfileDeleted,
    NormalExit,
    AbnormalExit,
    IntegrityFailure
}

internal readonly record struct ProcessFailureInfo(ProcessFailureKind Kind, ProcessFailureReason Reason, int ExitCode);

internal enum ProcessHealthAction
{
    None,
    DiagnoseOnly,
    ShowUnresponsive,
    ShowPageUnavailable,
    ShowEnvironmentUnavailable,
    ClearNotice
}

internal readonly record struct ProcessHealthDecision(
    ProcessHealthState State,
    ProcessHealthAction Action,
    bool StateChanged,
    int ConsecutiveUnresponsive,
    bool ShouldLog);

internal sealed class WebViewProcessHealth
{
    public ProcessHealthState State { get; private set; } = ProcessHealthState.Healthy;
    public int UnresponsiveEpisodes { get; private set; }
    public int ConsecutiveUnresponsive { get; private set; }
    public int DiagnosticEvents { get; private set; }
    public bool ProbeInFlight => probeInFlight;

    private bool probeInFlight;
    private long nextProbeToken;
    private long activeProbeToken;
    private long lastProbeFinishedAt = -1;

    private static ProcessHealthDecision Decision(ProcessHealthState state, ProcessHealthAction action, bool changed,
        int consecutive, bool shouldLog) => new(state, action, changed, consecutive, shouldLog);

    private void InvalidateProbe()
    {
        probeInFlight = false;
        activeProbeToken = 0;
        lastProbeFinishedAt = -1;
    }

    public ProcessHealthDecision OnFailure(ProcessFailureInfo failure, long nowMilliseconds)
    {
        _ = nowMilliseconds;
        if (State is ProcessHealthState.Closed or ProcessHealthState.EnvironmentUnavailable)
            return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, false);

        switch (failure.Kind)
        {
            // 子进程退出由 WebView2 自行恢复；只记录非敏感诊断信息，不改页面级状态，也不弹提示。
            case ProcessFailureKind.GpuProcessExited:
            case ProcessFailureKind.UtilityProcessExited:
            case ProcessFailureKind.SandboxHelperProcessExited:
            case ProcessFailureKind.PpapiPluginProcessExited:
            case ProcessFailureKind.PpapiBrokerProcessExited:
            case ProcessFailureKind.UnknownProcessExited:
            case ProcessFailureKind.FrameRenderProcessExited:
                DiagnosticEvents++;
                return Decision(State, ProcessHealthAction.DiagnoseOnly, false, ConsecutiveUnresponsive, true);

            case ProcessFailureKind.RendererUnresponsive:
                if (State == ProcessHealthState.PageUnavailable)
                    return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, false);
                if (State == ProcessHealthState.Unresponsive)
                {
                    ConsecutiveUnresponsive++;
                    // 同一轮持续无响应只按 1,2,4,8... 采样写诊断，界面提示绝不重复弹出。
                    bool sampleLog = (ConsecutiveUnresponsive & (ConsecutiveUnresponsive - 1)) == 0;
                    return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, sampleLog);
                }
                UnresponsiveEpisodes++;
                ConsecutiveUnresponsive = 1;
                State = ProcessHealthState.Unresponsive;
                InvalidateProbe();
                return Decision(State, ProcessHealthAction.ShowUnresponsive, true, ConsecutiveUnresponsive, true);

            case ProcessFailureKind.RendererExited:
                if (State == ProcessHealthState.PageUnavailable)
                    return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, false);
                State = ProcessHealthState.PageUnavailable;
                InvalidateProbe();
                return Decision(State, ProcessHealthAction.ShowPageUnavailable, true, ConsecutiveUnresponsive, true);

            case ProcessFailureKind.BrowserExited:
                State = ProcessHealthState.EnvironmentUnavailable;
                InvalidateProbe();
                return Decision(State, ProcessHealthAction.ShowEnvironmentUnavailable, true, ConsecutiveUnresponsive, true);

            default:
                DiagnosticEvents++;
                return Decision(State, ProcessHealthAction.DiagnoseOnly, false, ConsecutiveUnresponsive, true);
        }
    }

    // 只有主框架 Renderer 暂时无响应时才允许低频探测；同一时刻至多一个探测，两次探测完成之间至少间隔 interval。
    public long TryBeginProbe(long nowMilliseconds, long intervalMilliseconds)
    {
        if (State != ProcessHealthState.Unresponsive || probeInFlight)
            return -1;
        if (lastProbeFinishedAt >= 0 && nowMilliseconds - lastProbeFinishedAt < intervalMilliseconds)
            return -1;
        probeInFlight = true;
        activeProbeToken = ++nextProbeToken;
        return activeProbeToken;
    }

    // 返回已结束探测的决策。恢复只由真实探针成功确认；迟到的旧探针、退出/关闭后的探针、非成功结果都不能把状态改为正常。
    public ProcessHealthDecision CompleteProbe(long token, bool responsive, long nowMilliseconds)
    {
        if (!probeInFlight || token != activeProbeToken || State != ProcessHealthState.Unresponsive)
            return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, false);
        probeInFlight = false;
        activeProbeToken = 0;
        lastProbeFinishedAt = nowMilliseconds;
        if (!responsive)
            return Decision(State, ProcessHealthAction.None, false, ConsecutiveUnresponsive, false);
        State = ProcessHealthState.Healthy;
        ConsecutiveUnresponsive = 0;
        return Decision(State, ProcessHealthAction.ClearNotice, true, ConsecutiveUnresponsive, true);
    }

    public void MarkClosed()
    {
        State = ProcessHealthState.Closed;
        InvalidateProbe();
    }
}
