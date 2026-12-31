//go:build window && !windows

package main

func installWindowFocusGuard() func() {
	return func() {}
}
