import { CATEGORY_LABELS } from "../data/checklist.ts";
import type { AgentState } from "../types.ts";

const ISSUE_TYPE_LABEL: Record<string, string> = {
  contradiction: "Conflict",
  tension: "Tension",
  dependency: "Dependency",
  changed_decision: "Changed decision",
};

/**
 * Escapes all HTML special characters so untrusted client text can never execute as HTML or script.
 */
export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPrintableFilename(state: Pick<AgentState, "projectName" | "projectType">): string {
  const base = (state.projectName?.trim() || state.projectType || "project-brief")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .toLowerCase();
  return `briefready-${base || "project-brief"}.html`;
}

/**
 * Generates a self-contained, white-background printable HTML document for the project brief.
 * Every dynamic field (including user edits, quotes, and Tamil/Hindi text) is HTML-escaped.
 */
export function buildPrintableBriefHtml(state: AgentState, dateLabel?: string): string {
  const projectName = state.projectName?.trim() || `${state.projectType || "Project"} Brief`;
  const categoryLabel = state.category
    ? CATEGORY_LABELS[state.category]
    : state.projectType || "Website";
  const generatedDate =
    dateLabel ||
    new Date().toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

  const openIssues = (state.issues ?? []).filter((i) => i.status === "open");
  const openQuestions = state.questions;

  const fieldsRows = state.briefFields
    .map((field) => {
      const valueText = field.isConfirmed ? field.value : field.value || "To be confirmed";
      const cellClass = field.isConfirmed ? "cell-confirmed" : "cell-tbc";
      return `<tr>
        <td class="cell-label">${escapeHtml(field.label)}</td>
        <td class="${cellClass}">${escapeHtml(valueText)}</td>
      </tr>`;
    })
    .join("\n");

  const issuesHtml =
    openIssues.length === 0
      ? `<p class="empty">No unresolved conflicts or issues.</p>`
      : `<ul class="issue-list">${openIssues
          .map((issue) => {
            const typeLabel = ISSUE_TYPE_LABEL[issue.type] || issue.type;
            const quotesHtml =
              issue.evidenceQuotes.length > 0
                ? `<ul class="quote-list">${issue.evidenceQuotes
                    .map(
                      (eq) =>
                        `<li>&ldquo;${escapeHtml(eq.quote)}&rdquo; <span>(${escapeHtml(eq.sourceLabel)})</span></li>`,
                    )
                    .join("")}</ul>`
                : "";
            const questionHtml = issue.clarificationQuestion
              ? `<p class="note"><strong>Clarification question:</strong> ${escapeHtml(issue.clarificationQuestion)}</p>`
              : "";
            return `<li class="list-item">
              <div class="item-title"><span class="tag">${escapeHtml(typeLabel)}</span> ${escapeHtml(issue.plainLanguageExplanation)}</div>
              ${quotesHtml}
              ${questionHtml}
            </li>`;
          })
          .join("\n")}</ul>`;

  const questionsHtml =
    openQuestions.length === 0
      ? `<p class="empty">No open questions remaining.</p>`
      : `<ol class="question-list">${openQuestions
          .map((q, idx) => {
            const status = q.status === "missing" ? "Missing" : "Unclear";
            return `<li class="list-item">
              <div class="item-title"><strong>Q${idx + 1}.</strong> [${escapeHtml(q.label)} &middot; ${escapeHtml(status)}] ${escapeHtml(q.question)}</div>
              <p class="note">Why this matters: ${escapeHtml(q.whyItMatters)}</p>
            </li>`;
          })
          .join("\n")}</ol>`;

  const editedSuffix = state.briefEdited ? " (Includes Edits)" : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BriefReady - ${escapeHtml(projectName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;600;700&family=Noto+Sans+Tamil:wght@400;600;700&family=Sora:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      margin: 14mm 14mm;
      size: auto;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111827;
      font-family: "Sora", "Noto Sans Tamil", "Noto Sans Devanagari", "Nirmala UI", "Latha", system-ui, sans-serif;
      font-size: 11pt;
      line-height: 1.5;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 20px;
      background: #f1f5f9;
      border-bottom: 1px solid #cbd5e1;
      font-size: 10pt;
      color: #334155;
    }
    .toolbar button {
      border: 1px solid #0f766e;
      background: #0f766e;
      color: #ffffff;
      font-family: inherit;
      font-size: 9.5pt;
      font-weight: 600;
      border-radius: 999px;
      padding: 7px 16px;
      cursor: pointer;
    }
    .toolbar button:hover {
      background: #115e59;
    }
    .page {
      max-width: 820px;
      margin: 0 auto;
      padding: 24px 20px 36px;
    }
    .report-header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 18px;
      break-after: avoid;
    }
    .brand {
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0f766e;
      margin: 0 0 2px 0;
    }
    h1 {
      font-size: 19pt;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
      line-height: 1.25;
    }
    .meta {
      font-size: 9.5pt;
      color: #334155;
      text-align: right;
      line-height: 1.55;
    }
    .meta strong {
      color: #0f172a;
    }
    section {
      margin-bottom: 18px;
    }
    h2 {
      font-size: 12.5pt;
      font-weight: 700;
      color: #0f172a;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 4px;
      margin: 0 0 8px 0;
      break-after: avoid;
    }
    .subtext {
      font-size: 9pt;
      color: #475569;
      margin: 0 0 8px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5pt;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    thead th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 600;
    }
    tr {
      break-inside: avoid;
    }
    .cell-label {
      width: 30%;
      font-weight: 600;
      color: #0f172a;
    }
    .cell-confirmed {
      color: #0f172a;
    }
    .cell-tbc {
      color: #64748b;
      font-style: italic;
    }
    .brief-body {
      white-space: pre-wrap;
      word-wrap: break-word;
      overflow-wrap: anywhere;
      font-family: "Sora", "Noto Sans Tamil", "Noto Sans Devanagari", "Nirmala UI", "Latha", system-ui, sans-serif;
      font-size: 10pt;
      line-height: 1.55;
      color: #111827;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px 12px;
      margin: 0;
    }
    .issue-list, .question-list {
      margin: 0;
      padding-left: 18px;
    }
    .list-item {
      margin-bottom: 10px;
      break-inside: avoid;
    }
    .item-title {
      font-size: 10pt;
      color: #0f172a;
      margin-bottom: 3px;
    }
    .tag {
      display: inline-block;
      font-size: 8pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      border: 1px solid #94a3b8;
      border-radius: 3px;
      padding: 0 5px;
      color: #0f172a;
      background: #f1f5f9;
    }
    .quote-list {
      margin: 3px 0 3px 16px;
      padding: 0;
      font-size: 9pt;
      color: #334155;
    }
    .note {
      font-size: 9pt;
      color: #475569;
      margin: 2px 0 0 0;
    }
    .empty {
      font-size: 9.5pt;
      color: #64748b;
      font-style: italic;
      margin: 0;
    }
    @media (max-width: 560px) {
      .meta {
        text-align: left;
      }
      .page {
        padding: 18px 14px 28px;
      }
    }
    @media print {
      .toolbar {
        display: none !important;
      }
      .page {
        max-width: none;
        padding: 0;
      }
      html, body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>To save as PDF, choose <strong>Print &gt; Save as PDF</strong> (or press Ctrl+P / Cmd+P).</span>
    <button id="print-btn" type="button">Print / Save as PDF</button>
  </div>
  <article class="page">
    <header class="report-header">
      <div>
        <p class="brand">BriefReady</p>
        <h1>${escapeHtml(projectName)}</h1>
      </div>
      <div class="meta">
        <div><strong>Category:</strong> ${escapeHtml(categoryLabel)}</div>
        <div><strong>Date:</strong> ${escapeHtml(generatedDate)}</div>
        <div><strong>Readiness:</strong> <strong>${escapeHtml(String(state.readiness.score))}/100 &middot; ${escapeHtml(state.readiness.verdict)}</strong></div>
      </div>
    </header>

    <section>
      <h2>Confirmed Details Snapshot</h2>
      <p class="subtext">Unconfirmed or conflicting fields remain marked &ldquo;To be confirmed&rdquo;.</p>
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Status / Value</th>
          </tr>
        </thead>
        <tbody>
          ${fieldsRows}
        </tbody>
      </table>
    </section>

    <section>
      <h2>Project Brief${escapeHtml(editedSuffix)}</h2>
      <pre class="brief-body">${escapeHtml(state.briefText)}</pre>
    </section>

    <section>
      <h2>Unresolved Conflicts &amp; Issues (${openIssues.length})</h2>
      ${issuesHtml}
    </section>

    <section>
      <h2>Open Questions (${openQuestions.length})</h2>
      ${questionsHtml}
    </section>
  </article>
  <script>
    (function () {
      var btn = document.getElementById("print-btn");
      if (btn) {
        btn.addEventListener("click", function () { window.print(); });
      }
    })();
  </script>
</body>
</html>`;
}

export interface ExportPdfResult {
  mode: "opened" | "downloaded_html";
  message: string;
  filename?: string;
}

function downloadHtmlFile(html: string, filename: string): void {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Opens a clean printable HTML page in a new window directly from the click gesture and triggers print.
 * If opening the window or printing is blocked, downloads a self-contained .html file instead.
 */
export function exportBriefAsPdf(state: AgentState): ExportPdfResult {
  const html = buildPrintableBriefHtml(state);
  const filename = buildPrintableFilename(state);

  let printWin: Window | null = null;
  try {
    printWin = window.open("", "_blank");
  } catch {
    printWin = null;
  }

  if (!printWin || printWin.closed) {
    downloadHtmlFile(html, filename);
    return {
      mode: "downloaded_html",
      filename,
      message:
        "Printing in a new window was blocked, so the brief was downloaded as an HTML file. Open it in your browser and choose Print > Save as PDF.",
    };
  }

  try {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    try {
      printWin.opener = null;
    } catch {
      // Ignore if environment forbids reassigning opener.
    }
  } catch {
    try {
      printWin.close();
    } catch {
      // Ignore close failure.
    }
    downloadHtmlFile(html, filename);
    return {
      mode: "downloaded_html",
      filename,
      message:
        "Printing in a new window was blocked, so the brief was downloaded as an HTML file. Open it in your browser and choose Print > Save as PDF.",
    };
  }

  try {
    if (typeof printWin.print !== "function") {
      throw new Error("print() unavailable");
    }
    printWin.focus();
    printWin.print();
    return {
      mode: "opened",
      message: "Opened printable brief in a new window. Choose Print > Save as PDF.",
    };
  } catch {
    downloadHtmlFile(html, filename);
    return {
      mode: "downloaded_html",
      filename,
      message:
        "Direct printing was blocked, so the brief was downloaded as an HTML file. Open it in your browser and choose Print > Save as PDF.",
    };
  }
}
