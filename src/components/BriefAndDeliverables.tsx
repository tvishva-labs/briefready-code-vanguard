import { useState } from "react";
import { Check, CheckSquare, Copy, Download, FileEdit, Printer, RotateCcw } from "lucide-react";
import type { BriefField, DeliverableItem } from "../types.ts";

interface BriefAndDeliverablesProps {
  briefText: string;
  briefEdited: boolean;
  briefFields: BriefField[];
  changedFieldKeys: string[];
  deliverables: DeliverableItem[];
  onBriefChange: (nextText: string) => void;
  onResetBrief: () => void;
  onToggleDeliverable: (id: string) => void;
  onDownloadPdf?: () => string | void;
}

export function BriefAndDeliverables({
  briefText,
  briefEdited,
  briefFields,
  changedFieldKeys,
  deliverables,
  onBriefChange,
  onResetBrief,
  onToggleDeliverable,
  onDownloadPdf,
}: BriefAndDeliverablesProps) {
  const [copied, setCopied] = useState(false);
  const [pdfStatus, setPdfStatus] = useState<{ mode: "ok" | "fallback"; text: string } | null>(null);
  const deliveredCount = deliverables.filter((d) => d.checked).length;

  const handlePdfClick = () => {
    const result = onDownloadPdf ? onDownloadPdf() : undefined;
    if (result) {
      setPdfStatus({
        mode: result.toLowerCase().includes("downloaded as an html") ? "fallback" : "ok",
        text: result,
      });
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(briefText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const el = document.createElement("textarea");
      el.value = briefText;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([briefText], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "briefready-project-brief.md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section
        aria-label="Editable brief"
        className="glass-panel rounded-2xl p-5 animate-card-in"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <span className="section-tag mb-1.5">Confirmed Brief</span>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <FileEdit className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
              Editable brief
            </h2>
            <p className="text-xs text-[#94A8CE] mt-0.5">
              Built from confirmed points only. Unconfirmed fields remain &ldquo;To be confirmed&rdquo;.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {briefEdited && (
              <button
                type="button"
                onClick={onResetBrief}
                className="cta-ghost inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Regenerate
              </button>
            )}
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy editable brief to clipboard"
              className="cta-mint inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy brief
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              aria-label="Download editable brief as Markdown"
              className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download .md
            </button>
            <button
              type="button"
              onClick={handlePdfClick}
              aria-label="Download brief as PDF"
              className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Download PDF
            </button>
          </div>
        </div>

        {pdfStatus && (
          <div
            role="status"
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs ${
              pdfStatus.mode === "fallback"
                ? "border-[#FBBF24]/40 bg-[#FBBF24]/12 text-[#FDE68A]"
                : "border-[#38F2CF]/35 bg-[#38F2CF]/10 text-[#C8FFF4]"
            }`}
          >
            {pdfStatus.text}
          </div>
        )}

        {/* Fixed fields snapshot */}
        <div className="mb-4 overflow-x-auto rounded-xl border border-white/10 bg-[#070E20]/80">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[#94A8CE]">
              <tr>
                <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Field</th>
                <th className="px-3.5 py-2.5 font-medium">Confirmed value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {briefFields.map((field) => {
                const flashed =
                  changedFieldKeys.includes(field.key) ||
                  (field.key === "order_fulfilment_payment" &&
                    changedFieldKeys.includes("order_fulfilment_payment")) ||
                  (field.key === "content_provider" && changedFieldKeys.includes("content_provider"));
                return (
                  <tr
                    key={field.key}
                    className={flashed ? "animate-row-flash bg-[#38F2CF]/12" : ""}
                  >
                    <td className="px-3.5 py-2.5 font-medium text-[#EEF3FF] whitespace-nowrap align-top">
                      {field.label}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 ${
                        field.isConfirmed ? "text-[#4ADE80] font-medium" : "text-[#94A8CE]"
                      }`}
                    >
                      {field.value}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <label htmlFor="editable-brief-textarea" className="block text-xs font-medium text-[#C2CEE8] mb-1.5">
          Markdown brief (editable &mdash; Copy and Download include your edits)
          {briefEdited && (
            <span className="ml-2 text-[#38F2CF] font-semibold">Edited</span>
          )}
        </label>
        <textarea
          id="editable-brief-textarea"
          value={briefText}
          onChange={(e) => onBriefChange(e.target.value)}
          rows={14}
          className="w-full rounded-xl border border-white/15 bg-[#060C1C] p-3.5 font-mono text-xs leading-6 text-[#E6EEFF] focus:border-[#38F2CF]"
        />
      </section>

      {/* Deliverables checklist */}
      <section
        aria-label="Deliverables checklist"
        className="glass-panel rounded-2xl p-5 animate-card-in"
      >
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="section-tag mb-1.5">Deliverables</span>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
              Deliverables checklist
            </h2>
            <p className="text-xs text-[#94A8CE] mt-0.5">
              Generated strictly from verified confirmed requirements. Delivery progress is tracked separately from readiness.
            </p>
          </div>
          <span className="text-xs font-medium text-[#5EFCE0] tabular-nums shrink-0">
            {deliveredCount} of {deliverables.length} delivered
          </span>
        </div>

        {deliverables.length > 0 ? (
          <ul className="divide-y divide-white/10">
            {deliverables.map((item) => (
              <li key={item.id} className="py-2.5 first:pt-1 last:pb-0">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => onToggleDeliverable(item.id)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#070E20] accent-[#38F2CF] shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`text-sm ${
                        item.checked ? "line-through text-[#7F91B5]" : "text-[#F4F7FF]"
                      }`}
                    >
                      {item.text}
                    </span>
                    <span className="ml-2 text-[11px] text-[#94A8CE]">({item.sourceLabel})</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-white/15 bg-[#081024]/50 px-4 py-3 text-xs text-[#94A8CE]">
            No confirmed deliverables yet. Unverified or unclear items are never added to deliverables.
          </p>
        )}
      </section>
    </div>
  );
}
