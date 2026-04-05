/**
 * YouTube Do-Along Pauser v2 — Background Service Worker
 *
 * WebSocket IPC to the desktop key-watcher.
 * Pauses YouTube while typing; resumes only after a configurable quiet period
 * AND the user has returned to a focused YouTube tab.
 *
 * Enhancements over v1:
 *  - Stats tracking (pause count, typing duration)
 *  - Enable/disable toggle (persisted in chrome.storage.local)
 *  - Configurable QUIET_MS via popup slider
 *  - Badge text showing pause count
 *  - Connection uptime tracking
 */

const WS_URL = "ws://127.0.0.1:8765";
const RECONNECT_MS = 2000;
let QUIET_MS = 1600;          // default; overridden by storage
const FOCUS_RETRY_MS = 100;
const FOCUS_RETRIES = 5;
const TYPING_STALE_MS = 2500; // typing older than this → considered idle

const YOUTUBE_MATCH = [
  "*://www.youtube.com/*",
  "*://youtube.com/*",
  "*://m.youtube.com/*",
  "*://music.youtube.com/*",
];
const SESSION_QUIET_UNTIL = "doAlongQuietUntil";
const SESSION_LAST_TYPING = "doAlongLastTyping";

let socket = null;
let reconnectTimer = null;

let lastTypingAt = 0;
let quietTimer = null;
let resumePending = false;
let extensionEnabled = true;

// Stats
let pauseCount = 0;
let cumulativeTypingMs = 0;
let typingBurstStart = 0;
let connectedSince = 0;

/* ── Helpers ── */

function isYoutubeUrl(url) {
  if (!url) return false;
  try {
    const h = new URL(url).hostname;
    return (
      h === "www.youtube.com" ||
      h === "youtube.com" ||
      h === "m.youtube.com" ||
      h === "music.youtube.com"
    );
  } catch {
    return false;
  }
}

function typingQuiet() {
  if (lastTypingAt === 0) return false;
  return Date.now() - lastTypingAt >= QUIET_MS;
}

function isCurrentlyTyping() {
  return lastTypingAt > 0 && Date.now() - lastTypingAt < TYPING_STALE_MS;
}

function updateBadge() {
  const text = pauseCount > 0 ? String(pauseCount) : "";
  chrome.action.setBadgeText({ text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: "#10b981" }).catch(() => {});
}

/* ── Quiet schedule ── */

function clearQuietSchedule() {
  if (quietTimer) {
    clearTimeout(quietTimer);
    quietTimer = null;
  }
}

function onQuietPeriodEnded() {
  quietTimer = null;

  // Close typing burst tracking
  if (typingBurstStart > 0) {
    cumulativeTypingMs += Date.now() - typingBurstStart;
    typingBurstStart = 0;
  }

  resumePending = true;
  chrome.storage.session.remove([SESSION_QUIET_UNTIL]).catch(() => {});
  attemptResumeFromFocusedWindow();
}

function scheduleQuietDeadline() {
  clearQuietSchedule();
  const quietUntil = Date.now() + QUIET_MS;
  chrome.storage.session
    .set({
      [SESSION_QUIET_UNTIL]: quietUntil,
      [SESSION_LAST_TYPING]: lastTypingAt,
    })
    .catch(() => {});
  quietTimer = setTimeout(onQuietPeriodEnded, QUIET_MS);
}

function restoreQuietScheduleFromSession() {
  chrome.storage.session.get([SESSION_QUIET_UNTIL, SESSION_LAST_TYPING], (data) => {
    if (typeof data[SESSION_LAST_TYPING] === "number" && data[SESSION_LAST_TYPING] > 0) {
      lastTypingAt = data[SESSION_LAST_TYPING];
    }
    const until = data[SESSION_QUIET_UNTIL];
    if (typeof until !== "number") return;
    const remaining = until - Date.now();
    if (remaining > 0) {
      quietTimer = setTimeout(onQuietPeriodEnded, remaining);
    } else if (lastTypingAt > 0) {
      resumePending = true;
      attemptResumeFromFocusedWindow();
    }
  });
}

/* ── Broadcast / Resume ── */

function broadcastToYouTube(message) {
  chrome.tabs.query({ url: YOUTUBE_MATCH }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}

function sendResumeToTab(tabId) {
  chrome.tabs.sendMessage(tabId, { type: "RESUME_IF_EXTENSION_PAUSED" }).catch(() => {});
}

function tryResumeIfEligibleYoutubeTab(tabId, focusAttempt = 0) {
  if (!resumePending || !typingQuiet()) return;
  chrome.tabs.get(tabId, (tab) => {
    if (chrome.runtime.lastError || !tab?.url || !isYoutubeUrl(tab.url)) return;
    chrome.windows.get(tab.windowId, (win) => {
      if (chrome.runtime.lastError) return;
      if (!win.focused && focusAttempt < FOCUS_RETRIES) {
        setTimeout(() => tryResumeIfEligibleYoutubeTab(tabId, focusAttempt + 1), FOCUS_RETRY_MS);
        return;
      }
      if (!win.focused) return;
      sendResumeToTab(tabId);
      resumePending = false;
      lastTypingAt = 0;
      chrome.storage.session.remove([SESSION_QUIET_UNTIL, SESSION_LAST_TYPING]).catch(() => {});
    });
  });
}

function attemptResumeFromFocusedWindow() {
  chrome.windows.getLastFocused({ populate: true }, (win) => {
    if (chrome.runtime.lastError || !win?.focused) return;
    const tab = win.tabs?.find((t) => t.active);
    if (!tab?.id) return;
    tryResumeIfEligibleYoutubeTab(tab.id);
  });
}

/* ── Core typing handler ── */

function onDesktopTypingPulse() {
  if (!extensionEnabled) return;

  const now = Date.now();
  const wasIdle = !isCurrentlyTyping();
  lastTypingAt = now;
  resumePending = false;

  // Start tracking typing burst
  if (wasIdle) {
    typingBurstStart = now;
    pauseCount++;
    updateBadge();
  }

  scheduleQuietDeadline();
  broadcastToYouTube({ type: "TYPING_PULSE" });
}

/* ── WebSocket ── */

function connect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket && (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN)) {
    return;
  }
  try {
    socket = new WebSocket(WS_URL);
  } catch {
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    console.info("[do-along] ✓ connected to desktop watcher");
    connectedSince = Date.now();
  };

  socket.onmessage = (ev) => {
    try {
      const data = JSON.parse(ev.data);
      if (data.type === "typing") {
        onDesktopTypingPulse();
      }
    } catch {
      /* ignore malformed */
    }
  };

  socket.onerror = () => {
    socket?.close();
  };

  socket.onclose = () => {
    socket = null;
    connectedSince = 0;
    scheduleReconnect();
  };
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_MS);
}

/* ── Keep-alive alarm (MV3 service worker sleep) ── */

function ensureKeepAliveAlarm() {
  chrome.alarms.get("do-along-ws", (a) => {
    if (!a) {
      chrome.alarms.create("do-along-ws", { periodInMinutes: 1 });
    }
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "do-along-ws" && (!socket || socket.readyState !== WebSocket.OPEN)) {
    connect();
  }
});

/* ── Tab / window events for resume ── */

chrome.tabs.onActivated.addListener((activeInfo) => {
  tryResumeIfEligibleYoutubeTab(activeInfo.tabId);
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  chrome.tabs.query({ active: true, windowId }, (tabs) => {
    const t = tabs[0];
    if (t?.id) tryResumeIfEligibleYoutubeTab(t.id);
  });
});

/* ── Boot ── */

function loadSettings() {
  chrome.storage.local.get(["doAlongEnabled", "doAlongQuietMs"], (data) => {
    if (typeof data.doAlongEnabled === "boolean") extensionEnabled = data.doAlongEnabled;
    if (typeof data.doAlongQuietMs === "number") QUIET_MS = data.doAlongQuietMs;
  });
}

function boot() {
  loadSettings();
  restoreQuietScheduleFromSession();
  ensureKeepAliveAlarm();
  connect();
}

chrome.runtime.onInstalled.addListener(boot);
chrome.runtime.onStartup.addListener(boot);
boot();

/* ── Message API (popup + content scripts) ── */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg?.type) return;

  switch (msg.type) {
    case "GET_WS_STATUS":
      sendResponse({
        connected: Boolean(socket && socket.readyState === WebSocket.OPEN),
        url: WS_URL,
      });
      return true;

    case "GET_STATS": {
      let typingMs = cumulativeTypingMs;
      if (typingBurstStart > 0) typingMs += Date.now() - typingBurstStart;
      sendResponse({
        pauseCount,
        typingMs,
        connectedSince: connectedSince || null,
        isTyping: isCurrentlyTyping(),
        enabled: extensionEnabled,
        quietMs: QUIET_MS,
      });
      return true;
    }

    case "SET_ENABLED":
      extensionEnabled = Boolean(msg.enabled);
      sendResponse({ ok: true });
      return true;

    case "SET_QUIET_MS":
      if (typeof msg.quietMs === "number" && msg.quietMs >= 500 && msg.quietMs <= 5000) {
        QUIET_MS = msg.quietMs;
      }
      sendResponse({ ok: true });
      return true;

    case "TAB_VISIBLE_FOR_RESUME":
      if (sender.tab?.id) tryResumeIfEligibleYoutubeTab(sender.tab.id);
      sendResponse({ ok: true });
      return true;
  }
});
