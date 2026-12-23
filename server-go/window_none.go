//go:build !window

package main

// 默认（headless）构建不带窗口：planet-server 行为与从前完全一致（开浏览器或 --no-browser）。
const windowBuild = false

func runWindow() int { return 1 }
