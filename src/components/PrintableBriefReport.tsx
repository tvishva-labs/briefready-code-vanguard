import { CATEGORY_LABELS } from "../data/checklist.ts";
import type { AgentState } from "../types.ts";

interface PrintableBriefReportProps {
  state: AgentState | null;
}

const ISSUE_TYPE_LABEL: Record<string, string> = {
  contradiction: "Conflict",
  tension: "Tension",
  dependency: "Dependency",
  changed_decision: "Changed decision",
};

export function PrintableBriefReport({ state }: PrintableBriefReportProps) {
  if (!state || state.status !== "complete") return null;

  const projectName = state.projectName?.trim() || `${state.projectType || "Project"} Brief`;
  const categoryLabel = state.category ? CATEGORY_LABELS[state.category] : state.projectType || "Website";
  const generatedDate = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const openIssues = (state.issues ?? []).filter((i) => i.status === "open");
  const openQuestions = state.questions;

  return (
    <article
      aria-label="Printable project brief report"
      className="print-only-report"
    >
      <header className="print-report-header">
        <div>
          <p className="print-brand">BriefReady</p>
          <h1 className="print-title">{projectName}</h1>
        </div>
        <div className="print-meta">
          <div>
            <span className="print-meta-label">Category:</span> {categoryLabel}
          </div>
          <div>
            <span className="print-meta-label">Date:</span> {generatedDate}
          </div>
          <div>
            <span className="print-meta-label">Readiness:</span>{" "}
            <strong>
              {state.readiness.score}/100 &middot; {state.readiness.verdict}
            </strong>
          </div>
        </div>
      </header>

      <section className="print-section">
        <h2 className="print-heading">Confirmed Details Snapshot</h2>
        <p className="print-subtext">
          Unconfirmed or conflicting fields remain marked &ldquo;To be confirmed&rdquo;.
        </p>
        <table className="print-table">
          <thead>
            <tr>
              <th>Field</th>
              <th>Status / Value</th>
            </tr>
          </thead>
          <tbody>
            {state.briefFields.map((field) => (
              <tr key={field.key}>
                <td className="print-cell-label">{field.label}</td>
                <td className={field.isConfirmed ? "print-cell-confirmed" : "print-cell-tbc"}>
                  {field.isConfirmed ? field.value : field.value || "To be confirmed"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="print-section">
        <h2 className="print-heading">
          Project Brief{state.briefEdited ? " (Includes Edits)" : ""}
        </h2>
        <pre className="print-brief-body">{state.briefText}</pre>
      </section>

      <section className="print-section">
        <h2 className="print-heading">
          Unresolved Conflicts &amp; Issues ({openIssues.length})
        </h2>
        {openIssues.length === 0 ? (
          <p className="print-empty">No unresolved conflicts or issues.</p>
        ) : (
          <ul className="print-list">
            {openIssues.map((issue) => (
              <li key={issue.id} className="print-list-item">
                <div className="print-item-title">
                  <span className="print-item-tag">
                    {ISSUE_TYPE_LABEL[issue.type] || issue.type}
                  </span>{" "}
                  {issue.plainLanguageExplanation}
                </div>
                {issue.evidenceQuotes.length > 0 && (
                  <ul className="print-quote-list">
                    {issue.evidenceQuotes.map((eq, idx) => (
                      <li key={idx}>
                        &ldquo;{eq.quote}&rdquo; <span>({eq.sourceLabel})</span>
                      </li>
                    ))}
                  </ul>
                )}
                {issue.clarificationQuestion && (
                  <p className="print-item-note">
                    <strong>Clarification question:</strong> {issue.clarificationQuestion}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="print-section">
        <h2 className="print-heading">Open Questions ({openQuestions.length})</h2>
        {openQuestions.length === 0 ? (
          <p className="print-empty">No open questions remaining.</p>
        ) : (
          <ol className="print-ordered-list">
            {openQuestions.map((q, idx) => (
              <li key={q.id} className="print-list-item">
                <div className="print-item-title">
                  <strong>Q{idx + 1}.</strong> [{q.label} &middot;{" "}
                  {q.status === "missing" ? "Missing" : "Unclear"}] {q.question}
                </div>
                <p className="print-item-note">Why this matters: {q.whyItMatters}</p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}
