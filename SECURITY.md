# Security Policy

## Supported Versions

| Version | Supported          |
|:--------|:-------------------|
| 2.0.x   | ✅ Actively supported |
| 1.0.x   | ❌ No longer supported |

## Architecture Security Model

YouTube Do-Along Pauser is designed with a **privacy-first, local-only** architecture:

```
┌──────────────────────────────────────────────────────────┐
│                    YOUR MACHINE ONLY                     │
│                                                          │
│   ┌──────────────┐    ws://127.0.0.1    ┌────────────┐  │
│   │ Python Watcher├───────────────────►│  Chrome     │  │
│   │ (pynput)      │    localhost only    │  Extension  │  │
│   └──────────────┘                      └────────────┘  │
│                                                          │
│   ❌ No internet access                                  │
│   ❌ No external API calls                               │
│   ❌ No data collection or telemetry                     │
│   ❌ No cloud storage                                    │
│   ❌ No user tracking                                    │
└──────────────────────────────────────────────────────────┘
```

### Key Security Properties

| Property | Implementation |
|:---------|:---------------|
| **Network Scope** | All IPC is bound to `127.0.0.1` — no external network access |
| **Data Transmitted** | Only `{"type":"typing","t":<timestamp>}` — no keystrokes, no content, no PII |
| **Keystroke Privacy** | `pynput` detects key *events* only; actual characters are **never captured, logged, or transmitted** |
| **Extension Permissions** | Minimal: `tabs`, `windows`, `storage`, `alarms` — no `<all_urls>`, no `webRequest` |
| **Host Permissions** | Restricted to `*://127.0.0.1/*` only |
| **Content Script Scope** | Injected only into YouTube domains (`youtube.com`, `music.youtube.com`) |
| **Storage** | `chrome.storage.local` for preferences (enabled state, delay) — never synced externally |

## Potential Risks & Mitigations

### 1. Local WebSocket Server Exposure

**Risk:** The WebSocket server on port `8765` is accessible to any local process.

**Mitigation:**
- Server binds to `127.0.0.1` (not `0.0.0.0`), so it's inaccessible from other machines on the network.
- The protocol only accepts `{"type":"typing"}` messages — no commands or data exfiltration possible.
- Consider running behind a local firewall rule if operating in a multi-user environment.

### 2. Global Keyboard Listener

**Risk:** `pynput` captures all key-down events system-wide.

**Mitigation:**
- The listener only calls `_mark_activity()` — it records a **timestamp**, never the key value.
- No keylogging functionality exists in the codebase.
- Source code is fully open for audit.

### 3. Elevated Privileges

**Risk:** On some Windows configurations, `pynput` requires Administrator access.

**Mitigation:**
- Run with the minimum required privilege level.
- The application does not modify system files, registry, or other processes.
- Elevated access is only needed for the global key hook — no other system modifications occur.

## Reporting a Vulnerability

If you discover a security vulnerability in this project, please report it responsibly:

1. **Email:** Open a private security advisory via [GitHub Security Advisories](https://github.com/indoreshivam2006/Youtube-Do-Along-Pauser/security/advisories/new)
2. **Do NOT** open a public issue for security vulnerabilities
3. Include:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

### Response Timeline

| Action | Timeframe |
|:-------|:----------|
| Acknowledgment | Within 48 hours |
| Initial assessment | Within 1 week |
| Patch release | Within 2 weeks of confirmation |

## Security Best Practices for Users

1. **Verify the source** — Only install from the official repository
2. **Review permissions** — Check the `manifest.json` before loading the extension
3. **Keep updated** — Use the latest version for security patches
4. **Firewall** — Ensure port `8765` (or your custom port) is not exposed externally
5. **Process isolation** — Run the Python watcher in its own terminal, not as a system service

---

<p align="center">
  <sub>This project takes your privacy seriously. No data ever leaves your machine.</sub>
</p>
