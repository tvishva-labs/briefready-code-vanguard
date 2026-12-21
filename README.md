# BriefReady

> **"Don't guess the client's needs. Clarify them."**  
> CodeWarriors India 2026 BuildX · Round 2 · Team Code Vanguard · Track: Agentic AI

BriefReady is a responsive client-intake agent built with React, TypeScript, Tailwind CSS, Express, and the Gemini API (`@google/genai`). It turns vague WhatsApp messages, emails, or DMs into code-verified requirements, an editable confirmed-only brief, a deliverables checklist, ranked clarifying questions, and a multi-turn client clarification loop.

## Non-Negotiable Architecture

1. **The AI proposes; plain code decides.** Labels, substring quote verification, question ranking, readiness scoring, brief generation, and fallback mode are deterministic TypeScript.
2. **Confirmed requires exact verbatim evidence.** A quote passes only if it is a contiguous substring of the normalised source text (Unicode NFC, curly quotes → straight quotes, collapsed whitespace, lowercased). Original character offsets are mapped back for exact highlighting. No fuzzy matching and no translation (Tamil, Hindi, and Tanglish are matched verbatim).
3. **Missing items come from a built-in checklist.** The 7-item website checklist (`src/data/checklist.ts`) drives missing decisions, so they require no quote.
4. **No guessing in the brief.** Unconfirmed fields always display `"To be confirmed"`.
5. **Human in the loop.** Every extracted point and checklist decision supports Approve, Edit, and Reject controls. Nothing is sent automatically.
6. **Zero storage.** No logins, no database, and no `localStorage` / `sessionStorage`. State lives in React memory only until you press **Clear session**.
7. **Server-side Gemini API key.** The browser never holds an API key; `src/services/gemini.ts` calls Express proxy routes in `server.ts` which invoke `@google/genai` (`ai.interactions.create` with `store: false`, model `gemini-helium`).

## Folder Structure

```
server.ts                     # Express server + Vite dev middleware + /api/gemini/* routes
src/
  types.ts                    # Strong TypeScript types for Point, Decision, AgentState, Question
  data/
    checklist.ts              # WEBSITE_CHECKLIST (7 weighted decisions) + vague terms list
    samples.ts                # 5 required exact samples + 5 additional realistic requests
  services/
    gemini.ts                 # Single client-side Gemini module (MODEL constant + 1 retry after 2s)
    validator.ts              # Pure NFC normaliser, index map, substring check, injection guard
    ranker.ts                 # Deterministic question ranker + WhatsApp template composer
    readiness.ts              # 0–100 weighted readiness score & verdict calculator
    brief.ts                  # Confirmed-only brief generator, deliverables, Assumption Guard
    fallback.ts               # Limited rule-based fallback mode when Gemini fails
    orchestrator.ts           # Plan -> Act -> Observe -> Validate -> Decide -> Update agent
    selfChecks.ts             # 10 unit-style checks for validator, injection guard, and ranker
  components/
    Header.tsx
    OriginalRequestPanel.tsx
    ReadinessCard.tsx
    PointCardsSection.tsx
    AssumptionGuardPanel.tsx
    AgentStepsPanel.tsx
    BriefAndDeliverables.tsx
    RankedQuestionsPanel.tsx
    ClientReplyPanel.tsx
    TestLabTab.tsx
    HowItStaysHonestTab.tsx
    AnalysisSkeleton.tsx
  App.tsx
```

## Agent Pipeline Steps

1. `detectProjectType(text)` — rule-based check for website keywords (`website`, `web site`, `landing page`, `web page`, `site`). Unsupported project types stop immediately.
2. `retrieveChecklist(projectType)` — returns `WEBSITE_CHECKLIST` (7 weighted decisions).
3. `extractPoints(text)` — structured JSON extraction via Gemini wrapped in `<client_request>` untrusted data tags.
4. `validateEvidence(points, sourceText)` — runs prompt-injection guard and contiguous substring verification.
5. `correctQuotes(failedPoints, sourceText)` — at most **one** repair attempt for failed quotes. Any quote that still fails is downgraded to `Unclear` with `needsHumanReview: true` and reason `"Quote could not be verified in the source text"`.
6. `rankQuestions(state)` — sorts Missing & Unclear decisions by weight (high → low), Missing before Unclear on ties, then checklist order.
7. `generateBrief(state)` — generates editable Markdown brief from confirmed facts only.
8. `updateFromReply(state, replyText)` — validates client follow-up decisions against the **reply text**, updates granular sub-fields, renders a **What changed** table, and regenerates the brief, readiness score, and remaining questions.

## Setup

1. Set `GEMINI_API_KEY` in the environment (configured in **Settings > Secrets** in AI Studio Build; see `.env.example`).
2. Install dependencies: `npm install`
3. Start dev server: `npm run dev`
4. Type-check and build: `npm run lint && npm run build`

## Known Limitations (Round 2 Prototype)

- Supports website projects only; other project types are planned.
- A matching quote proves the passage exists in the source text, not that the AI understood every nuance — human review of every item is still required.
- No automated full conflict/dependency graph detection engine; conflicting requests are surfaced as `Unclear` for manual review.
- No persistence, project history, email/chat sending, or PDF/Word export.
- Test Lab evaluates a small 10-request prototype suite and is not proof of general accuracy.
