/**
 * YouTube Do-Along Pauser v2 — Content Script
 *
 * Injected into YouTube pages. Handles:
 *  - Pausing video on typing pulse (throttled)
 *  - Resuming video when background signals quiet
 *  - Toast notification overlay (sleek floating banner)
 *  - Typing indicator dot on the video player
 */

const PAUSE_THROTTLE_MS = 400;
const TOAST_DURATION_MS = 2200;

let lastPauseAt = 0;
let pausedByExtension = false;
let toastEl = null;
let toastTimeout = null;
let indicatorEl = null;

/* ── Video targeting ── */

function getMainVideo() {
  // Prefer the player's video; fall back to any <video>
  return (
    document.querySelector("#movie_player video") ||
    document.querySelector("ytd-player video") ||
    document.querySelector("video")
  );
}

/* ── Toast overlay ── */

function ensureToast() {
  if (toastEl) return toastEl;
  toastEl = document.createElement("div");
  toastEl.id = "doalong-toast";
  Object.assign(toastEl.style, {
    position: "fixed",
    top: "20px",
    right: "20px",
    zIndex: "99999",
    padding: "10px 18px",
    borderRadius: "10px",
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
    fontSize: "13px",
    fontWeight: "600",
    color: "#fff",
    backdropFilter: "blur(16px) saturate(1.6)",
    WebkitBackdropFilter: "blur(16px) saturate(1.6)",
    background: "rgba(10, 10, 18, 0.75)",
    border: "1px solid rgba(255,255,255,0.1)",
    boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
    opacity: "0",
    transform: "translateY(-12px)",
    transition: "opacity 0.3s ease, transform 0.3s ease",
    pointerEvents: "none",
    display: "flex",
    alignItems: "center",
    gap: "8px",
  });
  document.body.appendChild(toastEl);
  return toastEl;
}

function showToast(icon, text, accentColor) {
  const el = ensureToast();
  el.innerHTML = `<span style="font-size:16px">${icon}</span> <span>${text}</span>`;
  el.style.borderColor = accentColor;
  el.style.boxShadow = `0 8px 32px rgba(0,0,0,0.4), 0 0 12px ${accentColor}40`;

  // Reset animation
  el.style.opacity = "0";
  el.style.transform = "translateY(-12px)";
  requestAnimationFrame(() => {
    el.style.opacity = "1";
    el.style.transform = "translateY(0)";
  });

  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-12px)";
  }, TOAST_DURATION_MS);
}

/* ── Typing indicator dot ── */

function ensureIndicator() {
  if (indicatorEl) return indicatorEl;
  indicatorEl = document.createElement("div");
  indicatorEl.id = "doalong-indicator";
  Object.assign(indicatorEl.style, {
    position: "fixed",
    bottom: "80px",
    right: "20px",
    zIndex: "99998",
    width: "12px",
    height: "12px",
    borderRadius: "50%",
    background: "#10b981",
    boxShadow: "0 0 8px rgba(16,185,129,0.5), 0 0 20px rgba(16,185,129,0.3)",
    opacity: "0",
    transition: "opacity 0.3s",
    pointerEvents: "none",
  });

  // Pulse animation
  const style = document.createElement("style");
  style.textContent = `
    @keyframes doalong-pulse {
      0%, 100% { transform: scale(1); opacity: 0.9; }
      50% { transform: scale(1.4); opacity: 0.5; }
    }
    #doalong-indicator.active {
      opacity: 1 !important;
      animation: doalong-pulse 1.2s ease-in-out infinite;
    }
  `;
  document.head.appendChild(style);
  document.body.appendChild(indicatorEl);
  return indicatorEl;
}

function setIndicator(active) {
  const el = ensureIndicator();
  if (active) {
    el.classList.add("active");
  } else {
    el.classList.remove("active");
    el.style.opacity = "0";
  }
}

/* ── Pause / Resume ── */

function pauseVideo() {
  const video = getMainVideo();
  if (!video) return;
  if (!video.paused) {
    video.pause();
    pausedByExtension = true;
    showToast("⏸", "Paused — typing detected", "#f43f5e");
    setIndicator(true);
  }
}

function playVideo() {
  const video = getMainVideo();
  if (!video || !pausedByExtension) return;
  video.play().catch(() => {});
  pausedByExtension = false;
  showToast("▶️", "Resumed — welcome back!", "#10b981");
  setIndicator(false);
}

function onTypingPulse() {
  const now = performance.now();
  if (now - lastPauseAt >= PAUSE_THROTTLE_MS) {
    pauseVideo();
    lastPauseAt = now;
  }
}

/* ── Visibility / focus resume helpers ── */

function pingResumeCheck() {
  if (document.visibilityState !== "visible") return;
  chrome.runtime.sendMessage({ type: "TAB_VISIBLE_FOR_RESUME" }).catch(() => {});
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") pingResumeCheck();
});

window.addEventListener("focus", () => {
  pingResumeCheck();
});

/* ── Message listener ── */

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "TYPING_PULSE") {
    onTypingPulse();
    sendResponse({ ok: true });
  } else if (msg?.type === "RESUME_IF_EXTENSION_PAUSED") {
    playVideo();
    sendResponse({ ok: true });
  }
  return true;
});
