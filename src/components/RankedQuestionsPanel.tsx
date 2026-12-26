import { useState } from "react";
import { AlertCircle, AlertTriangle, Check, Copy, HelpCircle, MessageCircle } from "lucide-react";
import { composeWhatsAppMessage } from "../services/ranker.ts";
import type { ProjectCategory, Question } from "../types.ts";

interface RankedQuestionsPanelProps {
  questions: Question[];
  category?: ProjectCategory;
}

export function RankedQuestionsPanel({
  questions,
  category = "website",
}: RankedQuestionsPanelProps) {
  const [copiedQuestions, setCopiedQuestions] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const [tone, setTone] = useState<"friendly" | "formal">("friendly");
  const [limit, setLimit] = useState<"top3" | "all">("top3");

  const copyText = async (text: string, onDone: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    onDone(true);
    setTimeout(() => onDone(false), 1800);
  };

  const formattedQuestions = questions
    .map((q, i) => `${i + 1}. [${q.label} · impact ${q.weight}] ${q.question}\n   Why: ${q.whyItMatters}`)
    .join("\n\n");

  const waMessage = composeWhatsAppMessage(questions, tone, limit, category);

  return (
    <section
      aria-label="Ranked clarifying questions and WhatsApp composer"
      className="glass-panel rounded-2xl p-5 space-y-5 animate-card-in"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="section-tag mb-1.5">Clarifying Questions</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            Ranked questions
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({questions.length})
            </span>
          </h2>
          <p className="text-xs text-[#94A8CE] mt-0.5">
            Sorted deterministically by checklist impact weight, Missing before Unclear.
          </p>
        </div>

        <button
          type="button"
          onClick={() => copyText(formattedQuestions, setCopiedQuestions)}
          disabled={questions.length === 0}
          aria-label="Copy ranked questions"
          className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
        >
          {copiedQuestions ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              Copy questions
            </>
          )}
        </button>
      </div>

      {questions.length > 0 ? (
        <ol className="divide-y divide-white/10">
          {questions.map((q, idx) => (
            <li key={q.id} className="py-3 first:pt-1 last:pb-1">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="font-mono text-xs font-semibold text-[#38F2CF] tabular-nums">
                  Q{idx + 1}
                </span>
                <span className="inline-flex items-center rounded-full border border-white/12 bg-white/8 px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                  {q.label} &middot; impact {q.weight}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    q.status === "missing"
                      ? "bg-[#F43F5E]/15 border-[#F43F5E]/35 text-[#FDA4AF]"
                      : "bg-[#FBBF24]/15 border-[#FBBF24]/35 text-[#FDE68A]"
                  }`}
                >
                  {q.status === "missing" ? (
                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  )}
                  {q.status === "missing" ? "Missing" : "Unclear"}
                </span>
              </div>
              <p className="text-sm font-medium text-white">{q.question}</p>
              <p className="mt-1 text-xs font-light text-[#94A8CE]">
                <span className="font-medium text-[#C2CEE8]">Why this matters:</span> {q.whyItMatters}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed border-white/15 bg-[#081024]/50 px-4 py-3 text-xs text-[#94A8CE]">
          All checklist decisions are currently confirmed or dismissed.
        </p>
      )}

      {/* WhatsApp message composer */}
      <div className="border-t border-white/10 pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            WhatsApp message composer
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Message tone"
              className="inline-flex rounded-full border border-white/15 bg-[#070E20] p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setTone("friendly")}
                className={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                  tone === "friendly" ? "bg-[#14B8A6]/25 text-[#5EFCE0]" : "text-[#94A8CE] hover:text-white"
                }`}
              >
                Friendly
              </button>
              <button
                type="button"
                onClick={() => setTone("formal")}
                className={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                  tone === "formal" ? "bg-[#14B8A6]/25 text-[#5EFCE0]" : "text-[#94A8CE] hover:text-white"
                }`}
              >
                Formal
              </button>
            </div>

            <div
              role="group"
              aria-label="Number of questions"
              className="inline-flex rounded-full border border-white/15 bg-[#070E20] p-0.5 text-[11px]"
            >
              <button
                type="button"
                onClick={() => setLimit("top3")}
                className={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                  limit === "top3" ? "bg-[#14B8A6]/25 text-[#5EFCE0]" : "text-[#94A8CE] hover:text-white"
                }`}
              >
                Top 3
              </button>
              <button
                type="button"
                onClick={() => setLimit("all")}
                className={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                  limit === "all" ? "bg-[#14B8A6]/25 text-[#5EFCE0]" : "text-[#94A8CE] hover:text-white"
                }`}
              >
                All ({questions.length})
              </button>
            </div>
          </div>
        </div>

        <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-[#060C1C] p-3.5 text-xs leading-relaxed text-[#E6EEFF] font-sans font-light">
          {waMessage}
        </pre>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[#94A8CE]">
            Built from a deterministic template (no AI). Nothing is sent automatically.
          </p>
          <button
            type="button"
            onClick={() => copyText(waMessage, setCopiedWa)}
            aria-label="Copy WhatsApp message"
            className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs cursor-pointer"
          >
            {copiedWa ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy message
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
