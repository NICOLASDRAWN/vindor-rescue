//go:build windows

package bridge

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf16"
	"unsafe"
)

var (
	procSetCursorPos = user32.NewProc("SetCursorPos")
	procMouseEvent   = user32.NewProc("mouse_event")
	procKeybdEvent   = user32.NewProc("keybd_event")
	procSendInput    = user32.NewProc("SendInput")
)

const (
	mouseEventLeftDown   = 0x0002
	mouseEventLeftUp     = 0x0004
	mouseEventRightDown  = 0x0008
	mouseEventRightUp    = 0x0010
	mouseEventWheel      = 0x0800
	keyEventKeyUp        = 0x0002
	keyEventUnicode      = 0x0004
	inputKeyboard        = 1
	vkBack               = 0x08
	vkTab                = 0x09
	vkReturn             = 0x0D
	vkControl            = 0x11
	vkMenu               = 0x12 // Alt
	vkEscape             = 0x1B
	vkLeft               = 0x25
	vkUp                 = 0x26
	vkRight              = 0x27
	vkDown               = 0x28
	vkLWin               = 0x5B
	vkF4                 = 0x73
)

// On 64-bit Windows, Win32 INPUT struct is 40 bytes (4-byte Type + 4-byte pad + 32-byte union).
type keybdInput struct {
	WVk         uint16
	WScan       uint16
	DwFlags     uint32
	Time        uint32
	DwExtraInfo uintptr
}

type inputStruct struct {
	Type uint32
	_    uint32
	Ki   keybdInput
	_    [8]byte // pad union to match MOUSEINPUT/HARDWAREINPUT size on amd64
}

type InputEvent struct {
	ID    string  `json:"id"`
	Type  string  `json:"type"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Delta int     `json:"delta"`
	Text  string  `json:"text"`
	Key   string  `json:"key"`
}

// ExecuteInputEvent applies a single transparent remote mouse or keyboard event on the active Windows desktop.
func ExecuteInputEvent(ev InputEvent) error {
	_, _, _ = procSetProcessDPI.Call()
	sw, _, _ := procGetSystemMetrics.Call(smCxScreen)
	sh, _, _ := procGetSystemMetrics.Call(smCyScreen)
	screenW, screenH := int(sw), int(sh)
	if screenW <= 0 || screenH <= 0 {
		return fmt.Errorf("pantalla no disponible")
	}

	px := int(ev.X * float64(screenW))
	py := int(ev.Y * float64(screenH))
	if px < 0 {
		px = 0
	}
	if px >= screenW {
		px = screenW - 1
	}
	if py < 0 {
		py = 0
	}
	if py >= screenH {
		py = screenH - 1
	}

	switch ev.Type {
	case "move":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
	case "click":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(15 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
	case "dblclick":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(15 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
		time.Sleep(45 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
	case "rclick":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(15 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventRightDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventRightUp, 0, 0, 0, 0)
	case "scroll":
		if ev.X > 0 || ev.Y > 0 {
			_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		}
		delta := ev.Delta
		if delta == 0 {
			delta = -120
		}
		_, _, _ = procMouseEvent.Call(mouseEventWheel, 0, 0, uintptr(uint32(int32(delta))), 0)
	case "text":
		sendUnicodeText(ev.Text)
	case "key":
		sendSpecialKey(ev.Key)
	default:
		return fmt.Errorf("evento no soportado: %s", ev.Type)
	}
	return nil
}

func sendUnicodeText(s string) {
	runes := utf16.Encode([]rune(s))
	for _, code := range runes {
		if code == '\r' || code == '\n' {
			tapVK(vkReturn)
			continue
		}
		inDown := inputStruct{
			Type: inputKeyboard,
			Ki: keybdInput{
				WScan:   code,
				DwFlags: keyEventUnicode,
			},
		}
		inUp := inputStruct{
			Type: inputKeyboard,
			Ki: keybdInput{
				WScan:   code,
				DwFlags: keyEventUnicode | keyEventKeyUp,
			},
		}
		pair := [2]inputStruct{inDown, inUp}
		_, _, _ = procSendInput.Call(2, uintptr(unsafe.Pointer(&pair[0])), unsafe.Sizeof(inDown))
		time.Sleep(4 * time.Millisecond)
	}
}

func tapVK(vk byte) {
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, 0, 0)
	time.Sleep(12 * time.Millisecond)
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, keyEventKeyUp, 0)
}

func chordVK(mod byte, vk byte) {
	_, _, _ = procKeybdEvent.Call(uintptr(mod), 0, 0, 0)
	time.Sleep(15 * time.Millisecond)
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, 0, 0)
	time.Sleep(15 * time.Millisecond)
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, keyEventKeyUp, 0)
	_, _, _ = procKeybdEvent.Call(uintptr(mod), 0, keyEventKeyUp, 0)
}

func sendSpecialKey(name string) {
	switch strings.ToUpper(strings.TrimSpace(name)) {
	case "ENTER":
		tapVK(vkReturn)
	case "BACKSPACE":
		tapVK(vkBack)
	case "TAB":
		tapVK(vkTab)
	case "ESC":
		tapVK(vkEscape)
	case "WIN":
		tapVK(vkLWin)
	case "UP":
		tapVK(vkUp)
	case "DOWN":
		tapVK(vkDown)
	case "LEFT":
		tapVK(vkLeft)
	case "RIGHT":
		tapVK(vkRight)
	case "CTRL_C":
		chordVK(vkControl, 'C')
	case "CTRL_V":
		chordVK(vkControl, 'V')
	case "CTRL_A":
		chordVK(vkControl, 'A')
	case "ALT_TAB":
		chordVK(vkMenu, vkTab)
	case "ALT_F4":
		chordVK(vkMenu, vkF4)
	case "WIN_R":
		chordVK(vkLWin, 'R')
	}
}
