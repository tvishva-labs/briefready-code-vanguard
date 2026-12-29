# BriefReady

> **"Don't guess the client's needs. Clarify them."**  
> Evidence-based, multi-domain client-intake agent with conflict detection, optional sign-in, and persistent SQLite project memory.

**Live app:** https://briefready-51.ai.studio

BriefReady turns messy client requests (WhatsApp messages, emails, DMs, or follow-up replies) into code-verified requirements, category-specific checklists, detected conflicts and dependencies, an editable confirmed-only Markdown brief, a deliverables checklist, ranked clarifying questions, and a chronological decision history.

---

## 1. Problem Statement

Freelancers and small agencies routinely receive vague, incomplete, or contradictory requests such as *"I need a simple modern website ASAP"*, *"one-page site with separate shop, blog, careers, and gallery pages"*, or *"Android and iOS fitness app, but keep it cheap."* Jumping straight into quoting or building leads to scope creep, rework, and missed expectations.

## 2. Solution

BriefReady separates **AI extraction** from **deterministic decision-making**. Gemini proposes structured points and optional conflict suggestions, while plain TypeScript strictly enforces verbatim evidence matching, category checklists, contradiction/dependency rules, readiness scoring, brief generation, and human approval.

## 3. Key Features

- **Multi-domain intake**: Supports **Website**, **Mobile App**, and **E-commerce** projects with automatic detection, negation handling, multilingual support (English, Tamil, Hindi, Tanglish), and explicit clarification when a request is ambiguous or unsupported.
- **Strict verbatim quote verification**: Every confirmed point must match a contiguous substring of the client's original text or follow-up reply (no fuzzy matching, no translation).
- **Conflict, tension & dependency detection**: Flags direct contradictions (blocking), scope/budget/deadline tensions, category prerequisites, and changed client decisions.
- **Human-in-the-loop controls**: Approve, Edit, Reject, Dismiss, and Resolve controls keep every final decision under reviewer control. Unresolved blocking contradictions cannot be confirmed.
- **Confirmed-only Markdown brief, print-to-PDF & deliverables**: Unconfirmed or conflicting fields display `"To be confirmed"` or `"Conflict — needs clarification"` — never invented details. Export edits as Markdown or via the browser's print-to-PDF layout (white background, dark text, Tamil/Hindi font support, no nav/buttons/mascot).
- **Ranked clarifying questions & WhatsApp template**: Prioritises open contradictions, changed decisions, tensions, and high-weight checklist gaps, with copy and **Send on WhatsApp** (`https://wa.me/?text=`, clipboard fallback if too long).
- **Client reply clarification loop**: Validates follow-up reply quotes strictly against the reply text, keeps the user's draft intact on submission failures, shows a compact **Before vs After** comparison card (readiness, unresolved conflicts, missing/confirmed items, honest drops, and pending changed decisions), and creates `changed_decision` review items instead of silently overwriting confirmed decisions.
- **Persistent project memory & decision history**: Save, auto-save (after explicit first save), reopen, rename, delete, and audit projects in SQLite with deduplicated history events and JSON backup export/import.
- **Optional sign-in & guest access**: Visitors can sign in with Google or Email/Password (Firebase Authentication only — no Firestore) or enter Guest Mode immediately with **20 free live analyses** (failed calls, retries, fallback mode, saved results, demo project, client replies, and self-checks do not count toward those 20). Separate per-route guest caps and per-IP rate limits protect Gemini quota on all AI endpoints.
- **Safe fallback & reliability guards**: Server-side (`22s`) and client-side (`25s` Gemini / `15s` API) timeouts, strict JSON schema and allowed-ID validation, one safe retry after `5` seconds (`RETRY_DELAY_MS = 5000`) on transient failures, double-click submission guards, `"Not saved"` + **Retry** recovery UI, and labelled rule-based fallback mode that still runs deterministic conflict/dependency detection and supports client replies.
- **Built-in Test Lab**: Includes 12 preset scenarios (7 with saved extractions requiring **0 AI calls**) and **156** deterministic unit self-checks.

---

## 4. Three Post-Round-2 Improvements

1. **Multi-domain support**: Separate weighted checklists, extraction prompts, schemas, and ranked questions for **Website**, **Mobile App**, and **E-commerce** — plus negation-aware detection and manual category switching.
2. **Conflict and dependency detection**: Deterministic rules for contradictions, tensions, and prerequisites, plus an optional Gemini conflict-suggestion call whose proposed pairs are discarded unless **both** quotes match verbatim. Open blocking contradictions prevent `"Ready to start"`.
3. **Persistent SQLite project memory, auth & guest limits**: Optional Firebase Auth sign-in (`user:<uid>`) and Guest Mode (`guest:<sha256>` with a server-enforced limit of **20 free live analyses**), owner-isolated SQLite CRUD with WAL mode and transactions, deduplicated decision history, guest-to-user project claim on sign-in, and JSON backup export/import.

---

## 5. Agentic AI Architecture

1. **The AI proposes; deterministic TypeScript decides.** Category detection, checklists, quote validation, contradiction blocking, question ranking, readiness scoring, brief generation, and fallback mode are pure TypeScript.
2. **One extraction pass + at most one quote-repair attempt.** Failed quotes are downgraded to `Unclear` with `needsHumanReview: true`.
3. **Human approval is mandatory.** Nothing is sent to clients automatically, and approving an `Unclear` card only marks it *Reviewed* — it never promotes unverified text into the confirmed brief.
4. **Server-side Gemini proxy.** The browser never holds an API key. All model calls go through Express routes using `@google/genai` (`ai.interactions.create`, `store: false`, model `gemini-3.5-flash-lite`, reading `GEMINI_API_KEY`).

---

## 6. Multi-Domain Support

| Category | Checklist Items | Total Weight | Sample Scope |
| --- | --- | --- | --- |
| **Website** | 7 (`budget`, `deadline`, `pages`, `order_fulfilment_payment`, `content_provider`, `style_reference`, `hosting_domain`) | 24 | Business sites, portfolios, booking pages |
| **Mobile App** | 10 (`budget`, `deadline`, `target_platforms`, `core_features`, `user_accounts`, `backend_data`, `payments`, `content_provider`, `style_reference`, `store_publishing`) | 37 | Android/iOS apps, fitness trackers, client portals |
| **E-commerce** | 11 (`budget`, `deadline`, `product_catalogue`, `payment_methods`, `shipping_delivery`, `returns_refunds`, `inventory_management`, `tax_invoicing`, `content_provider`, `style_reference`, `hosting_domain`) | 37 | Online stores, SKUs, payments, shipping & refunds |

- Negation-aware detection ensures requests like *"I don't need a mobile app. I only want a website"* route accurately to **Website**.
- Ambiguous requests (e.g., *"I want to take my business to the next level digitally."*) stop before calling Gemini and ask the user to choose a category.
- Server routes validate `category` strictly against an allowlist and return `400 INVALID_CATEGORY` for invalid values.

---

## 7. Conflict and Dependency Detection

- **Direct contradictions** (`contradiction`): Blocking issues such as *"one-page/single-page site"* vs *"separate/different pages"*, *"no login needed"* vs *"each user has their own account and password"*, *"Android only"* vs *"also work on iPhone"* (and reverse iOS-only vs Android), *"no online payments needed"* vs *"customers pay by UPI on the site"*, or urgent launch vs *"no rush"*. Compatible cases (e.g., *"no login for visitors, only an admin login"* or *"Android first, iPhone later"*) are not flagged. Affected fields are excluded from confirmed brief/deliverables, and readiness cannot reach `"Ready to start"` until resolved.
- **Tensions** (`tension`): Non-blocking risk flags such as extensive scope with a limited budget or tight timeline. Compatible requests (including *"no rush"* alone) are not flagged.
- **Dependencies** (`dependency`): Category-specific prerequisites (e.g., store developer accounts for mobile apps; payment/refund policy decisions for e-commerce).
- **Changed decisions** (`changed_decision`): When a client reply contradicts an already-confirmed decision (e.g., *"Android only"* → *"both Android and iOS"*), BriefReady keeps the previous value until a reviewer chooses **Approve change** or **Keep previous**.
- **Fallback mode parity**: Rule-based fallback analysis (`runFallbackAnalysis`) runs `detectDeterministicIssues`, includes detected issues on the returned state, applies the same readiness blocking, and supports client replies.
- **AI-suggested conflicts**: Checked against all sources via `verifyQuoteAcrossSources()`; if either quote fails exact verification or references an invalid category ID, the entire suggestion is discarded. Validated suggestions display the badge **"AI-suggested – Review required"**.
- **Page aggregation**: Multiple page requirements (e.g., `Shop, Blog, Careers, Gallery`) are preserved as evidence during unresolved page conflicts and combined once resolved.

---

## 8. Persistent Project Memory & Access Control

- **Storage engine**: Built-in Node.js SQLite (`node:sqlite`, `DatabaseSync`) — zero extra native database dependencies.
- **Default location**: `./data/briefready.db` (configurable via `DB_PATH`).
- **Schema**:
  - `projects` (`id`, `owner`, `name`, `category`, `readiness`, `state_json`, `schema_version`, `created_at`, `updated_at`)
  - `history` (`id`, `project_id`, `event_type`, `decision_id`, `old_value`, `new_value`, `source_quote`, `source_label`, `created_at`, `FOREIGN KEY ... ON DELETE CASCADE`)
  - `guest_usage` (`owner`, `used_count`, `updated_at`)
  - `guest_route_usage` (`owner`, `route`, `used_count`, `updated_at`, `PRIMARY KEY (owner, route)`)
  - Configured with `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;`. All mutations execute inside `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` transactions, and identical retried history events are deduplicated.
- **Authentication & owner isolation**:
  - **Signed-in users**: Firebase Authentication only (Google or Email/Password; **no Firestore**). Requests send `Authorization: Bearer <idToken>`, verified server-side via `firebase-admin` (`verifyIdToken`), scoping rows to `user:<uid>`. Invalid tokens receive `401` and never fall back to guest mode.
  - **Guest Mode & quota protection**: Enter immediately with no sign-up. A random 128-bit `X-Workspace-Key` stored in `localStorage` is hashed via SHA-256 on the server (`guest:<sha256>`). Guests receive **20 free live analyses** on `/api/gemini/extract` (enforced server-side before calling Gemini and incremented only after a successful, schema-validated extraction). Separate SQLite-backed guest caps protect the secondary AI routes without counting against those 20: `/api/gemini/correct-quotes` (`15`), `/api/gemini/extract-reply` (`20`), and `/api/gemini/detect-conflicts` (`10`). A per-IP sliding-window rate limiter (`20/min`, `60/hr`) applies across all four `/api/gemini/*` routes (returning `429` with `Retry-After` and keeping user text intact on screen), using Express `trust proxy` (default `1` hop, configurable via `TRUST_PROXY`). Test Lab **"Run live"** is restricted to signed-in users; saved samples, demo project, and self-checks remain open.
  - When a guest signs in, their saved guest projects move to their account via `POST /api/projects/claim-guest` while `guest_usage` stays intact so quota cannot be reset.
  - Every query filters by `owner`; accessing another owner's project or history returns `404`.
- **Auto-save behavior**: Auto-save only activates after you explicitly click **Save Project** for the first time, is debounced, skips unchanged snapshots, guards against overlapping saves, and shows **"Not saved"** with a **Retry** button on failure without losing screen state.

---

## 9. Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide icons, Three.js (`RobotMascot3D`)
- **Backend**: Node.js (`v22.24.0`), Express 4, built-in `node:sqlite`, `tsx`
- **Identity**: Firebase Authentication (`firebase` client + `firebase-admin` server verification; no Firestore)
- **AI SDK**: `@google/genai` (`ai.interactions.create` with `store: false`, model `gemini-3.5-flash-lite`)

---

## 10. Architecture & Pipeline

```
Client Message (or Follow-up Reply)
  │
  ▼
1. Input Guard & Category Detection (src/services/projectType.ts)
  │   ├─ Ambiguous / Unsupported → stop & ask user (0 AI calls)
  │   └─ Website / Mobile App / E-commerce
  ▼
2. Category Checklist Registry (src/data/checklist.ts)
  ▼
3. Auth & Guest Quota Gate + Per-IP Rate Limit + Gemini Proxy (server.ts, store: false)
  │   ├─ Per-IP sliding window: 20/min, 60/hr across all 4 /api/gemini/* routes
  │   ├─ Bearer Firebase ID token → unlimited (invalid token → 401)
  │   └─ X-Workspace-Key (SHA-256) → 20 extract; separate caps: 15 quotes, 20 replies, 10 conflicts
  ▼
4. Server & Client Schema Validation + Verbatim Quote Validator (src/services/validator.ts)
  │   ├─ Max 1 quote repair attempt (/api/gemini/correct-quotes) → else Unclear
  │   └─ Prompt-injection patterns rejected silently
  ▼
5. Conflict & Dependency Engine (src/services/conflicts.ts)
  │   └─ Deterministic rules + optional verified AI suggestions (/api/gemini/detect-conflicts)
  ▼
6. Readiness, Ranker, Confirmed Brief & Human Review
  │   └─ Optional Save / Auto-save / Deduplicated History (server/db/database.ts)
```

### Key Files

```
server.ts                        # Express server, security headers, auth gate, /api/projects & /api/gemini/*
server/auth.ts                   # Firebase Admin ID token verification
server/db/database.ts            # node:sqlite DB, WAL mode, parameterized SQL, transactions, history dedup
src/types.ts                     # Shared TypeScript interfaces
src/data/checklist.ts            # Website, Mobile App & E-commerce weighted checklists
src/data/samples.ts              # 12 preset requests (7 with saved zero-AI extractions)
src/services/projectType.ts      # Multi-domain detection, negation & multilingual handling
src/services/validator.ts        # Strict NFC normaliser, offset mapper, prompt-injection guard
src/services/conflicts.ts        # Contradiction, tension, dependency & changed-decision rules
src/services/ranker.ts           # Deterministic question ranker + WhatsApp composer
src/services/readiness.ts        # Weighted readiness calculator with conflict gating
src/services/brief.ts            # Confirmed-only Markdown brief & deliverables generator
src/services/gemini.ts           # Typed Gemini client proxy with timeouts, retry & schema validation
src/services/projectsApi.ts      # Auth-header client, timeouts, state signature & backup validator
src/services/orchestrator.ts     # End-to-end analysis, issue resolution & client reply loop
src/services/selfChecks.ts       # 156 deterministic regression checks
tests/briefready.test.ts         # Automated node:test suite (temp SQLite DB + HTTP API + stubbed fetch)
tests/regression.test.ts         # Contradictions & HTTP server regression tests
```

---

## 11. Security & Evidence Verification

- **No client-side API keys**: `GEMINI_API_KEY` stays strictly server-side; model calls set `store: false`.
- **Server-side auth enforcement**: Invalid `Authorization: Bearer` tokens always return `401` and never fall back to guest mode. Guest keys are hashed with SHA-256 before storage.
- **Prompt-injection isolation**: Untrusted text is wrapped in `<client_request>` / `<client_reply>` tags; injected instructions are rejected silently without creating confirmed points.
- **Strict SQL safety**: All SQLite queries are parameterized; mutations run inside `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` transactions.
- **Route-scoped body limits**: `/api/projects` allows up to `1 MB` JSON payloads; Gemini proxy routes remain strictly capped at `64 KB`.
- **HTTP security headers**: Sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin` (without `X-Frame-Options` so embedded previews function properly).
- **Backup validation**: JSON imports validate format, schema version, project count (`≤ 50`), ID format, `originalText`, and allowed categories before saving.

---

## 12. Setup Instructions

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see .env.example)
#    Set `GEMINI_API_KEY` to your Gemini API key.

# 3. Start the development server (runs on port 3000)
npm run dev

# 4. Run type-check, automated tests, and production build
npm run lint && npm test && npm run build

# 5. Start production server
npm start
```

### Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | For live AI calls | — | Gemini API key used server-side by `server.ts`. Saved Test Lab demos work without it. |
| `DB_PATH` | Optional | `./data/briefready.db` | Custom file path for the SQLite database. |
| `TRUST_PROXY` | Optional | `1` | Express `trust proxy` setting for reverse-proxy client IP extraction (`1`, `true`, `false`, or hop count). |
| `APP_URL` | Optional | — | Hosted application URL injected by the platform. |

---

## 13. Testing Instructions & Latest Results

- **Automated test suite (`npm test`)**: Runs `tsx --test tests/briefready.test.ts tests/regression.test.ts` using an isolated temporary SQLite database (cleaned up after the run) and ephemeral HTTP server. Covers:
  - Quote verification & prompt-injection guards
  - Conflicts, dependencies, readiness blocking, conflict resolution & negative cases
  - Category detection, domain isolation, manual category switching & all **156** built-in self-checks
  - Client-side Gemini schema validation, invalid JSON, empty response, timeout, `429` rate limit & fallback mode (via stubbed `fetch` inside tests only)
  - SQLite create, update, rename, history deduplication, server-restart reopen, cross-owner `404` isolation, strict Bearer `401`, guest→user migration preserving `guest_usage`, delete cascade & guest limit of **20**
  - Backup JSON export/import validation
  - Conflicts in fallback mode (`runFallbackAnalysis`) with readiness blocking and client replies on fallback-created projects
  - Broader contradiction rules (one-page vs separate pages, no login vs user accounts, Android-only vs iPhone, no online payments vs UPI) plus rewordings and compatible negative cases
  - Separate SQLite-backed guest caps on secondary Gemini routes (without affecting `/extract`'s 20 free analyses) and per-IP sliding-window rate limits across all four `/api/gemini/*` routes including proxied `X-Forwarded-For` IP separation
  - WhatsApp share link builder (encoding, empty-questions disable, encoded URL length limit including Tamil/Hindi) and Before vs After reply comparison (improvements, honest drops, and pending changed decisions)
  - Latest run: **82/82 tests passed** across **23 suites** (exit code `0`).
- **In-app Test Lab**: Open the **Test Lab** tab, keep **Saved (0 AI calls)** selected to verify the 7 saved samples across Website, Mobile App, and E-commerce, and click **Run self-checks** to execute all **156** deterministic unit checks. Signed-in users can switch to **Run live** to test presets against Gemini.
- **Type-check & build**: `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`) pass cleanly.

---

## 14. Known Limitations

- **Ephemeral disk storage**: SQLite persists saved projects across Express server restarts on the same disk. On ephemeral container hosting, redeployments may reset disk files — use **Export Backup** / **Import Backup** in **My Projects** to keep portable JSON copies.
- **Single-browser guest key**: Clearing browser `localStorage` removes access to previously saved guest projects unless you have exported a JSON backup or signed in to migrate them.
- **Quote matching vs comprehension**: A verbatim quote proves where text came from, not that the AI captured every nuance — human review of every card and conflict remains essential.
- **Evaluation scope**: Test Lab and `npm test` cover a focused prototype suite and do not prove general real-world accuracy.
- **No direct messaging or Word export**: BriefReady composes WhatsApp/email clarification templates for copy-paste or opening in WhatsApp via `wa.me` (you choose the contact and press send); it does not send messages automatically or export Word files. PDF export uses the browser's built-in print-to-PDF dialog.
- **Browser UI flows in automated runs**: Automated tests verify backend API routes, SQLite persistence, and logic modules; interactive browser click-throughs (Google sign-in popup, Email/Password sign-up, visual phone-width inspection at `375px`) require manual browser verification.

---

## 15. Product Roadmap

*(Planned future improvements — not yet implemented)*

- PDF / Word brief export and shareable read-only client links.
- Optional cloud-backed database sync for multi-device durability across container redeployments.
- Additional project domains (e.g., SaaS dashboards, marketing sites, custom agency templates).
- Configurable checklist weights per team/agency.
- End-to-end Playwright browser tests covering auth popups, guest limit modal, and mobile layouts (`375px`).
