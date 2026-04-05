"""
YouTube Do-Along Pauser v2 — Desktop Watcher

Local WebSocket server that captures global keystrokes and forwards throttled
typing pulses to the Chrome extension.

Enhancements over v1:
  - Structured logging with ANSI colors and timestamps
  - Client connect/disconnect tracking with count
  - Health endpoint: responds to {"type":"ping"} with pong + stats
  - Configurable port via DOALONG_PORT env var
  - Graceful shutdown on Ctrl+C
"""

from __future__ import annotations

import asyncio
import json
import os
import signal
import sys
import time
from datetime import datetime
from threading import Lock, Thread

import websockets

# ── Port scanners cause noisy handshake errors; suppress them. ──
import logging
for _name in ("websockets", "websockets.server", "websockets.asyncio.server"):
    logging.getLogger(_name).setLevel(logging.CRITICAL)

from pynput import keyboard

# ── Configuration ──
HOST = "127.0.0.1"
PORT = int(os.environ.get("DOALONG_PORT", 8765))

THROTTLE_INTERVAL_S = 0.08   # min gap between WS payloads during burst
RECENT_KEY_S        = 0.35   # keypress less recent → idle
TICK_S              = 0.04   # async loop tick resolution

# ── ANSI colors ──
class C:
    RESET  = "\033[0m"
    BOLD   = "\033[1m"
    DIM    = "\033[2m"
    GREEN  = "\033[92m"
    CYAN   = "\033[96m"
    YELLOW = "\033[93m"
    RED    = "\033[91m"
    PURPLE = "\033[95m"

# ── State ──
_clients: set = set()
_last_key_mono: float = 0.0
_activity_lock = Lock()
_start_time = time.time()
_total_keystrokes = 0
_keystroke_lock = Lock()


def _now() -> float:
    return time.monotonic()


def _ts() -> str:
    return datetime.now().strftime("%H:%M:%S")


def _log(color: str, tag: str, msg: str) -> None:
    print(f"  {C.DIM}{_ts()}{C.RESET}  {color}{C.BOLD}[{tag}]{C.RESET}  {msg}")


def _mark_activity() -> None:
    global _last_key_mono, _total_keystrokes
    with _activity_lock:
        _last_key_mono = _now()
    with _keystroke_lock:
        _total_keystrokes += 1


async def _handle_client(websocket) -> None:
    """Register client, handle ping/pong health checks, wait for close."""
    _clients.add(websocket)
    _log(C.GREEN, "CONNECT", f"Client connected  ({len(_clients)} active)")

    try:
        async for raw in websocket:
            try:
                data = json.loads(raw)
                if data.get("type") == "ping":
                    with _keystroke_lock:
                        keys = _total_keystrokes
                    pong = json.dumps({
                        "type": "pong",
                        "clients": len(_clients),
                        "uptime": round(time.time() - _start_time, 1),
                        "keystrokes": keys,
                    })
                    await websocket.send(pong)
            except (json.JSONDecodeError, TypeError):
                pass
    except websockets.ConnectionClosed:
        pass
    finally:
        _clients.discard(websocket)
        _log(C.YELLOW, "DISCONNECT", f"Client disconnected  ({len(_clients)} active)")


async def _broadcast_typing() -> None:
    if not _clients:
        return
    payload = json.dumps({"type": "typing", "t": time.time()})
    stale = []
    for ws in list(_clients):
        try:
            await ws.send(payload)
        except Exception:
            stale.append(ws)
    for ws in stale:
        _clients.discard(ws)


async def _activity_pump() -> None:
    """While keys were recently pressed, send throttled typing messages."""
    last_send = 0.0
    was_typing = False
    while True:
        await asyncio.sleep(TICK_S)
        with _activity_lock:
            recent = _now() - _last_key_mono < RECENT_KEY_S

        if recent and not was_typing:
            _log(C.PURPLE, "TYPING", "Keystroke burst started → pausing video")
            was_typing = True
        elif not recent and was_typing:
            _log(C.CYAN, "IDLE", "Typing stopped → waiting for focus return")
            was_typing = False

        if not recent:
            continue
        t = _now()
        if t - last_send < THROTTLE_INTERVAL_S:
            continue
        last_send = t
        await _broadcast_typing()


async def _run_server() -> None:
    asyncio.create_task(_activity_pump())
    async with websockets.serve(_handle_client, HOST, PORT, ping_interval=20, ping_timeout=20):
        print()
        print(f"  {C.GREEN}{C.BOLD}╔══════════════════════════════════════════════════╗{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}║{C.RESET}  {C.BOLD}YouTube Do-Along Pauser{C.RESET} · Desktop Watcher v2   {C.GREEN}{C.BOLD}║{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}╠══════════════════════════════════════════════════╣{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}║{C.RESET}  WebSocket  →  {C.CYAN}ws://{HOST}:{PORT}{C.RESET}               {C.GREEN}{C.BOLD}║{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}║{C.RESET}  Status     →  {C.GREEN}Listening for connections{C.RESET}       {C.GREEN}{C.BOLD}║{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}║{C.RESET}  Stop       →  {C.DIM}Ctrl+C{C.RESET}                          {C.GREEN}{C.BOLD}║{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}╚══════════════════════════════════════════════════╝{C.RESET}")
        print()
        await asyncio.Future()  # run forever


def _on_press(_key: keyboard.Key | keyboard.KeyCode) -> None:
    _mark_activity()


def _keyboard_listener_thread() -> None:
    with keyboard.Listener(on_press=_on_press) as listener:
        listener.join()


def main() -> None:
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    Thread(target=_keyboard_listener_thread, daemon=True).start()

    # Graceful shutdown
    def _shutdown(sig, frame):
        print(f"\n  {C.YELLOW}{C.BOLD}[SHUTDOWN]{C.RESET}  Closing {len(_clients)} client(s)…")
        for ws in list(_clients):
            try:
                loop.call_soon_threadsafe(asyncio.ensure_future, ws.close())
            except Exception:
                pass
        with _keystroke_lock:
            keys = _total_keystrokes
        uptime = round(time.time() - _start_time, 1)
        print(f"  {C.DIM}Session: {uptime}s uptime, {keys} keystrokes captured{C.RESET}")
        print(f"  {C.GREEN}{C.BOLD}[DONE]{C.RESET}  Goodbye! 👋\n")
        sys.exit(0)

    signal.signal(signal.SIGINT, _shutdown)

    try:
        loop.run_until_complete(_run_server())
    except KeyboardInterrupt:
        _shutdown(None, None)


if __name__ == "__main__":
    main()
