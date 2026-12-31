//go:build window && windows

package main

import (
	"runtime"
	"sync/atomic"
	"syscall"
	"testing"
	"unsafe"
)

type testWndClassExW struct {
	cbSize        uint32
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
	hIconSm       uintptr
}

type testWinMsg struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	ptX     int32
	ptY     int32
}

func TestWindowFocusGuardInterceptsWMSetFocusAndForwardsOtherMessages(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	procRegisterClassExW := user32FocusDLL.NewProc("RegisterClassExW")
	procUnregisterClassW := user32FocusDLL.NewProc("UnregisterClassW")
	procCreateWindowExW := user32FocusDLL.NewProc("CreateWindowExW")
	procDestroyWindow := user32FocusDLL.NewProc("DestroyWindow")
	procSendMessageW := user32FocusDLL.NewProc("SendMessageW")
	procPeekMessageW := user32FocusDLL.NewProc("PeekMessageW")
	procTranslateMessage := user32FocusDLL.NewProc("TranslateMessage")
	procDispatchMessageW := user32FocusDLL.NewProc("DispatchMessageW")
	procShowWindow := user32FocusDLL.NewProc("ShowWindow")

	const (
		wsOverlappedWindow = 0x00CF0000
		wsChild            = 0x40000000
		wsVisible          = 0x10000000
		swShowNoActivate   = 4
		pmRemove           = 0x0001
		wmTestPing         = wmApp + 0x123
	)

	var (
		parentSawSetFocus atomic.Int32
		parentSawPing     atomic.Int32
		childSawSetFocus  atomic.Int32
	)

	parentProc := syscall.NewCallback(func(hwnd, msg, wParam, lParam uintptr) uintptr {
		switch msg {
		case wmSetFocus:
			parentSawSetFocus.Add(1)
		case wmTestPing:
			parentSawPing.Add(1)
			return 0x4242
		}
		ret, _, _ := procDefWindowProcW.Call(hwnd, msg, wParam, lParam)
		return ret
	})

	childProc := syscall.NewCallback(func(hwnd, msg, wParam, lParam uintptr) uintptr {
		if msg == wmSetFocus {
			childSawSetFocus.Add(1)
		}
		ret, _, _ := procDefWindowProcW.Call(hwnd, msg, wParam, lParam)
		return ret
	})

	hInst, _, _ := procGetModuleHandleW.Call(0)
	parentClassName := "PlanetFocusGuardTestParent"
	childClassName := "PlanetFocusGuardTestChild"
	parentClassPtr, _ := syscall.UTF16PtrFromString(parentClassName)
	childClassPtr, _ := syscall.UTF16PtrFromString(childClassName)

	parentCls := testWndClassExW{
		cbSize:        uint32(unsafe.Sizeof(testWndClassExW{})),
		lpfnWndProc:   parentProc,
		hInstance:     hInst,
		lpszClassName: parentClassPtr,
	}
	if r, _, err := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&parentCls))); r == 0 {
		t.Fatalf("RegisterClassExW parent failed: %v", err)
	}
	defer procUnregisterClassW.Call(uintptr(unsafe.Pointer(parentClassPtr)), hInst)

	childCls := testWndClassExW{
		cbSize:        uint32(unsafe.Sizeof(testWndClassExW{})),
		lpfnWndProc:   childProc,
		hInstance:     hInst,
		lpszClassName: childClassPtr,
	}
	if r, _, err := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&childCls))); r == 0 {
		t.Fatalf("RegisterClassExW child failed: %v", err)
	}
	defer procUnregisterClassW.Call(uintptr(unsafe.Pointer(childClassPtr)), hInst)

	cleanup := installWindowFocusGuardForClass(parentClassName)
	defer cleanup()

	titlePtr, _ := syscall.UTF16PtrFromString("PlanetFocusTest")
	hwnd, _, err := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(parentClassPtr)),
		uintptr(unsafe.Pointer(titlePtr)),
		wsOverlappedWindow,
		0, 0, 200, 150,
		0, 0, hInst, 0,
	)
	if hwnd == 0 {
		t.Fatalf("CreateWindowExW parent failed: %v", err)
	}
	defer procDestroyWindow.Call(hwnd)

	// 钩子应在捕获目标窗口创建后自动卸载，避免驻留。
	focusGuardMu.Lock()
	hookAfterCreate := activeCBTHook
	focusGuardMu.Unlock()
	if hookAfterCreate != 0 {
		t.Fatalf("expected CBT hook to auto-unhook after subclassing, got %#x", hookAfterCreate)
	}

	childHwnd, _, err := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(childClassPtr)),
		0,
		wsChild|wsVisible,
		0, 0, 100, 100,
		hwnd, 0, hInst, 0,
	)
	if childHwnd == 0 {
		t.Fatalf("CreateWindowExW child failed: %v", err)
	}

	procShowWindow.Call(hwnd, swShowNoActivate)
	if got := findWebViewFocusChild(hwnd); got != childHwnd {
		t.Fatalf("findWebViewFocusChild(%#x) = %#x, want %#x", hwnd, got, childHwnd)
	}

	// 普通消息必须原样透传给原窗口过程。
	pingRet, _, _ := procSendMessageW.Call(hwnd, wmTestPing, 0, 0)
	if pingRet != 0x4242 || parentSawPing.Load() != 1 {
		t.Fatalf("expected non-focus message passthrough: ret=%#x count=%d", pingRet, parentSawPing.Load())
	}

	// 发送 WM_SETFOCUS 时必须被子类化拦截，原窗口过程（Wails OnSetFocus）不得收到。
	procSendMessageW.Call(hwnd, wmSetFocus, 0, 0)
	if parentSawSetFocus.Load() != 0 {
		t.Fatalf("base WndProc unexpectedly received WM_SETFOCUS %d time(s)", parentSawSetFocus.Load())
	}

	// 排空队列里的异步焦点消息，确认处理平稳且未把 WM_SETFOCUS 泄漏回父窗口原过程。
	var msg testWinMsg
	for i := 0; i < 16; i++ {
		r, _, _ := procPeekMessageW.Call(uintptr(unsafe.Pointer(&msg)), hwnd, 0, 0, pmRemove)
		if r == 0 {
			break
		}
		procTranslateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		procDispatchMessageW.Call(uintptr(unsafe.Pointer(&msg)))
	}
	if parentSawSetFocus.Load() != 0 {
		t.Fatalf("base WndProc received WM_SETFOCUS after draining queue: %d", parentSawSetFocus.Load())
	}
	_ = childSawSetFocus.Load()
}
