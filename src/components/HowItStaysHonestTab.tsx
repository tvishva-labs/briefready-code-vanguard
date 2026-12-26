import {
  AlertOctagon,
  AlertTriangle,
  Cpu,
  Database,
  RefreshCw,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { AgentWorkflow } from "./AgentWorkflow.tsx";

const PIPELINE_STEPS = [
  {
    step: "1",
    title: "Plan & detect project category",
    text: "Deterministic TypeScript classifies requests into Website, Mobile App, E-commerce, Ambiguous (asks the user to pick), or Unsupported — with negation handling and multilingual awareness.",
  },
  {
    step: "2",
    title: "Retrieve category checklist",
    text: "BriefReady loads a fixed weighted checklist for the active category: Website (7 items, weight 24), Mobile App (10 items, weight 37), or E-commerce (11 items, weight 37). Missing items come from these checklists, never from the AI.",
  },
  {
    step: "3",
    title: "Act — structured extraction",
    text: "One structured Gemini call proposes requirements, business context facts, and unclear statements. Each must include a verbatim quote copied from the client text.",
  },
  {
    step: "4",
    title: "Observe & validate in code",
    text: "Plain TypeScript normalises Unicode (NFC), curly quotes, casing, and whitespace while mapping indices back to the original message. Quotes must match as a contiguous substring — no fuzzy matching and no translation.",
  },
  {
    step: "5",
    title: "Detect conflicts, tensions & dependencies",
    text: "Deterministic rules check for direct contradictions, scope/budget/deadline tensions, category dependencies, and changed client decisions. Optional AI-suggested conflicts are kept only if BOTH quotes pass verbatim verification and are labelled 'AI-suggested – Review required'.",
  },
  {
    step: "6",
    title: "Decide, score & human approval",
    text: "Unresolved blocking contradictions cannot be confirmed and cap the readiness verdict. Plain code calculates the 0–100 readiness score, ranks questions, builds the confirmed-only brief, and keeps every final choice under human approval.",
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
          The AI proposes. Plain TypeScript decides. Category checklists, quote checks, conflict rules,
          question ranking, brief generation, and readiness scores are all deterministic code.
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
            Every extracted point, conflict, changed decision, and missing checklist item requires human review.
            Approve, Edit, Resolve, and Reject controls keep you in charge — nothing is ever sent automatically.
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
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <ShieldCheck className="h-5 w-5 text-[#4ADE80]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Strict quote validator</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            Checks contiguous normalised substrings with exact original offset mapping. Tamil, Hindi,
            and Tanglish quotes are matched verbatim and never translated. At most one repair attempt
            is allowed before downgrading to Unclear.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <AlertOctagon className="h-5 w-5 text-[#FBBF24]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Conflict blocking</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            Unresolved direct contradictions cannot be marked Confirmed, stay out of confirmed brief
            fields and deliverables, and prevent a &ldquo;Ready to start&rdquo; verdict until you
            resolve them. Changed client replies preserve the previous value until approved.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <Shield className="h-5 w-5 text-[#FB7185]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Prompt-injection guard</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            Client text is isolated inside{" "}
            <code className="font-mono text-[11px] text-[#5EFCE0]">&lt;client_request&gt;</code>{" "}
            data tags. Instruction-like text in a client message is treated as plain text and never obeyed.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-2">
          <RefreshCw className="h-5 w-5 text-[#38BDF8]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Safe fallback mode</h3>
          <p className="text-xs font-light text-[#B8C4E0] leading-relaxed">
            On rate limits, invalid JSON, or empty responses, BriefReady retries once after 5 seconds.
            If Gemini is unavailable, it enters a clearly labelled rule-based fallback mode
            that still flags vague words and produces ranked questions.
          </p>
        </div>
      </section>

      {/* Privacy & SQLite storage */}
      <div className="glass-panel-muted rounded-2xl p-5 flex items-start gap-3 text-xs text-[#B8C4E0] leading-relaxed">
        <Database className="mt-0.5 h-4 w-4 text-[#38F2CF] shrink-0" aria-hidden="true" />
        <div className="space-y-1.5">
          <p>
            <span className="font-semibold text-white">Privacy &amp; project storage:</span>{" "}
            Request text is sent server-side to Google&apos;s Gemini API for structured analysis (the API
            key is never exposed to the browser, and{" "}
            <code className="font-mono text-[11px] text-[#5EFCE0]">store: false</code> is set on
            model requests). Sign-in is optional: you can sign in with Firebase Authentication
            (Google or Email/Password) or continue in Guest Mode. Only projects you explicitly save
            are stored in the server&apos;s SQLite database. Signed-in requests verify your Firebase
            ID token on the server (<code className="font-mono text-[11px] text-[#5EFCE0]">user:&lt;uid&gt;</code>),
            while guest workspaces use a random 128-bit key stored in{" "}
            <code className="font-mono text-[11px] text-[#5EFCE0]">localStorage</code> and hashed
            with SHA-256 on the server (<code className="font-mono text-[11px] text-[#5EFCE0]">guest:&lt;hash&gt;</code>).
            No passwords are ever stored or logged by BriefReady, and Firestore is not used.
          </p>
          <p className="flex items-start gap-1.5 text-[#FDE68A]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Hosting limitation:</strong> Saved projects persist across server restarts in the
              same container, but redeployments on ephemeral container filesystems may reset disk files.
              Use <strong>Export Backup</strong> in <strong>My Projects</strong> to download a JSON copy
              of important work.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
