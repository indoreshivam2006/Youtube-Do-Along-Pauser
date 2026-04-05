<p align="center">
  <img src="extension/icons/icon128.png" alt="Do-Along Pauser Logo" width="80" />
</p>

<h1 align="center">YouTube Do-Along Pauser</h1>

<p align="center">
  <strong>Type in your IDE. YouTube pauses. Stop typing. YouTube resumes.</strong><br/>
  <em>The missing link between coding tutorials and actually coding.</em>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0.0-10b981?style=for-the-badge&labelColor=0a0a12" alt="Version" />
  <img src="https://img.shields.io/badge/manifest-v3-8b5cf6?style=for-the-badge&labelColor=0a0a12" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/python-3.10+-3b82f6?style=for-the-badge&logo=python&logoColor=white&labelColor=0a0a12" alt="Python" />
  <img src="https://img.shields.io/badge/chrome-extension-f59e0b?style=for-the-badge&logo=googlechrome&logoColor=white&labelColor=0a0a12" alt="Chrome Extension" />
  <img src="https://img.shields.io/badge/IPC-WebSocket-06b6d4?style=for-the-badge&labelColor=0a0a12" alt="WebSocket" />
  <img src="https://img.shields.io/badge/privacy-100%25_local-10b981?style=for-the-badge&labelColor=0a0a12" alt="100% Local" />
</p>

---

## 📌 The Problem

You're watching a coding tutorial on YouTube. The instructor writes a line of code, so you switch to your IDE and type it out — but the video keeps playing. You miss the next step, rewind, lose your place, get frustrated. Repeat 50 times per video.

**Do-Along Pauser fixes this permanently.** It detects when you're typing in *any* application outside Chrome and instantly pauses the YouTube video. When you stop typing and switch back, it resumes right where you left off.

Zero configuration. Zero distractions. Zero missed steps.

---

## ✨ Features

<table>
<tr>
<td width="50%">

### 🎯 Core
- **Smart Pause/Resume** — Pauses only when typing is detected outside Chrome
- **Focus-Aware Resume** — Resumes only when you return to a focused YouTube tab
- **Multi-Tab Support** — Works across all open YouTube tabs simultaneously
- **YouTube Music** — Full support for `music.youtube.com`

</td>
<td width="50%">

### 🎨 User Experience
- **Toast Notifications** — Glassmorphism overlays on YouTube player
- **Typing Indicator** — Animated pulse dot while video is paused
- **Live Stats Dashboard** — Pause count, typing time, connection uptime
- **Badge Counter** — Pause count on the extension icon

</td>
</tr>
<tr>
<td>

### ⚙️ Control
- **Enable/Disable Toggle** — Turn off without uninstalling
- **Adjustable Resume Delay** — 0.5s to 5.0s via slider
- **Configurable Port** — Set via environment variable
- **Session Persistence** — Survives service worker sleep (MV3)

</td>
<td>

### 🔒 Privacy & Performance
- **100% Local** — All communication over `127.0.0.1`
- **No Data Collection** — Zero telemetry, zero external requests
- **Lightweight** — <10KB extension, ~4KB Python server
- **Low Latency** — Sub-100ms pause response time

</td>
</tr>
</table>

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph desktop ["🖥️ Desktop · Python"]
    KB["⌨️ Global Key Listener\n(pynput)"]
    TH["⚡ Throttle Pump\n(asyncio @ 40ms tick)"]
    WS["🔌 WebSocket Server\n(127.0.0.1:8765)"]
    KB --> TH --> WS
  end

  subgraph browser ["🌐 Chrome Extension · Manifest V3"]
    BG["⚙️ Service Worker\n(background.js)"]
    CS["📺 Content Script\n(content-youtube.js)"]
    V["▶️ HTML5 Video"]
    T["💬 Toast Overlay"]
    WS -->|"ws:// JSON"| BG
    BG -->|"chrome.tabs.sendMessage"| CS
    CS --> V
    CS --> T
  end

  style desktop fill:#0d1117,stroke:#10b981,color:#e4e4ef
  style browser fill:#0d1117,stroke:#8b5cf6,color:#e4e4ef
```

### Debounce & Throttle Strategy

| Layer | Mechanism | Default | Purpose |
|:------|:----------|:--------|:--------|
| **Desktop** | `THROTTLE_INTERVAL_S` + recent-key window | 80ms / 350ms | Limit outbound WS messages during key repeat bursts |
| **Background** | `QUIET_MS` (trailing debounce) | 1600ms | Wait after typing stops before allowing resume |
| **Content Script** | `PAUSE_THROTTLE_MS` | 400ms | Prevent redundant `video.pause()` calls |
| **Background** | Focus + active-tab gate | — | Resume only when a YouTube tab is active & focused |

---

## 🚀 Quick Start

### Prerequisites

| Requirement | Version |
|:------------|:--------|
| Python | 3.10+ |
| pip packages | `pynput`, `websockets` |
| Browser | Chrome / Chromium-based (Edge, Brave, etc.) |
| OS | Windows 10/11 (macOS/Linux also supported via pynput) |

### Step 1 — Start the Desktop Watcher

**Option A** — Double-click `start-watcher.bat` in the repo root.

**Option B** — Terminal:
```powershell
cd desktop-watcher
pip install -r requirements.txt
python -u main.py
```

You'll see the startup banner:
```
  ╔══════════════════════════════════════════════════╗
  ║  YouTube Do-Along Pauser · Desktop Watcher v2   ║
  ╠══════════════════════════════════════════════════╣
  ║  WebSocket  →  ws://127.0.0.1:8765              ║
  ║  Status     →  Listening for connections         ║
  ║  Stop       →  Ctrl+C                           ║
  ╚══════════════════════════════════════════════════╝
```

### Step 2 — Install the Chrome Extension

1. Navigate to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** → select the `extension/` folder
4. Pin the extension for easy access to the dashboard

### Step 3 — Use It

1. Open a **YouTube video** and start playback
2. Switch to **any other window** (VS Code, terminal, Notepad, etc.)
3. **Start typing** — the video pauses instantly with a toast notification
4. **Stop typing** and switch back to Chrome — the video resumes automatically

---

## ⚙️ Configuration

### Extension Popup Controls

| Control | Default | Range | Description |
|:--------|:--------|:------|:------------|
| **Enabled** | ✅ On | On / Off | Master toggle — disable without uninstalling |
| **Resume Delay** | 1.6s | 0.5s – 5.0s | Quiet period after typing stops before auto-resume |

### Environment Variables

| Variable | Default | Description |
|:---------|:--------|:------------|
| `DOALONG_PORT` | `8765` | WebSocket server port (useful if 8765 is taken) |

### Tuning Constants

<details>
<summary>Advanced — Desktop Watcher (<code>main.py</code>)</summary>

| Constant | Default | Description |
|:---------|:--------|:------------|
| `THROTTLE_INTERVAL_S` | `0.08` | Min gap between WS payloads during continuous typing |
| `RECENT_KEY_S` | `0.35` | How recent a keypress must be to count as "still typing" |
| `TICK_S` | `0.04` | Async loop tick interval for responsiveness |

</details>

<details>
<summary>Advanced — Extension (<code>background.js</code> / <code>content-youtube.js</code>)</summary>

| Constant | Default | Description |
|:---------|:--------|:------------|
| `RECONNECT_MS` | `2000` | WebSocket reconnect interval |
| `FOCUS_RETRY_MS` | `100` | Retry interval for focus detection |
| `FOCUS_RETRIES` | `5` | Max retries for focus detection |
| `PAUSE_THROTTLE_MS` | `400` | Min gap between `video.pause()` calls |
| `TOAST_DURATION_MS` | `2200` | How long toast notifications stay visible |

</details>

---

## 📁 Project Structure

```
youtube-do-along-pauser/
│
├── 📄 README.md                    # You are here
├── 🚀 start-watcher.bat            # One-click launcher (Windows)
│
├── 🖥️  desktop-watcher/
│   ├── main.py                     # WebSocket server + global keyboard listener
│   └── requirements.txt            # Python dependencies (pynput, websockets)
│
└── 🌐 extension/
    ├── manifest.json               # Chrome Manifest V3 configuration
    ├── background.js               # Service worker — WS client, stats, IPC hub
    ├── content-youtube.js           # Content script — pause/resume, toast overlays
    ├── popup.html                   # Dashboard UI structure
    ├── popup.css                    # Glassmorphism dark theme styles
    ├── popup.js                     # Live stats polling + control handlers
    └── icons/
        └── icon128.png             # Extension icon
```

---

## 🔧 Troubleshooting

<details>
<summary><strong>❌ Keys not detected</strong></summary>

**Cause:** `pynput` requires elevated access on some Windows configurations.

**Fix:** Run the terminal (or `start-watcher.bat`) as **Administrator**.

</details>

<details>
<summary><strong>❌ "Disconnected" in popup</strong></summary>

**Cause:** The Python watcher isn't running, or a firewall is blocking the local port.

**Fix:**
1. Ensure `python -u main.py` is running and showing the startup banner
2. Check that no firewall rule blocks `127.0.0.1:8765`
3. Try a different port: `set DOALONG_PORT=9000` then restart

</details>

<details>
<summary><strong>❌ Video doesn't resume when switching back</strong></summary>

**Cause:** Resume requires Chrome to be the **focused window** with a **YouTube tab active**.

**Fix:**
1. Click directly on the YouTube tab (not just the Chrome window)
2. Increase the resume delay slider if you're alt-tabbing quickly
3. Ensure the extension is enabled (check the toggle in the popup)

</details>

<details>
<summary><strong>❌ Port already in use</strong></summary>

**Cause:** Another process is using port 8765.

**Fix:** Set a custom port:
```powershell
$env:DOALONG_PORT = "9000"
python -u main.py
```

</details>

<details>
<summary><strong>❌ Extension not working after update</strong></summary>

**Fix:** Go to `chrome://extensions`, find "YouTube Do-Along Pauser", click the **reload** button (↻), then refresh your YouTube tabs.

</details>

---

## 🛠️ Tech Stack

| Component | Technology | Role |
|:----------|:-----------|:-----|
| Key Capture | [pynput](https://pypi.org/project/pynput/) | Global keyboard listener (cross-platform) |
| IPC Server | [websockets](https://pypi.org/project/websockets/) | Async WebSocket server on localhost |
| Extension Runtime | Chrome Manifest V3 | Service worker + content scripts |
| Session Persistence | `chrome.storage.session` | Survive MV3 service worker sleep cycles |
| Settings Persistence | `chrome.storage.local` | User preferences (enabled state, quiet delay) |
| Keep-Alive | `chrome.alarms` | Periodic WebSocket reconnection |

---

## 🤝 Contributing

1. **Fork** the repository
2. **Create** a feature branch (`git checkout -b feat/amazing-feature`)
3. **Commit** your changes (`git commit -m 'Add amazing feature'`)
4. **Push** to the branch (`git push origin feat/amazing-feature`)
5. **Open** a Pull Request

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.

---

<p align="center">
  <sub>Built with ❤️ for developers who learn by doing</sub><br/>
  <sub>Never miss a tutorial step again.</sub>
</p>
