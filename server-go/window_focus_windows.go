//go:build window && windows

package main

// Windows WebView2 焦点闪退防护：
// Wails v2.17.x 间接依赖的 go-webview2 v1.0.22 在主窗口收到 WM_SETFOCUS 时
// 会同步调用 ICoreWebView2Controller.MoveFocus，一旦失败便直接触发 errorCallback -> os.Exit(1)。
// 在较新的 Microsoft Edge WebView2 运行时上，当网页 <input type="file"> 弹出系统文件选择框
// （如“导入存档 / 导入世界文件”“上传世界地图”等）并在选中或取消关闭时，宿主窗口重新获得
// WM_SETFOCUS 的瞬间 MoveFocus 会返回 E_INVALIDARG（"The parameter is incorrect."），导致
// -H windowsgui 构建的桌面版无任何提示直接闪退。
//
// 本文件在主 UI 线程安装一次性线程局部 WH_CBT 钩子，于 Wails 主窗口（wailsWindow）创建时
// 挂载 Win32 子类化过程：
//   - 拦截发往宿主主窗口的 WM_SETFOCUS，绕过会 os.Exit(1) 的 go-webview2 Focus() 路径；
//   - 改为通过 PostMessageW 异步把 Win32 键盘焦点交给 WebView2 子窗口，既保持 Alt+Tab、
//     点击标题栏、关闭文件框后的键盘输入可用，又彻底消除模态对话框关闭与最小化恢复时的闪退。

import (
	"runtime"
	"sync"
	"sync/atomic"
	"syscall"
	"unsafe"
)

const (
	wailsMainWindowClassName = "wailsWindow"
	windowFocusSubclassID    = uintptr(0x504C4E54) // 'PLNT'

	whCBT         = 5
	hcbtCreateWnd = 3

	wmSetFocus             = 0x0007
	wmNcDestroy            = 0x0082
	wmApp                  = 0x8000
	wmDeferredWebViewFocus = wmApp + 0x410

	loadLibrarySearchSystem32 = 0x00000800
)

var (
	user32FocusDLL   = syscall.NewLazyDLL("user32.dll")
	kernel32FocusDLL = syscall.NewLazyDLL("kernel32.dll")

	procGetCurrentThreadID  = kernel32FocusDLL.NewProc("GetCurrentThreadId")
	procGetModuleHandleW    = kernel32FocusDLL.NewProc("GetModuleHandleW")
	procLoadLibraryExW      = kernel32FocusDLL.NewProc("LoadLibraryExW")
	procGetProcAddress      = kernel32FocusDLL.NewProc("GetProcAddress")
	procSetWindowsHookExW   = user32FocusDLL.NewProc("SetWindowsHookExW")
	procUnhookWindowsHookEx = user32FocusDLL.NewProc("UnhookWindowsHookEx")
	procCallNextHookEx      = user32FocusDLL.NewProc("CallNextHookEx")
	procGetClassNameW       = user32FocusDLL.NewProc("GetClassNameW")
	procDefWindowProcW      = user32FocusDLL.NewProc("DefWindowProcW")
	procPostMessageW        = user32FocusDLL.NewProc("PostMessageW")
	procIsWindowVisible     = user32FocusDLL.NewProc("IsWindowVisible")
	procIsIconic            = user32FocusDLL.NewProc("IsIconic")
	procIsWindowEnabled     = user32FocusDLL.NewProc("IsWindowEnabled")
	procGetFocus                  = user32FocusDLL.NewProc("GetFocus")
	procSetFocus                  = user32FocusDLL.NewProc("SetFocus")
	procFindWindowExW             = user32FocusDLL.NewProc("FindWindowExW")
	procGetWindowThreadProcessID  = user32FocusDLL.NewProc("GetWindowThreadProcessId")
)

type comctlSubclassAPI struct {
	once                 sync.Once
	ok                   bool
	setWindowSubclass    uintptr
	defSubclassProc      uintptr
	removeWindowSubclass uintptr
}

var comctlAPI comctlSubclassAPI

func (c *comctlSubclassAPI) init() bool {
	c.once.Do(func() {
		name, err := syscall.UTF16PtrFromString("comctl32.dll")
		if err != nil {
			return
		}
		mod, _, _ := procGetModuleHandleW.Call(uintptr(unsafe.Pointer(name)))
		if mod == 0 {
			mod, _, _ = procLoadLibraryExW.Call(uintptr(unsafe.Pointer(name)), 0, loadLibrarySearchSystem32)
		}
		if mod == 0 {
			return
		}
		setFn := getProcAddrANSI(mod, "SetWindowSubclass")
		defFn := getProcAddrANSI(mod, "DefSubclassProc")
		remFn := getProcAddrANSI(mod, "RemoveWindowSubclass")
		if setFn == 0 || defFn == 0 || remFn == 0 {
			return
		}
		c.setWindowSubclass = setFn
		c.defSubclassProc = defFn
		c.removeWindowSubclass = remFn
		c.ok = true
	})
	return c.ok
}

func getProcAddrANSI(mod uintptr, name string) uintptr {
	buf := append([]byte(name), 0)
	addr, _, _ := procGetProcAddress.Call(mod, uintptr(unsafe.Pointer(&buf[0])))
	return addr
}

func callSetWindowSubclass(hwnd, fn, id, ref uintptr) bool {
	r, _, _ := syscall.SyscallN(comctlAPI.setWindowSubclass, hwnd, fn, id, ref)
	return r != 0
}

func callDefSubclassProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	r, _, _ := syscall.SyscallN(comctlAPI.defSubclassProc, hwnd, msg, wParam, lParam)
	return r
}

func callRemoveWindowSubclass(hwnd, fn, id uintptr) bool {
	r, _, _ := syscall.SyscallN(comctlAPI.removeWindowSubclass, hwnd, fn, id)
	return r != 0
}

var (
	focusGuardOnce       sync.Once
	cbtHookCallback      uintptr
	focusSubclassCB      uintptr
	focusGuardMu         sync.Mutex
	activeCBTHook        uintptr
	activeTargetClass    string
	focusDeferredPending atomic.Int32
)

func initFocusGuardCallbacks() {
	focusGuardOnce.Do(func() {
		cbtHookCallback = syscall.NewCallback(cbtCreateWindowHookProc)
		focusSubclassCB = syscall.NewCallback(windowFocusSubclassProc)
	})
}

func installWindowFocusGuard() func() {
	return installWindowFocusGuardForClass(wailsMainWindowClassName)
}

func installWindowFocusGuardForClass(targetClass string) func() {
	// 与 winc/go-webview2 一致，锁住当前 goroutine 所在的 UI OS 线程，
	// 保证随后 wails.Run 创建窗口时与本线程局部钩子处于同一线程。
	runtime.LockOSThread()
	if !comctlAPI.init() {
		return func() {}
	}
	initFocusGuardCallbacks()

	tid, _, _ := procGetCurrentThreadID.Call()
	if tid == 0 {
		return func() {}
	}

	focusGuardMu.Lock()
	if activeCBTHook != 0 {
		procUnhookWindowsHookEx.Call(activeCBTHook)
		activeCBTHook = 0
	}
	activeTargetClass = targetClass
	hook, _, _ := procSetWindowsHookExW.Call(whCBT, cbtHookCallback, 0, tid)
	activeCBTHook = hook
	focusGuardMu.Unlock()

	if hook == 0 {
		return func() {}
	}

	var cleanupOnce sync.Once
	return func() {
		cleanupOnce.Do(func() {
			focusGuardMu.Lock()
			if activeCBTHook == hook && hook != 0 {
				procUnhookWindowsHookEx.Call(hook)
				activeCBTHook = 0
			}
			focusGuardMu.Unlock()
		})
	}
}

func cbtCreateWindowHookProc(nCode, wParam, lParam uintptr) uintptr {
	focusGuardMu.Lock()
	hook := activeCBTHook
	targetClass := activeTargetClass
	focusGuardMu.Unlock()

	if int32(nCode) == hcbtCreateWnd && wParam != 0 && targetClass != "" {
		if getWindowClassName(wParam) == targetClass {
			if callSetWindowSubclass(wParam, focusSubclassCB, windowFocusSubclassID, 0) {
				focusGuardMu.Lock()
				if activeCBTHook == hook && hook != 0 {
					procUnhookWindowsHookEx.Call(hook)
					activeCBTHook = 0
				}
				focusGuardMu.Unlock()
			}
		}
	}

	ret, _, _ := procCallNextHookEx.Call(hook, nCode, wParam, lParam)
	return ret
}

func windowFocusSubclassProc(hwnd, msg, wParam, lParam, subclassID, refData uintptr) uintptr {
	switch msg {
	case wmSetFocus:
		procDefWindowProcW.Call(hwnd, msg, wParam, lParam)
		if isWindowFocusable(hwnd) && focusDeferredPending.CompareAndSwap(0, 1) {
			r, _, _ := procPostMessageW.Call(hwnd, wmDeferredWebViewFocus, 0, 0)
			if r == 0 {
				focusDeferredPending.Store(0)
			}
		}
		return 0
	case wmDeferredWebViewFocus:
		focusDeferredPending.Store(0)
		if isWindowFocusable(hwnd) && getFocusWindow() == hwnd {
			if child := findWebViewFocusChild(hwnd); child != 0 {
				procSetFocus.Call(child)
			}
		}
		return 0
	case wmNcDestroy:
		callRemoveWindowSubclass(hwnd, focusSubclassCB, subclassID)
		focusDeferredPending.Store(0)
		return callDefSubclassProc(hwnd, msg, wParam, lParam)
	default:
		return callDefSubclassProc(hwnd, msg, wParam, lParam)
	}
}

func getWindowClassName(hwnd uintptr) string {
	var buf [128]uint16
	n, _, _ := procGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 || int(n) > len(buf) {
		return ""
	}
	return syscall.UTF16ToString(buf[:n])
}

func isWindowFocusable(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	vis, _, _ := procIsWindowVisible.Call(hwnd)
	if vis == 0 {
		return false
	}
	iconic, _, _ := procIsIconic.Call(hwnd)
	if iconic != 0 {
		return false
	}
	enabled, _, _ := procIsWindowEnabled.Call(hwnd)
	return enabled != 0
}

func getFocusWindow() uintptr {
	h, _, _ := procGetFocus.Call()
	return h
}

func getWindowThreadID(hwnd uintptr) uintptr {
	if hwnd == 0 {
		return 0
	}
	tid, _, _ := procGetWindowThreadProcessID.Call(hwnd, 0)
	return tid
}

// findWebViewFocusChild 在主窗口下查找与当前 UI 线程同线程的 WebView2 宿主子窗口
// （优先 Chrome_WidgetWin_0；Win32 SetFocus 要求目标窗口隶属当前线程消息队列，
// 跨进程的 Chrome_WidgetWin_1 / Chrome_RenderWidgetHostHWND 无法直接 SetFocus）。
// 找不到特定类名时退回第一个同线程且可见已启用的直接子窗口。
func findWebViewFocusChild(root uintptr) uintptr {
	ownerTID := getWindowThreadID(root)
	if ownerTID == 0 {
		return 0
	}

	var fallback uintptr
	var child uintptr
	for {
		next, _, _ := procFindWindowExW.Call(root, child, 0, 0)
		if next == 0 {
			break
		}
		child = next
		if !isWindowFocusable(child) || getWindowThreadID(child) != ownerTID {
			continue
		}
		if getWindowClassName(child) == "Chrome_WidgetWin_0" {
			return child
		}
		if fallback == 0 {
			fallback = child
		}
	}
	return fallback
}
