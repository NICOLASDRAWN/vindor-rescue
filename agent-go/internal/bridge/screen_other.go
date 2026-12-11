//go:build !windows

package bridge

import "fmt"

func CaptureScreenJPEGBytes(_ int) ([]byte, int, int, error) {
	return nil, 0, 0, fmt.Errorf("captura de pantalla disponible solo en Windows")
}
