//go:build !windows

package bridge

import "fmt"

func CaptureScreenJPEG() (string, int, int, error) {
	return "", 0, 0, fmt.Errorf("captura de pantalla disponible solo en Windows")
}
