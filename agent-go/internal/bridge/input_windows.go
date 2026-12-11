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
	mouseEventLeftDown  = 0x0002
	mouseEventLeftUp    = 0x0004
	mouseEventRightDown = 0x0008
	mouseEventRightUp   = 0x0010
	mouseEventWheel     = 0x0800
	keyEventKeyUp       = 0x0002
	keyEventUnicode     = 0x0004
	inputKeyboard       = 1

	vkBack    = 0x08
	vkTab     = 0x09
	vkReturn  = 0x0D
	vkShift   = 0x10
	vkControl = 0x11
	vkMenu    = 0x12 // Alt
	vkEscape  = 0x1B
	vkSpace   = 0x20
	vkPrior   = 0x21 // PageUp
	vkNext    = 0x22 // PageDown
	vkEnd     = 0x23
	vkHome    = 0x24
	vkLeft    = 0x25
	vkUp      = 0x26
	vkRight   = 0x27
	vkDown    = 0x28
	vkDelete  = 0x2E
	vkLWin    = 0x5B
	vkF1      = 0x70
	vkF2      = 0x71
	vkF3      = 0x72
	vkF4      = 0x73
	vkF5      = 0x74
	vkF11     = 0x7A
	vkF12     = 0x7B
)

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
	_    [8]byte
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
	case "mousedown":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(8 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
	case "mouseup":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(8 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
	case "click":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(10 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
	case "dblclick":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(10 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
		time.Sleep(40 * time.Millisecond)
		_, _, _ = procMouseEvent.Call(mouseEventLeftDown, 0, 0, 0, 0)
		_, _, _ = procMouseEvent.Call(mouseEventLeftUp, 0, 0, 0, 0)
	case "rclick":
		_, _, _ = procSetCursorPos.Call(uintptr(px), uintptr(py))
		time.Sleep(10 * time.Millisecond)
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
		time.Sleep(3 * time.Millisecond)
	}
}

func tapVK(vk byte) {
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, 0, 0)
	time.Sleep(10 * time.Millisecond)
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, keyEventKeyUp, 0)
}

func chordVK(mods []byte, vk byte) {
	for _, m := range mods {
		_, _, _ = procKeybdEvent.Call(uintptr(m), 0, 0, 0)
		time.Sleep(10 * time.Millisecond)
	}
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, 0, 0)
	time.Sleep(12 * time.Millisecond)
	_, _, _ = procKeybdEvent.Call(uintptr(vk), 0, keyEventKeyUp, 0)
	for i := len(mods) - 1; i >= 0; i-- {
		_, _, _ = procKeybdEvent.Call(uintptr(mods[i]), 0, keyEventKeyUp, 0)
	}
}

func sendSpecialKey(name string) {
	switch strings.ToUpper(strings.TrimSpace(name)) {
	case "ENTER":
		tapVK(vkReturn)
	case "BACKSPACE":
		tapVK(vkBack)
	case "DELETE":
		tapVK(vkDelete)
	case "TAB":
		tapVK(vkTab)
	case "ESC", "ESCAPE":
		tapVK(vkEscape)
	case "SPACE":
		tapVK(vkSpace)
	case "HOME":
		tapVK(vkHome)
	case "END":
		tapVK(vkEnd)
	case "PGUP", "PAGEUP":
		tapVK(vkPrior)
	case "PGDN", "PAGEDOWN":
		tapVK(vkNext)
	case "WIN", "META":
		tapVK(vkLWin)
	case "UP", "ARROWUP":
		tapVK(vkUp)
	case "DOWN", "ARROWDOWN":
		tapVK(vkDown)
	case "LEFT", "ARROWLEFT":
		tapVK(vkLeft)
	case "RIGHT", "ARROWRIGHT":
		tapVK(vkRight)
	case "F1":
		tapVK(vkF1)
	case "F2":
		tapVK(vkF2)
	case "F3":
		tapVK(vkF3)
	case "F4":
		tapVK(vkF4)
	case "F5":
		tapVK(vkF5)
	case "F11":
		tapVK(vkF11)
	case "F12":
		tapVK(vkF12)
	case "CTRL_C":
		chordVK([]byte{vkControl}, 'C')
	case "CTRL_V":
		chordVK([]byte{vkControl}, 'V')
	case "CTRL_X":
		chordVK([]byte{vkControl}, 'X')
	case "CTRL_Z":
		chordVK([]byte{vkControl}, 'Z')
	case "CTRL_A":
		chordVK([]byte{vkControl}, 'A')
	case "CTRL_S":
		chordVK([]byte{vkControl}, 'S')
	case "CTRL_W":
		chordVK([]byte{vkControl}, 'W')
	case "CTRL_T":
		chordVK([]byte{vkControl}, 'T')
	case "CTRL_L":
		chordVK([]byte{vkControl}, 'L')
	case "CTRL_R":
		chordVK([]byte{vkControl}, 'R')
	case "CTRL_SHIFT_ESC":
		chordVK([]byte{vkControl, vkShift}, vkEscape)
	case "ALT_TAB":
		chordVK([]byte{vkMenu}, vkTab)
	case "ALT_F4":
		chordVK([]byte{vkMenu}, vkF4)
	case "WIN_R":
		chordVK([]byte{vkLWin}, 'R')
	case "WIN_E":
		chordVK([]byte{vkLWin}, 'E')
	}
}
