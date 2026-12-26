# BriefReady

> **"Don't guess the client's needs. Clarify them."**  
> Evidence-based, multi-domain client-intake agent with conflict detection and persistent project memory.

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
- **Confirmed-only Markdown brief & deliverables**: Unconfirmed or conflicting fields display `"To be confirmed"` or `"Conflict — needs clarification"` — never invented details.
- **Ranked clarifying questions & WhatsApp template**: Prioritises open contradictions, changed decisions, tensions, and high-weight checklist gaps.
- **Client reply clarification loop**: Validates follow-up reply quotes strictly against the reply text and creates `changed_decision` review items instead of silently overwriting confirmed decisions.
- **Persistent project memory & decision history**: Save, auto-save (after explicit first save), reopen, rename, delete, and audit projects in SQLite with append-only history and JSON backup export/import.
- **Safe fallback mode**: Retries once after 5 seconds on transient failures (`RETRY_DELAY_MS = 5000`), then automatically falls back to deterministic rule-based extraction if Gemini is rate-limited or unavailable.
- **Built-in Test Lab**: Includes 12 preset scenarios (7 with saved extractions requiring **0 AI calls**) and 144 deterministic unit self-checks.

---

## 4. Agentic AI Architecture

1. **The AI proposes; deterministic TypeScript decides.** Category detection, checklists, quote validation, contradiction blocking, question ranking, readiness scoring, brief generation, and fallback mode are pure TypeScript.
2. **One extraction pass + at most one quote-repair attempt.** Failed quotes are downgraded to `Unclear` with `needsHumanReview: true`.
3. **Human approval is mandatory.** Nothing is sent to clients automatically, and approving an `Unclear` card only marks it *Reviewed* — it never promotes unverified text into the confirmed brief.
4. **Server-side Gemini proxy.** The browser never holds an API key. All model calls go through Express routes using `@google/genai` (`ai.interactions.create`, `store: false`, model `gemini-3.5-flash-lite`).

---

## 5. Multi-Domain Support

| Category | Checklist Items | Total Weight | Sample Scope |
| --- | --- | --- | --- |
| **Website** | 7 (`budget`, `deadline`, `pages`, `order_fulfilment_payment`, `content_provider`, `style_reference`, `hosting_domain`) | 24 | Business sites, portfolios, booking pages |
| **Mobile App** | 10 (`budget`, `deadline`, `target_platforms`, `core_features`, `user_accounts`, `backend_data`, `payments`, `content_provider`, `style_reference`, `store_publishing`) | 37 | Android/iOS apps, fitness trackers, client portals |
| **E-commerce** | 11 (`budget`, `deadline`, `product_catalogue`, `payment_methods`, `shipping_delivery`, `returns_refunds`, `inventory_management`, `tax_invoicing`, `content_provider`, `style_reference`, `hosting_domain`) | 37 | Online stores, SKUs, payments, shipping & refunds |

- Negation-aware detection ensures requests like *"I don't need a mobile app. I only want a website"* route accurately to **Website**.
- Ambiguous requests (e.g., *"I want to take my business to the next level digitally."*) stop before calling Gemini and ask the user to choose a category.
- Server routes validate `category` strictly against an allowlist and return `400 INVALID_CATEGORY` for invalid values.

---

## 6. Conflict and Dependency Detection

- **Direct contradictions** (`contradiction`): Blocking issues such as *"one-page website"* vs *"separate pages"*, or urgent launch vs *"no rush"*. Affected fields are excluded from confirmed brief/deliverables, and readiness cannot reach `"Ready to start"` until resolved.
- **Tensions** (`tension`): Non-blocking risk flags such as extensive scope with a limited budget or tight timeline.
- **Dependencies** (`dependency`): Category-specific prerequisites (e.g., store developer accounts for mobile apps; payment/refund policy decisions for e-commerce).
- **Changed decisions** (`changed_decision`): When a client reply contradicts an already-confirmed decision (e.g., *"Android only"* → *"both Android and iOS"*), BriefReady keeps the previous value until a reviewer chooses **Approve change** or **Keep previous**.
- **AI-suggested conflicts**: Checked against all sources via `verifyQuoteAcrossSources()`; if either quote fails exact verification, the entire suggestion is discarded. Validated suggestions display the badge **"AI-suggested – Review required"**.
- **Page aggregation**: Multiple page requirements (e.g., `Shop, Blog, Careers, Gallery`) are preserved as evidence during unresolved page conflicts and combined once resolved.

---

## 7. Persistent Project Memory

- **Storage engine**: Built-in Node.js SQLite (`node:sqlite`, `DatabaseSync`) — zero extra native database dependencies.
- **Default location**: `./data/briefready.db` (configurable via `DB_PATH`).
- **Schema**: `projects` table (`id`, `owner`, `name`, `category`, `readiness`, `state_json`, `schema_version`, `created_at`, `updated_at`) + append-only `history` table (`ON DELETE CASCADE`, `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`).
- **Optional sign-in & owner isolation**: Sign-in is optional, and only projects you explicitly save are stored.
  - **Signed-in users**: Firebase Authentication only (Google or Email/Password; **no Firestore**). Requests send `Authorization: Bearer <idToken>`, verified server-side via `firebase-admin` (`verifyIdToken`), scoping rows to `user:<uid>`. Invalid tokens receive `401` and never fall back to guest mode.
  - **Guest Mode (hackathon judge access)**: Enter immediately with no sign-up. A random 128-bit `X-Workspace-Key` stored in `localStorage` is hashed via SHA-256 on the server, scoping rows to `guest:<sha256>`. Guest mode persists across page refreshes via `sessionStorage` and includes a **Load demo project** button (zero AI calls).
  - Every query filters by `owner`; accessing another owner's project or history returns `404`. Signing out or switching modes clears all in-memory project data and the analysis cache.
- **Auto-save behavior**: Auto-save only activates after you explicitly click **Save Project** for the first time, is debounced, and skips unchanged state snapshots.

---

## 8. Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide icons, Three.js (`RobotMascot3D`)
- **Backend**: Node.js (`v22.24.0`), Express 4, built-in `node:sqlite`, `tsx`
- **AI SDK**: `@google/genai` (`ai.interactions.create` with `store: false`, model `gemini-3.5-flash-lite`)

---

## 9. Architecture & Pipeline

```
Client Message
  │
  ▼
1. Input Guard & Category Detection (src/services/projectType.ts)
  │   ├─ Ambiguous / Unsupported → stop & ask user (0 AI calls)
  │   └─ Website / Mobile App / E-commerce
  ▼
2. Category Checklist Registry (src/services/checklist.ts)
  ▼
3. Gemini Structured Extraction (/api/gemini/extract, untrusted tags)
  ▼
4. Verbatim Quote Validator & Injection Guard (src/services/validator.ts)
  │   └─ Max 1 repair attempt (/api/gemini/correct) → else Unclear
  ▼
5. Conflict & Dependency Engine (src/services/conflicts.ts)
  │   └─ Deterministic rules + optional verified AI suggestions (/api/gemini/detect-conflicts)
  ▼
6. Readiness, Ranker, Confirmed Brief & Human Review
  │   └─ Optional Save / Auto-save / Append-Only History (server/db/database.ts)
```

### Key Files

```
server.ts                        # Express server, security headers, /api/projects & /api/gemini/* routes
server/db/database.ts            # node:sqlite database, WAL mode, parameterized SQL, transactions
src/types.ts                     # Shared TypeScript interfaces
src/data/checklist.ts            # Website, Mobile App & E-commerce weighted checklists
src/data/samples.ts              # 12 preset requests (7 with saved zero-AI extractions)
src/services/projectType.ts      # Multi-domain detection, negation & multilingual handling
src/services/validator.ts        # Strict NFC normaliser, offset mapper, prompt-injection guard
src/services/conflicts.ts        # Contradiction, tension, dependency & changed-decision rules
src/services/ranker.ts           # Deterministic question ranker + WhatsApp composer
src/services/readiness.ts        # Weighted readiness calculator with conflict gating
src/services/brief.ts            # Confirmed-only Markdown brief & deliverables generator
src/services/projectsApi.ts      # Workspace-key client, state signature & JSON backup validator
src/services/orchestrator.ts     # End-to-end analysis, issue resolution & client reply loop
src/services/selfChecks.ts       # Automated deterministic regression checks
src/components/ConflictsPanel.tsx
src/components/DecisionHistoryPanel.tsx
src/components/MyProjectsPanel.tsx
src/components/TestLabTab.tsx
src/components/HowItStaysHonestTab.tsx
```

---

## 10. Security & Evidence Verification

- **No client-side API keys**: `process.env.final` stays strictly server-side; model calls set `store: false`.
- **Prompt-injection isolation**: Untrusted text is wrapped in `<client_request>` / `<client_reply>` tags; injected instructions are rejected silently without creating confirmed points.
- **Strict SQL safety**: All SQLite queries are parameterized; mutations run inside `BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK` transactions.
- **Route-scoped body limits**: `/api/projects` allows up to `1 MB` JSON payloads; Gemini proxy routes remain strictly capped at `64 KB`.
- **HTTP security headers**: Sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin` (without `X-Frame-Options` so embedded previews function properly).
- **Backup validation**: JSON imports validate format, schema version, and allowed categories before saving.

---

## 11. Setup Instructions

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see .env.example)
#    Set `final` to your Gemini API key.

# 3. Start the development server (runs on port 3000)
npm run dev

# 4. Type-check and build for production
npm run lint && npm run build

# 5. Start production server
npm start
```

### Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `final` | For live AI calls | — | Gemini API key used server-side by `server.ts`. Saved Test Lab demos work without it. |
| `DB_PATH` | Optional | `./data/briefready.db` | Custom file path for the SQLite database. |
| `APP_URL` | Optional | — | Hosted application URL injected by the platform. |

---

## 12. Testing Instructions

- **In-app Test Lab**: Open the **Test Lab** tab, keep **Saved (0 AI calls)** selected to verify the 7 saved samples across Website, Mobile App, and E-commerce, and click **Run self-checks** to execute all deterministic unit checks.
- **Live Gemini testing**: Switch Test Lab to **Run live** to test all 12 presets against the configured Gemini API key (includes a 12s pause between requests to respect rate limits).
- **Type-check & build**:
  ```bash
  npm run lint && npm run build
  ```

---

## 13. Storage, Backup & Known Limitations

- **Storage durability**: SQLite persists saved projects across Express server restarts within the same container. On ephemeral container hosting, redeployments may reset disk files — use **Export Backup** / **Import Backup** in **My Projects** to keep portable JSON copies.
- **Single-browser workspace key**: Clearing browser `localStorage` removes access to previously saved projects unless you have exported a JSON backup.
- **Quote matching vs comprehension**: A verbatim quote proves where text came from, not that the AI captured every nuance — human review of every card and conflict remains essential.
- **Evaluation scope**: Test Lab covers a small prototype suite and is not proof of general real-world accuracy.
- **No direct messaging**: BriefReady composes WhatsApp/email clarification templates for copy-paste; it does not send messages automatically or export PDF/Word files.
