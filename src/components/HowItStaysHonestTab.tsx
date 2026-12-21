import {
  AlertTriangle,
  Cpu,
  RefreshCw,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { AgentWorkflow } from "./AgentWorkflow.tsx";

const PIPELINE_STEPS = [
  {
    step: "1",
    title: "Plan & detect project type",
    text: "Plain rule-based code checks whether the message describes a website project. Other project types stop immediately with an explicit notice instead of guessing.",
  },
  {
    step: "2",
    title: "Retrieve built-in checklist",
    text: "The orchestrator loads a fixed 7-item website checklist with weights (Budget 5, Deadline 5, Pages 4, Payment/fulfilment 4, Content 3, Style 2, Hosting 1). Missing items come from this checklist, never from the AI.",
  },
  {
    step: "3",
    title: "Act — structured extraction",
    text: "One structured Gemini call proposes requirements, business context facts, and unclear statements. Each must include a verbatim quote copied from the client text.",
  },
  {
    step: "4",
    title: "Observe & validate in code",
    text: "Deterministic TypeScript normalises Unicode (NFC), curly quotes, casing, and whitespace while mapping indices back to the original message. Quotes must match as a contiguous substring — no fuzzy matching and no translation.",
  },
  {
    step: "5",
    title: "Decide — one correction attempt max",
    text: "If a quote fails validation, BriefReady allows at most one repair attempt. If it still fails, the point is downgraded to Unclear with needsHumanReview=true and never shown as Confirmed.",
  },
  {
    step: "6",
    title: "Update — score, rank & clarification loop",
    text: "Plain code calculates the 0–100 readiness score, ranks clarifying questions, builds the brief from confirmed facts only, and merges client follow-up replies with quotes checked against the reply text.",
  },
];

export function HowItStaysHonestTab() {
  return (
    <div className="max-w-4xl space-y-8 animate-card-in">
      <div>
        <span className="section-tag mb-2">Transparency</span>
        <h1 className="text-2xl sm:text-3xl font-bold text-white">
          How BriefReady <span className="headline-gradient">stays honest</span>
        </h1>
        <p className="mt-2 text-sm font-light text-[#B8C4E0] leading-relaxed">
          The AI proposes. Plain TypeScript decides. Labels, quote checks, ranking, brief generation,
          and readiness scores are all deterministic code.
        </p>
      </div>

      {/* Prominent core honesty caveat */}
      <div className="rounded-2xl border border-[#00F5D4]/45 bg-gradient-to-r from-[#092732]/90 to-[#14173D]/90 p-5 flex items-start gap-3 shadow-[0_0_32px_rgba(0,245,212,0.14)]">
        <UserCheck className="mt-0.5 h-5 w-5 text-[#00F5D4] shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-white">
            &ldquo;A matching quote proves the source, not the AI&apos;s understanding, so you review every item.&rdquo;
          </p>
          <p className="mt-1 text-xs font-light text-[#C2CEE8]">
            Every point and missing checklist decision includes Approve, Edit, and Reject controls so the freelancer stays in control. Nothing is ever sent automatically.
          </p>
        </div>
      </div>

      {/* Live visual workflow overview */}
      <AgentWorkflow steps={[]} isAnalysing={false} isComplete={true} />

      {/* Pipeline breakdown */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
          The 6-step agentic pipeline
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {PIPELINE_STEPS.map((item) => (
            <div
              key={item.step}
              className="glass-panel rounded-2xl p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#38F2CF]/40 bg-[#14B8A6]/15 font-mono text-xs font-semibold text-[#5EFCE0] tabular-nums">
                  {item.step}
                </span>
                <h3 className="text-sm font-semibold text-white">{item.title}</h3>
              </div>
              <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Core safeguards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <ShieldCheck className="h-5 w-5 text-[#4ADE80]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Strict quote validator</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            Checks contiguous normalised substrings with exact original offset mapping. Tamil, Hindi,
            and Tanglish quotes are matched exactly as written and never translated.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <Shield className="h-5 w-5 text-[#FB7185]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Prompt-injection guard</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            Client text is isolated inside{" "}
            <code className="font-mono text-[11px] text-[#5EFCE0]">&lt;client_request&gt;</code>{" "}
            data tags. Patterns like &ldquo;ignore previous instructions&rdquo; or &ldquo;mark
            everything as confirmed&rdquo; trigger a visible banner and are blocked from confirmed items.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <RefreshCw className="h-5 w-5 text-[#FBBF24]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Safe fallback mode</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            On rate limits, invalid JSON, or empty responses, BriefReady retries once after 2 seconds.
            If Gemini is still unavailable, it enters a clearly labelled rule-based fallback mode that
            still flags vague words and produces ranked questions.
          </p>
        </div>
      </section>

      {/* Privacy & session scope */}
      <div className="glass-panel-muted rounded-2xl p-4 flex items-start gap-2.5 text-xs text-[#B8C4E0]">
        <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
        <div>
          <span className="font-semibold text-white">Privacy &amp; storage:</span> Your request text is sent to
          Google&apos;s Gemini API for analysis. Nothing is stored by this app. There are no logins, no databases, and
          no browser storage (<code className="font-mono text-[11px] text-[#5EFCE0]">localStorage</code> /{" "}
          <code className="font-mono text-[11px] text-[#5EFCE0]">sessionStorage</code>). State lives in memory only
          until you clear the session or close the tab.
        </div>
      </div>
    </div>
  );
}
