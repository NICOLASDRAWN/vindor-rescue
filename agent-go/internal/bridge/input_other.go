//go:build !windows

package bridge

import "fmt"

type InputEvent struct {
	ID    string  `json:"id"`
	Type  string  `json:"type"`
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Delta int     `json:"delta"`
	Text  string  `json:"text"`
	Key   string  `json:"key"`
}

func ExecuteInputEvent(_ InputEvent) error {
	return fmt.Errorf("control remoto disponible solo en Windows")
}
