//go:build windows

package bridge

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/jpeg"
	"syscall"
	"unsafe"
)

var (
	user32               = syscall.NewLazyDLL("user32.dll")
	gdi32                = syscall.NewLazyDLL("gdi32.dll")
	procSetProcessDPI    = user32.NewProc("SetProcessDPIAware")
	procGetSystemMetrics = user32.NewProc("GetSystemMetrics")
	procGetDC            = user32.NewProc("GetDC")
	procReleaseDC        = user32.NewProc("ReleaseDC")
	procCreateDCW        = gdi32.NewProc("CreateDCW")
	procCreateCompatDC   = gdi32.NewProc("CreateCompatibleDC")
	procDeleteDC         = gdi32.NewProc("DeleteDC")
	procCreateCompatBmp  = gdi32.NewProc("CreateCompatibleBitmap")
	procSelectObject     = gdi32.NewProc("SelectObject")
	procDeleteObject     = gdi32.NewProc("DeleteObject")
	procBitBlt           = gdi32.NewProc("BitBlt")
	procGetDIBits        = gdi32.NewProc("GetDIBits")
)

const (
	smCxScreen = 0
	smCyScreen = 1
	srcCopy    = 0x00CC0020
	captureBlt = 0x40000000
	biRGB      = 0
	dibRGBCols = 0
)

type bitmapInfoHeader struct {
	BiSize          uint32
	BiWidth         int32
	BiHeight        int32
	BiPlanes        uint16
	BiBitCount      uint16
	BiCompression   uint32
	BiSizeImage     uint32
	BiXPelsPerMeter int32
	BiYPelsPerMeter int32
	BiClrUsed       uint32
	BiClrImportant  uint32
}

type bitmapInfo struct {
	BmiHeader bitmapInfoHeader
	BmiColors [1]uint32
}

// CaptureScreenJPEGBytes captures the primary Windows desktop natively via GDI32
// and returns raw JPEG bytes (fast, zero base64 bloat) plus output dimensions.
func CaptureScreenJPEGBytes(quality int) (jpegBytes []byte, width int, height int, err error) {
	if quality <= 0 || quality > 95 {
		quality = 58
	}
	_, _, _ = procSetProcessDPI.Call()

	w, _, _ := procGetSystemMetrics.Call(smCxScreen)
	h, _, _ := procGetSystemMetrics.Call(smCyScreen)
	srcW, srcH := int(w), int(h)
	if srcW <= 0 || srcH <= 0 {
		return nil, 0, 0, fmt.Errorf("resolución de pantalla no disponible")
	}

	hdcScreen, _, _ := procGetDC.Call(0)
	useDeleteDC := false
	if hdcScreen == 0 {
		dispPtr, _ := syscall.UTF16PtrFromString("DISPLAY")
		hdcScreen, _, _ = procCreateDCW.Call(uintptr(unsafe.Pointer(dispPtr)), 0, 0, 0)
		useDeleteDC = true
	}
	if hdcScreen == 0 {
		return nil, 0, 0, fmt.Errorf("no se pudo obtener contexto de pantalla")
	}
	defer func() {
		if useDeleteDC {
			procDeleteDC.Call(hdcScreen)
		} else {
			procReleaseDC.Call(0, hdcScreen)
		}
	}()

	hdcMem, _, _ := procCreateCompatDC.Call(hdcScreen)
	if hdcMem == 0 {
		return nil, 0, 0, fmt.Errorf("CreateCompatibleDC falló")
	}
	defer procDeleteDC.Call(hdcMem)

	hBmp, _, _ := procCreateCompatBmp.Call(hdcScreen, uintptr(srcW), uintptr(srcH))
	if hBmp == 0 {
		return nil, 0, 0, fmt.Errorf("CreateCompatibleBitmap falló")
	}
	defer procDeleteObject.Call(hBmp)

	oldObj, _, _ := procSelectObject.Call(hdcMem, hBmp)
	defer procSelectObject.Call(hdcMem, oldObj)

	ok, _, lastErr := procBitBlt.Call(hdcMem, 0, 0, uintptr(srcW), uintptr(srcH), hdcScreen, 0, 0, srcCopy|captureBlt)
	if ok == 0 {
		ok, _, lastErr = procBitBlt.Call(hdcMem, 0, 0, uintptr(srcW), uintptr(srcH), hdcScreen, 0, 0, srcCopy)
		if ok == 0 {
			return nil, 0, 0, fmt.Errorf("BitBlt falló (%dx%d): %v", srcW, srcH, lastErr)
		}
	}

	var bi bitmapInfo
	bi.BmiHeader.BiSize = uint32(unsafe.Sizeof(bi.BmiHeader))
	bi.BmiHeader.BiWidth = int32(srcW)
	bi.BmiHeader.BiHeight = -int32(srcH)
	bi.BmiHeader.BiPlanes = 1
	bi.BmiHeader.BiBitCount = 32
	bi.BmiHeader.BiCompression = biRGB

	buf := make([]byte, srcW*srcH*4)
	lines, _, _ := procGetDIBits.Call(
		hdcMem,
		hBmp,
		0,
		uintptr(srcH),
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(unsafe.Pointer(&bi)),
		dibRGBCols,
	)
	if lines == 0 {
		return nil, 0, 0, fmt.Errorf("GetDIBits falló")
	}

	return encodeBGRAToJPEGBytes(buf, srcW, srcH, quality)
}

func encodeBGRAToJPEGBytes(buf []byte, srcW, srcH, quality int) ([]byte, int, int, error) {
	dstW, dstH := srcW, srcH
	if dstW > 1280 {
		dstH = (srcH * 1280) / srcW
		dstW = 1280
	}

	img := image.NewRGBA(image.Rect(0, 0, dstW, dstH))
	for y := 0; y < dstH; y++ {
		sy := (y * srcH) / dstH
		srcRow := sy * srcW * 4
		dstRow := y * img.Stride
		for x := 0; x < dstW; x++ {
			sx := (x * srcW) / dstW
			si := srcRow + sx*4
			di := dstRow + x*4
			img.Pix[di+0] = buf[si+2]
			img.Pix[di+1] = buf[si+1]
			img.Pix[di+2] = buf[si+0]
			img.Pix[di+3] = 255
		}
	}

	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, 0, 0, err
	}
	return out.Bytes(), dstW, dstH, nil
}

func encodeBGRAToJPEGDataURL(buf []byte, srcW, srcH int) (string, int, int, error) {
	raw, w, h, err := encodeBGRAToJPEGBytes(buf, srcW, srcH, 68)
	if err != nil {
		return "", 0, 0, err
	}
	return "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(raw), w, h, nil
}
