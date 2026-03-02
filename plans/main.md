# VSCode Chat Participant: Network Recorder for Demo Shell

## Overview

A VSCode chat participant that automates network call recording from a QA website using Playwright. The recorded fixtures are used to power a demo version of the site by intercepting and mocking all API calls.

**Invocation:** `@demo-recorder record <url> [--username=<user> --password=<pass>]`

---

## Goals

- Record all network requests/responses for a given page URL
- Optionally authenticate before navigating to the target URL
- Save recordings as structured fixture files for use in API mocking
- Surface progress and results inline in the VSCode chat panel

---

## Architecture

```
vscode-extension/
├── package.json                  # Extension manifest + chat participant registration
├── tsconfig.json
├── src/
│   ├── extension.ts              # Activates extension, registers chat participant
│   ├── participant.ts            # Chat message handler, parses intent + args
│   ├── recorder.ts               # Playwright orchestration + network interception
│   ├── auth.ts                   # Login flow handler (form-based auth)
│   ├── fileWriter.ts             # Serializes and writes fixture files to disk
│   └── types.ts                  # Shared TypeScript interfaces
├── fixtures/                     # Output directory for recorded network calls
│   └── <page-slug>-<timestamp>.json
└── .vscodeignore
```

---

## Implementation Plan

### Phase 1: Extension Scaffold

1. Initialize a VSCode extension project (`yo code` or manual setup)
2. Register a chat participant in `package.json`:
   ```json
   "chatParticipants": [{
     "id": "demo-recorder",
     "name": "demo-recorder",
     "description": "Records network calls from a QA page for demo mocking"
   }]
   ```
3. Activate the extension and bind the participant handler in `extension.ts`

### Phase 2: Chat Participant Handler (`participant.ts`)

Parse incoming chat messages to extract:

- **Target URL** (required) — the page to record
- **Login URL** (optional) — where to submit credentials; defaults to a configurable base URL
- **Username** (optional)
- **Password** (optional)

**Input formats to support:**

```
@demo-recorder record https://qa.example.com/dashboard
@demo-recorder record https://qa.example.com/dashboard --username=alice --password=secret
@demo-recorder record https://qa.example.com/dashboard --login-url=https://qa.example.com/login --username=alice --password=secret
```

Stream progress tokens back to the chat panel (e.g., "Launching browser…", "Authenticating…", "Recording network calls…", "Saved 34 requests to fixtures/dashboard-1234.json").

### Phase 3: Playwright Recorder (`recorder.ts`)

**Browser setup:**

- Use `playwright` (Chromium) in headed or headless mode (configurable via VSCode settings)
- Set a realistic `userAgent` to avoid bot detection
- Disable cache to ensure all requests are captured fresh

**Network interception:**

- Use `page.on('request', handler)` and `page.on('response', handler)` to capture:
  - Request: URL, method, headers, post body
  - Response: status code, headers, body (text/JSON)
- Filter out noise: browser extension requests, analytics, known CDN assets (configurable ignore list)
- Capture only XHR/Fetch calls by default; make static assets (JS, CSS, images) opt-in

**Page loading:**

- Navigate to URL with `page.goto(url, { waitUntil: 'networkidle' })`
- Wait for a configurable idle timeout (default: 2s after last network activity)
- Optionally trigger additional interactions (scroll, click) — future enhancement

**Recording lifecycle:**

```
1. Start intercepting requests (attach listeners before navigation)
2. Navigate to target URL
3. Wait for networkidle
4. Optional: wait an additional configurable dwell time (default 1s)
5. Stop collecting, close browser
6. Return collected fixtures
```

### Phase 4: Authentication Handler (`auth.ts`)

If credentials are provided:

1. Navigate to login URL
2. Wait for a login form to appear
3. Fill in username field (locate by common selectors: `input[type=email]`, `input[name=username]`, `#username`, etc.)
4. Fill in password field (`input[type=password]`)
5. Submit the form (`page.keyboard.press('Enter')` or click submit button)
6. Wait for successful redirect (navigation away from login URL, or configurable success URL pattern)
7. Proceed to the target URL with the authenticated session (cookies persist in Playwright context)

**Error handling:**

- Timeout on login form detection → report error in chat
- Login redirect loop detected → report authentication failure
- All errors surfaced as chat responses, not thrown exceptions

### Phase 5: File Writer (`fileWriter.ts`)

**Output format** (`fixtures/<slug>-<timestamp>.json`):

```json
{
  "recordedAt": "2025-01-15T10:30:00.000Z",
  "targetUrl": "https://qa.example.com/dashboard",
  "requests": [
    {
      "url": "https://api.example.com/v1/user/profile",
      "method": "GET",
      "requestHeaders": { "Authorization": "Bearer ..." },
      "requestBody": null,
      "responseStatus": 200,
      "responseHeaders": { "Content-Type": "application/json" },
      "responseBody": { "id": 1, "name": "Alice" }
    },
    {
      "url": "https://api.example.com/v1/dashboard/stats",
      "method": "POST",
      "requestHeaders": {},
      "requestBody": { "range": "30d" },
      "responseStatus": 200,
      "responseHeaders": {},
      "responseBody": { "visits": 4200, "conversions": 180 }
    }
  ]
}
```

- Slug is derived from the URL pathname (e.g., `/dashboard` → `dashboard`)
- `responseBody` is parsed as JSON when `Content-Type: application/json`, otherwise stored as a string
- Sensitive headers (Authorization, Cookie, Set-Cookie) are preserved by default but can be stripped via a VSCode setting `demoRecorder.stripSensitiveHeaders`
- File is written to the workspace root under `fixtures/` or a path configured via `demoRecorder.outputDir`

---

## VSCode Extension Settings

| Setting                              | Default    | Description                                                          |
| ------------------------------------ | ---------- | -------------------------------------------------------------------- |
| `demoRecorder.outputDir`             | `fixtures` | Directory (relative to workspace root) where fixture files are saved |
| `demoRecorder.headless`              | `true`     | Run Playwright in headless mode                                      |
| `demoRecorder.networkIdleTimeout`    | `2000`     | Ms to wait after last network activity before stopping recording     |
| `demoRecorder.stripSensitiveHeaders` | `false`    | Strip Authorization/Cookie headers from saved fixtures               |
| `demoRecorder.ignoredUrlPatterns`    | `[]`       | Array of glob/regex patterns for URLs to exclude from recording      |
| `demoRecorder.captureStaticAssets`   | `false`    | Include JS/CSS/image requests in fixtures                            |

---

## Data Flow Diagram

```
User types in chat:
  @demo-recorder record https://qa.example.com/orders --username=alice --password=secret
        │
        ▼
participant.ts: parse args → { url, username, password }
        │
        ├─ if credentials → auth.ts: launch browser, navigate to login, fill + submit form
        │
        ▼
recorder.ts: attach request/response listeners → navigate to target URL → wait for idle
        │
        ▼
fileWriter.ts: serialize fixture JSON → write to fixtures/orders-<timestamp>.json
        │
        ▼
participant.ts: stream result back to chat panel
  "✓ Recorded 42 requests. Saved to fixtures/orders-1737000600.json"
```

---

## Dependencies

| Package         | Purpose                                     |
| --------------- | ------------------------------------------- |
| `playwright`    | Browser automation and network interception |
| `@types/vscode` | VSCode extension API types                  |
| `typescript`    | Language tooling                            |

No runtime dependencies beyond Playwright and the VSCode API.

---

## Open Questions / Future Enhancements

- **Multiple pages in one session:** Allow recording several URLs in a single authenticated browser session without re-logging in each time
- **Diff mode:** Compare a new recording against an existing fixture and highlight changes
- **Redaction rules:** Configurable field-level redaction for PII in response bodies (e.g., mask all `email` fields)
- **Mock server integration:** Auto-generate a local Express/MSW mock server from the recorded fixtures
- **Selective re-recording:** Re-record only specific endpoints from an existing fixture file
- **Cookie/token injection:** Support passing a session cookie or Bearer token directly instead of form-based login
