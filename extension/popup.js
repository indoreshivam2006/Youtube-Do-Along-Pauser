/* ── Do-Along Pauser · Popup Controller ── */

const $ = (id) => document.getElementById(id);

const statusDot   = $("status-dot");
const statusText  = $("status-text");
const statusUrl   = $("status-url");
const statPauses  = $("stat-pauses");
const statTyping  = $("stat-typing");
const statUptime  = $("stat-uptime");
const chkEnabled  = $("chk-enabled");
const sliderQuiet = $("slider-quiet");
const quietVal    = $("quiet-val");
const typingLabel = $("typing-label");
const waveformBars = document.querySelectorAll("#waveform .bar");

/* ── Helpers ── */
function fmtDuration(ms) {
  if (!ms || ms <= 0) return "—";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

function fmtTyping(ms) {
  if (!ms || ms <= 0) return "0s";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${s % 60}s`;
}

/* ── Load persisted settings ── */
chrome.storage.local.get(["doAlongEnabled", "doAlongQuietMs"], (data) => {
  const enabled = data.doAlongEnabled !== false; // default true
  chkEnabled.checked = enabled;
  if (typeof data.doAlongQuietMs === "number") {
    sliderQuiet.value = data.doAlongQuietMs;
    quietVal.textContent = (data.doAlongQuietMs / 1000).toFixed(1) + "s";
  }
});

/* ── Toggle handler ── */
chkEnabled.addEventListener("change", () => {
  const val = chkEnabled.checked;
  chrome.storage.local.set({ doAlongEnabled: val });
  chrome.runtime.sendMessage({ type: "SET_ENABLED", enabled: val }).catch(() => {});
});

/* ── Slider handler ── */
sliderQuiet.addEventListener("input", () => {
  const ms = parseInt(sliderQuiet.value, 10);
  quietVal.textContent = (ms / 1000).toFixed(1) + "s";
  chrome.storage.local.set({ doAlongQuietMs: ms });
  chrome.runtime.sendMessage({ type: "SET_QUIET_MS", quietMs: ms }).catch(() => {});
});

/* ── Status polling ── */
function updateStatus() {
  chrome.runtime.sendMessage({ type: "GET_WS_STATUS" }, (r) => {
    if (chrome.runtime.lastError || !r) {
      statusDot.className = "status-dot bad";
      statusText.textContent = "Background unreachable";
      return;
    }
    if (r.connected) {
      statusDot.className = "status-dot ok";
      statusText.textContent = "Connected to desktop watcher";
    } else {
      statusDot.className = "status-dot bad";
      statusText.textContent = "Disconnected — run start-watcher.bat";
    }
    if (r.url) statusUrl.textContent = r.url;
  });
}

function updateStats() {
  chrome.runtime.sendMessage({ type: "GET_STATS" }, (r) => {
    if (chrome.runtime.lastError || !r) return;

    statPauses.textContent = r.pauseCount ?? 0;
    statTyping.textContent = fmtTyping(r.typingMs ?? 0);

    if (r.connectedSince) {
      statUptime.textContent = fmtDuration(Date.now() - r.connectedSince);
    } else {
      statUptime.textContent = "—";
    }

    // Typing waveform
    const isTyping = r.isTyping;
    typingLabel.textContent = isTyping ? "Typing detected…" : "Idle";
    typingLabel.className = "typing-label" + (isTyping ? " active" : "");
    waveformBars.forEach((bar) => {
      bar.classList.toggle("active", isTyping);
    });
  });
}

/* Initial + polling */
updateStatus();
updateStats();
setInterval(updateStatus, 2000);
setInterval(updateStats, 500);
