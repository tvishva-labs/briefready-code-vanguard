import { useState } from "react";
import { ArrowRight, Loader2, MessageSquarePlus, RefreshCw } from "lucide-react";
import { DEFAULT_CLIENT_REPLY_EXAMPLE } from "../data/samples.ts";
import type { ReplyRecord, WhatChangedRow } from "../types.ts";

interface ClientReplyPanelProps {
  replies: ReplyRecord[];
  latestChanges: WhatChangedRow[];
  isUpdating: boolean;
  errorMessage?: string;
  onSubmitReply: (replyText: string) => Promise<boolean>;
}

export function ClientReplyPanel({
  replies,
  latestChanges,
  isUpdating,
  errorMessage,
  onSubmitReply,
}: ClientReplyPanelProps) {
  const [replyText, setReplyText] = useState("");
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const maxChars = 3000;

  const handleSubmit = async () => {
    const clean = replyText.trim();
    if (!clean || isUpdating || localSubmitting) return;
    setLocalSubmitting(true);
    try {
      const ok = await onSubmitReply(clean);
      if (ok) {
        setReplyText("");
      }
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Client clarification reply loop"
      className="glass-panel rounded-2xl p-5 space-y-4 animate-card-in"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="section-tag mb-1.5">Clarification Loop</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            Client reply
          </h2>
          <p className="text-xs text-[#94A8CE] mt-0.5">
            Paste the client&apos;s answer to update verified decisions, readiness score, brief, and remaining questions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReplyText(DEFAULT_CLIENT_REPLY_EXAMPLE)}
          className="text-xs font-medium text-[#5EFCE0] hover:underline cursor-pointer"
        >
          Insert sample reply
        </button>
      </div>

      <div>
        <label htmlFor="client-reply-textarea" className="sr-only">
          Paste the client&apos;s reply
        </label>
        <textarea
          id="client-reply-textarea"
          value={replyText}
          onChange={(e) => setReplyText(e.target.value.slice(0, maxChars))}
          placeholder="Paste the client's reply..."
          rows={4}
          className="w-full rounded-xl border border-white/15 bg-[#060C1C] p-3.5 text-sm font-light text-white placeholder:text-[#6B7DA3] focus:border-[#38F2CF]"
        />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-[#94A8CE] tabular-nums">
            {replyText.length} / {maxChars} characters &middot; Reply {replies.length + 1}
          </span>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!replyText.trim() || isUpdating}
            aria-label="Update brief and statuses from client reply"
            className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {isUpdating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Updating...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Update from reply
              </>
            )}
          </button>
        </div>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/14 px-3.5 py-2.5 text-xs text-[#FECDD3]"
        >
          {errorMessage}
        </div>
      )}

      {latestChanges.length > 0 && (
        <div className="pt-2 space-y-2 animate-card-in">
          <h3 className="text-sm font-semibold text-white">
            What changed (Client reply {replies.length})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#070E20]/80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[#94A8CE]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Decision</th>
                  <th className="px-3.5 py-2.5 font-medium">Updated status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {latestChanges.map((row, idx) => (
                  <tr
                    key={`${row.decision}-${idx}`}
                    className={row.changed ? "animate-row-flash bg-[#38F2CF]/12" : ""}
                  >
                    <td className="px-3.5 py-2.5 font-medium text-white">
                      {row.decision}
                    </td>
                    <td className="px-3.5 py-2.5 text-[#C2CEE8]">
                      {row.changed ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="text-[#7F91B5] line-through">
                            {row.previousStatus}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[#38F2CF] shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-[#4ADE80]">
                            {row.updatedStatus}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[#94A8CE]">{row.updatedStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
