"use client";

import { useEffect, useRef, useState, type MouseEvent, type WheelEvent } from "react";
import {
  Keyboard,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Radio,
  ShieldAlert,
} from "lucide-react";

interface FullscreenRemoteModalProps {
  open: boolean;
  caseId: string;
  hostname: string;
  username: string;
  controlEnabledByClient: boolean;
  frameSrc: string;
  width?: number;
  height?: number;
  seq?: number;
  onSendInput: (payload: Record<string, unknown>) => Promise<void>;
  onClose: () => void;
}

const QUICK_KEYS = [
  { id: "WIN", label: "⊞ Win" },
  { id: "WIN_R", label: "Win+R" },
  { id: "WIN_E", label: "Win+E" },
  { id: "ALT_TAB", label: "Alt+Tab" },
  { id: "CTRL_SHIFT_ESC", label: "TaskMgr" },
  { id: "ESC", label: "Esc" },
  { id: "ALT_F4", label: "Alt+F4" },
] as const;

const DIRECT_KEY_MAP: Record<string, string> = {
  Enter: "ENTER",
  Backspace: "BACKSPACE",
  Delete: "DELETE",
  Tab: "TAB",
  Home: "HOME",
  End: "END",
  PageUp: "PGUP",
  PageDown: "PGDN",
  ArrowUp: "UP",
  ArrowDown: "DOWN",
  ArrowLeft: "LEFT",
  ArrowRight: "RIGHT",
  F1: "F1",
  F2: "F2",
  F3: "F3",
  F4: "F4",
  F5: "F5",
  F11: "F11",
  F12: "F12",
};

const CTRL_COMBO_MAP: Record<string, string> = {
  c: "CTRL_C",
  v: "CTRL_V",
  x: "CTRL_X",
  z: "CTRL_Z",
  a: "CTRL_A",
  s: "CTRL_S",
  w: "CTRL_W",
  t: "CTRL_T",
  l: "CTRL_L",
  r: "CTRL_R",
};

export function FullscreenRemoteModal({
  open,
  caseId,
  hostname,
  username,
  controlEnabledByClient,
  frameSrc,
  width,
  height,
  seq,
  onSendInput,
  onClose,
}: FullscreenRemoteModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const lastMoveSentRef = useRef<number>(0);
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number; moved: boolean }>({ x: 0, y: 0, moved: false });
  const pingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [controlActive, setControlActive] = useState(true);
  const [directKeyboard, setDirectKeyboard] = useState(true);
  const [clickPing, setClickPing] = useState<{ x: number; y: number } | null>(null);
  const [lastKeyBadge, setLastKeyBadge] = useState<string>("");

  // Request native browser fullscreen when opened
  useEffect(() => {
    if (!open) return;
    const el = containerRef.current;
    if (el && el.requestFullscreen && !document.fullscreenElement) {
      el.requestFullscreen().catch(() => {
        // Fallback: fixed inset-0 overlay still covers 100% of viewport
      });
    }
    return () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [open]);

  // Direct physical keyboard capture -> remote PC
  useEffect(() => {
    if (!open || !controlActive || !directKeyboard || !controlEnabledByClient) return;

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      // Shift+Escape exits fullscreen safely
      if (e.key === "Escape" && e.shiftKey) {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        setLastKeyBadge("ESC");
        void onSendInput({ type: "key", key: "ESC" });
        return;
      }

      // Ctrl+<letter> shortcuts
      if (e.ctrlKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (CTRL_COMBO_MAP[lower]) {
          e.preventDefault();
          const code = CTRL_COMBO_MAP[lower];
          setLastKeyBadge(code);
          void onSendInput({ type: "key", key: code });
          return;
        }
      }

      // Named special keys
      if (DIRECT_KEY_MAP[e.key]) {
        e.preventDefault();
        const code = DIRECT_KEY_MAP[e.key];
        setLastKeyBadge(code);
        void onSendInput({ type: "key", key: code });
        return;
      }

      // Printable characters (supports Spanish tildes, ñ, @, symbols via Unicode SendInput)
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        setLastKeyBadge(e.key === " " ? "ESPACIO" : e.key);
        void onSendInput({ type: "text", text: e.key });
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, controlActive, directKeyboard, controlEnabledByClient, onSendInput, onClose]);

  if (!open) return null;

  function getImageCoords(e: MouseEvent): { x: number; y: number } | null {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function showPing(x: number, y: number) {
    setClickPing({ x: x * 100, y: y * 100 });
    if (pingTimerRef.current) clearTimeout(pingTimerRef.current);
    pingTimerRef.current = setTimeout(() => setClickPing(null), 350);
  }

  function handleMouseDown(e: MouseEvent) {
    if (!controlActive || !controlEnabledByClient || e.button !== 0) return;
    const coords = getImageCoords(e);
    if (!coords) return;
    isDraggingRef.current = true;
    dragStartRef.current = { x: coords.x, y: coords.y, moved: false };
    showPing(coords.x, coords.y);
    void onSendInput({ type: "mousedown", x: coords.x, y: coords.y });
  }

  function handleMouseMove(e: MouseEvent) {
    if (!controlActive || !controlEnabledByClient) return;
    const now = Date.now();
    // Throttle cursor move packets (70ms while dragging, 140ms hovering)
    const minInterval = isDraggingRef.current ? 70 : 140;
    if (now - lastMoveSentRef.current < minInterval) return;
    const coords = getImageCoords(e);
    if (!coords) return;
    lastMoveSentRef.current = now;
    if (isDraggingRef.current) {
      dragStartRef.current.moved = true;
    }
    void onSendInput({ type: "move", x: coords.x, y: coords.y });
  }

  function handleMouseUp(e: MouseEvent) {
    if (!controlActive || !controlEnabledByClient || e.button !== 0 || !isDraggingRef.current) return;
    isDraggingRef.current = false;
    const coords = getImageCoords(e);
    if (!coords) return;
    void onSendInput({ type: "mouseup", x: coords.x, y: coords.y });
  }

  function handleDoubleClick(e: MouseEvent) {
    if (!controlActive || !controlEnabledByClient) return;
    const coords = getImageCoords(e);
    if (!coords) return;
    showPing(coords.x, coords.y);
    void onSendInput({ type: "dblclick", x: coords.x, y: coords.y });
  }

  function handleRightClick(e: MouseEvent) {
    e.preventDefault();
    if (!controlActive || !controlEnabledByClient) return;
    const coords = getImageCoords(e);
    if (!coords) return;
    showPing(coords.x, coords.y);
    void onSendInput({ type: "rclick", x: coords.x, y: coords.y });
  }

  function handleWheel(e: WheelEvent) {
    if (!controlActive || !controlEnabledByClient) return;
    const delta = e.deltaY > 0 ? -120 : 120;
    void onSendInput({ type: "scroll", delta });
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-[#070709] text-[#f6f5f0] flex flex-col select-none"
    >
      {/* Sleek 44px Fullscreen Top Control Bar */}
      <header className="h-11 shrink-0 bg-[#0e0e12] border-b border-[#25252d] px-3 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
          <span className="px-2 py-0.5 bg-[#15803d] text-white font-bold inline-flex items-center gap-1">
            <Radio className="w-3 h-3 animate-pulse" />
            EN VIVO
          </span>
          <span className="font-bold text-[#ccff00]">{hostname || caseId}</span>
          <span className="text-[#8e8e9c] hidden md:inline">
            ({username}) {width && height ? `· ${width}×${height}` : ""} {seq ? `· #${seq}` : ""}
          </span>
          {lastKeyBadge && (
            <span className="px-1.5 py-0.5 bg-[#1b1b22] border border-[#343440] text-[#ccff00] text-[10px]">
              TECLA: {lastKeyBadge}
            </span>
          )}
        </div>

        {/* Center Quick Windows Shortcuts */}
        <div className="hidden lg:flex items-center gap-1 shrink-0">
          {QUICK_KEYS.map((k) => (
            <button
              key={k.id}
              type="button"
              disabled={!controlEnabledByClient || !controlActive}
              onClick={() => {
                setLastKeyBadge(k.label);
                void onSendInput({ type: "key", key: k.id });
              }}
              className="px-2 py-1 bg-[#16161c] border border-[#343440] text-[#e4e4e7] font-mono text-[10px] hover:border-[#ccff00] hover:text-[#ccff00] disabled:opacity-40 cursor-pointer"
            >
              {k.label}
            </button>
          ))}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setControlActive((v) => !v)}
            className={`px-2.5 py-1 border font-mono text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1 ${
              controlActive
                ? "bg-[#ff5500] text-white border-[#ff5500]"
                : "bg-[#16161c] text-[#a1a1aa] border-[#343440]"
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            {controlActive ? "MOUSE ON" : "SOLO VER"}
          </button>

          <button
            type="button"
            onClick={() => setDirectKeyboard((v) => !v)}
            className={`px-2.5 py-1 border font-mono text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1 ${
              directKeyboard
                ? "bg-[#ccff00] text-[#0a0a0c] border-[#ccff00]"
                : "bg-[#16161c] text-[#a1a1aa] border-[#343440]"
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            {directKeyboard ? "TECLADO DIRECTO" : "TECLADO OFF"}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 bg-[#b91c1c] text-white font-mono text-[10px] font-bold uppercase hover:bg-[#991b1b] cursor-pointer inline-flex items-center gap-1"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            SALIR (Shift+Esc)
          </button>
        </div>
      </header>

      {/* Warning banner if client paused remote control */}
      {!controlEnabledByClient && (
        <div className="bg-[#9a3412] text-white px-4 py-2 font-mono text-xs flex items-center justify-center gap-2">
          <ShieldAlert className="w-4 h-4" />
          El cliente pausó temporalmente el control remoto de mouse/teclado desde su ventana. Modo solo lectura.
        </div>
      )}

      {/* Main Fullscreen Desktop Viewport (Tight 1:1 Image Wrapper for Exact Coordinates) */}
      <div
        onWheel={handleWheel}
        className="flex-1 min-h-0 w-full flex items-center justify-center bg-black p-1 overflow-hidden"
      >
        {frameSrc ? (
          <div
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleRightClick}
            className={`relative inline-flex items-center justify-center max-w-full max-h-full ${
              controlActive && controlEnabledByClient ? "cursor-crosshair" : "cursor-default"
            }`}
          >
            <img
              ref={imgRef}
              src={frameSrc}
              alt={`Escritorio remoto pantalla completa de ${hostname}`}
              draggable={false}
              className="max-w-full max-h-[calc(100vh-52px)] w-auto h-auto object-contain block pointer-events-none"
            />
            {clickPing && (
              <span
                style={{ left: `${clickPing.x}%`, top: `${clickPing.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 border-2 border-[#ff5500] bg-[#ccff00]/30 pointer-events-none"
              />
            )}
          </div>
        ) : (
          <div className="text-center font-mono text-xs text-[#a1a1aa] space-y-2">
            <Maximize2 className="w-8 h-8 text-[#ff5500] mx-auto animate-pulse" />
            <p>Sincronizando fotograma en vivo del equipo remoto...</p>
          </div>
        )}
      </div>
    </div>
  );
}
