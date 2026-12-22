import type {
  AssumptionGuardItem,
  BriefField,
  ChecklistApprovalRecord,
  ChecklistId,
  DeliverableItem,
  Point,
  SubFieldKey,
  SubFieldState,
} from "../types.ts";

export function createInitialSubFields(): Record<SubFieldKey, SubFieldState> {
  return {
    budget: {
      key: "budget",
      label: "Budget",
      checklistId: "budget",
      state: "missing",
      value: "To be confirmed",
    },
    deadline: {
      key: "deadline",
      label: "Deadline",
      checklistId: "deadline",
      state: "missing",
      value: "To be confirmed",
    },
    pages: {
      key: "pages",
      label: "Pages",
      checklistId: "pages",
      state: "missing",
      value: "To be confirmed",
    },
    online_payment: {
      key: "online_payment",
      label: "Online payment",
      checklistId: "order_fulfilment_payment",
      state: "missing",
      value: "To be confirmed",
    },
    order_fulfilment: {
      key: "order_fulfilment",
      label: "Order fulfilment",
      checklistId: "order_fulfilment_payment",
      state: "missing",
      value: "To be confirmed",
    },
    payment_at_pickup: {
      key: "payment_at_pickup",
      label: "Payment at pickup",
      checklistId: "order_fulfilment_payment",
      state: "missing",
      value: "To be confirmed",
    },
    product_images: {
      key: "product_images",
      label: "Product images",
      checklistId: "content_provider",
      state: "missing",
      value: "To be confirmed",
    },
    product_text: {
      key: "product_text",
      label: "Product descriptions and text",
      checklistId: "content_provider",
      state: "missing",
      value: "To be confirmed",
    },
    style_reference: {
      key: "style_reference",
      label: "Style",
      checklistId: "style_reference",
      state: "missing",
      value: "To be confirmed",
    },
    hosting_domain: {
      key: "hosting_domain",
      label: "Hosting / domain",
      checklistId: "hosting_domain",
      state: "missing",
      value: "To be confirmed",
    },
  };
}

function fieldValue(sf: SubFieldState): string {
  if (sf.state === "confirmed" || sf.state === "not_required") {
    return sf.value || "Confirmed";
  }
  return "To be confirmed";
}

function isFieldConfirmed(sf: SubFieldState): boolean {
  return sf.state === "confirmed" || sf.state === "not_required";
}

function deriveDynamicPointLabel(pt: Point): string {
  if (pt.clarificationLabel && pt.clarificationLabel.trim()) {
    return pt.clarificationLabel.trim();
  }
  const source = (pt.originalText || pt.text || "").trim();
  const stripped = source
    .replace(/^(?:client\s+(?:wants?|needs?|asks?\s+for)|unclear\s+requirement(?:\s+for)?|need(?:s)?|want(?:s)?|include|make\s+(?:the\s+)?(?:website|site)\s+)/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  const candidate = stripped || source || "Clarified requirement";
  const words = candidate.split(/\s+/).slice(0, 4).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function buildBriefFields(
  subFields: Record<SubFieldKey, SubFieldState>,
  points: Point[] = [],
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
): BriefField[] {
  const paymentParts: string[] = [];
  const paymentConfirmed =
    isFieldConfirmed(subFields.online_payment) ||
    isFieldConfirmed(subFields.order_fulfilment) ||
    isFieldConfirmed(subFields.payment_at_pickup);

  if (paymentConfirmed) {
    paymentParts.push(`Online payment: ${fieldValue(subFields.online_payment)}`);
    paymentParts.push(`Fulfilment: ${fieldValue(subFields.order_fulfilment)}`);
    paymentParts.push(`Payment at pickup: ${fieldValue(subFields.payment_at_pickup)}`);
  }

  const contentParts: string[] = [];
  const contentConfirmed =
    isFieldConfirmed(subFields.product_images) || isFieldConfirmed(subFields.product_text);

  if (contentConfirmed) {
    contentParts.push(`Images: ${fieldValue(subFields.product_images)}`);
    contentParts.push(`Text: ${fieldValue(subFields.product_text)}`);
  }

  const baseFields: BriefField[] = [
    {
      key: "style",
      checklistId: "style_reference",
      label: "Style",
      value: fieldValue(subFields.style_reference),
      isConfirmed: isFieldConfirmed(subFields.style_reference),
      flashReplyNumber: subFields.style_reference.updatedAtReply,
    },
    {
      key: "deadline",
      checklistId: "deadline",
      label: "Deadline",
      value: fieldValue(subFields.deadline),
      isConfirmed: isFieldConfirmed(subFields.deadline),
      flashReplyNumber: subFields.deadline.updatedAtReply,
    },
    {
      key: "pages",
      checklistId: "pages",
      label: "Pages",
      value: fieldValue(subFields.pages),
      isConfirmed: isFieldConfirmed(subFields.pages),
      flashReplyNumber: subFields.pages.updatedAtReply,
    },
    {
      key: "online_ordering",
      label: "Online ordering",
      value: "To be confirmed",
      isConfirmed: false,
    },
    {
      key: "order_fulfilment_payment",
      checklistId: "order_fulfilment_payment",
      label: "Payment / pickup / delivery",
      value: paymentConfirmed ? paymentParts.join(" · ") : "To be confirmed",
      isConfirmed: paymentConfirmed,
      flashReplyNumber: Math.max(
        subFields.online_payment.updatedAtReply ?? 0,
        subFields.order_fulfilment.updatedAtReply ?? 0,
        subFields.payment_at_pickup.updatedAtReply ?? 0,
      ) || undefined,
    },
    {
      key: "content_provider",
      checklistId: "content_provider",
      label: "Content (images, text)",
      value: contentConfirmed ? contentParts.join(" · ") : "To be confirmed",
      isConfirmed: contentConfirmed,
      flashReplyNumber: Math.max(
        subFields.product_images.updatedAtReply ?? 0,
        subFields.product_text.updatedAtReply ?? 0,
      ) || undefined,
    },
    {
      key: "hosting_domain",
      checklistId: "hosting_domain",
      label: "Hosting / domain",
      value: fieldValue(subFields.hosting_domain),
      isConfirmed: isFieldConfirmed(subFields.hosting_domain),
      flashReplyNumber: subFields.hosting_domain.updatedAtReply,
    },
    {
      key: "budget",
      checklistId: "budget",
      label: "Budget",
      value: fieldValue(subFields.budget),
      isConfirmed: isFieldConfirmed(subFields.budget),
      flashReplyNumber: subFields.budget.updatedAtReply,
    },
  ];

  // Dynamically apply any approved built-in checklist decision using its stable checklistId
  const appliedBaseFields = baseFields.map((field) => {
    if (!field.checklistId) return field;
    const approval = checklistApprovals[field.checklistId];
    if (approval && approval.reviewStatus === "approved" && approval.value.trim()) {
      return {
        ...field,
        value: approval.value.trim(),
        isConfirmed: true,
      };
    }
    return field;
  });

  // Dynamically include user-clarified, verified items that do not map to a fixed checklist field
  const dynamicResolvedFields: BriefField[] = points
    .filter(
      (p) =>
        p.clarifiedByUser &&
        !p.checklistId &&
        p.kind !== "unclear" &&
        p.quoteVerified &&
        p.reviewStatus !== "rejected",
    )
    .map((p) => ({
      key: `point-${p.id}`,
      label: deriveDynamicPointLabel(p),
      value: p.clarifiedValue || p.text,
      isConfirmed: true,
    }));

  return [...appliedBaseFields, ...dynamicResolvedFields];
}

export function generateDeliverables(
  points: Point[],
  existingDeliverables: DeliverableItem[] = [],
): DeliverableItem[] {
  const checkedByPointId = new Map(existingDeliverables.map((d) => [d.pointId, d.checked]));
  return points
    .filter((p) => p.kind === "requirement" && p.quoteVerified && p.reviewStatus !== "rejected")
    .map((p) => ({
      id: `deliv-${p.id}`,
      text: p.text,
      checked: checkedByPointId.get(p.id) ?? false,
      sourceLabel: p.sourceLabel,
      pointId: p.id,
    }));
}

export function generateBrief(
  projectType: string,
  points: Point[],
  subFields: Record<SubFieldKey, SubFieldState>,
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
): { text: string; fields: BriefField[] } {
  const activePoints = points.filter((p) => p.reviewStatus !== "rejected");
  const contextFacts = activePoints.filter((p) => p.kind === "context_fact" && p.quoteVerified);
  const requirements = activePoints.filter((p) => p.kind === "requirement" && p.quoteVerified);

  const hasOrdering = requirements.some((p) =>
    /order|booking|donate|donation|checkout/i.test(`${p.text} ${p.quote}`),
  );

  const fields = buildBriefFields(subFields, points, checklistApprovals).map((f) => {
    if (f.key === "online_ordering" && hasOrdering) {
      const match = requirements.find((p) =>
        /order|booking|donate|donation|checkout/i.test(`${p.text} ${p.quote}`),
      );
      return {
        ...f,
        value: match ? match.text : "Confirmed",
        isConfirmed: true,
      };
    }
    return f;
  });

  const reviewedCount = activePoints.filter((p) => p.reviewStatus === "approved").length +
    points.filter((p) => p.reviewStatus === "rejected").length;
  const totalCount = points.length;

  const lines: string[] = [
    "# Project Brief",
    "",
    `## Project`,
    `Type: ${projectType || "Website"}`,
    "",
    `## Context`,
    ...(contextFacts.length > 0
      ? contextFacts.map((p) => `- ${p.text} ("${p.quote}")`)
      : ["- To be confirmed"]),
    "",
    `## Confirmed requirements`,
    ...(requirements.length > 0
      ? requirements.map((p) => `- ${p.text} ("${p.quote}")`)
      : ["- To be confirmed"]),
    "",
    `## Key decisions`,
    ...fields.map((f) => `- ${f.label}: ${f.value}`),
    "",
    "---",
    `Built from confirmed points only. Reviewed ${reviewedCount} of ${totalCount} items.`,
  ];

  return { text: lines.join("\n"), fields };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findSectionRange(lines: string[], headingTitle: string): { start: number; end: number } | null {
  const headingRegex = new RegExp(`^##\\s+${escapeRegExp(headingTitle)}\\s*$`, "i");
  const start = lines.findIndex((line) => headingRegex.test(line.trim()));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^##\s+/.test(trimmed) || trimmed === "---") {
      end = i;
      break;
    }
  }
  return { start, end };
}

function upsertBulletInSection(
  lines: string[],
  sectionTitle: string,
  newBullet: string,
  matchCandidates: string[],
): string[] {
  const range = findSectionRange(lines, sectionTitle);
  if (!range) {
    return [...lines, "", `## ${sectionTitle}`, newBullet];
  }

  const next = [...lines];
  const bodySlice = next.slice(range.start + 1, range.end);

  // Replace existing line for this exact point if present
  const existingIdx = bodySlice.findIndex((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("-")) return false;
    return matchCandidates.some((cand) => cand && trimmed.includes(cand));
  });
  if (existingIdx !== -1) {
    next[range.start + 1 + existingIdx] = newBullet;
    return next;
  }

  // Avoid duplicate identical bullet
  if (bodySlice.some((line) => line.trim() === newBullet.trim())) {
    return next;
  }

  // Replace "- To be confirmed" placeholder if it is present in this section
  const tbcIdx = bodySlice.findIndex((line) => /^-\s+to be confirmed\s*$/i.test(line.trim()));
  if (tbcIdx !== -1) {
    next[range.start + 1 + tbcIdx] = newBullet;
    return next;
  }

  // Insert right before trailing blank lines inside this section
  let insertAt = range.end;
  while (insertAt > range.start + 1 && next[insertAt - 1].trim() === "") {
    insertAt -= 1;
  }
  next.splice(insertAt, 0, newBullet);
  return next;
}

/**
 * Synchronizes the Markdown Brief editor with updated confirmed decisions and points.
 * When the user has manually edited the Markdown Brief, only the affected field lines
 * and newly confirmed point bullets are patched so unrelated manual edits are preserved.
 */
export function syncMarkdownBrief(
  currentText: string,
  prevFields: BriefField[],
  nextFields: BriefField[],
  prevPoints: Point[],
  nextPoints: Point[],
  generatedText: string,
  briefEdited: boolean,
): string {
  if (!briefEdited || !currentText.trim()) {
    return generatedText;
  }

  let lines = currentText.split("\n");
  const prevFieldMap = new Map(prevFields.map((f) => [f.key, f]));

  // 1. Update changed or newly added key-decision lines inside "## Key decisions"
  for (const field of nextFields) {
    const prev = prevFieldMap.get(field.key);
    const changed = !prev || prev.value !== field.value || prev.isConfirmed !== field.isConfirmed;
    if (!changed) continue;

    const targetLine = `- ${field.label}: ${field.value}`;
    const range = findSectionRange(lines, "Key decisions");
    if (!range) {
      lines = [...lines, "", "## Key decisions", targetLine];
      continue;
    }

    const labelRegex = new RegExp(`^-\\s*${escapeRegExp(field.label)}\\s*:`, "i");
    let replaced = false;
    for (let i = range.start + 1; i < range.end; i++) {
      if (labelRegex.test(lines[i].trim())) {
        lines[i] = targetLine;
        replaced = true;
        break;
      }
    }
    if (!replaced) {
      let insertAt = range.end;
      while (insertAt > range.start + 1 && lines[insertAt - 1].trim() === "") {
        insertAt -= 1;
      }
      lines.splice(insertAt, 0, targetLine);
    }
  }

  // 2. Add or update confirmed requirement/context bullets without disturbing unrelated lines
  const prevPointMap = new Map(prevPoints.map((p) => [p.id, p]));
  for (const pt of nextPoints) {
    const prev = prevPointMap.get(pt.id);
    const isNowConfirmed = pt.kind !== "unclear" && pt.quoteVerified && pt.reviewStatus !== "rejected";
    const wasConfirmed =
      prev && prev.kind !== "unclear" && prev.quoteVerified && prev.reviewStatus !== "rejected";

    if (isNowConfirmed && (!wasConfirmed || prev?.text !== pt.text || prev?.quote !== pt.quote)) {
      const sectionTitle = pt.kind === "context_fact" ? "Context" : "Confirmed requirements";
      const bullet = `- ${pt.text} ("${pt.quote}")`;
      const matchCandidates = [prev?.text, prev?.originalText, pt.originalText].filter(
        (c): c is string => Boolean(c && c.trim().length > 0),
      );
      lines = upsertBulletInSection(lines, sectionTitle, bullet, matchCandidates);
    } else if (wasConfirmed && !isNowConfirmed) {
      // Remove line for a point that was rejected/reverted
      const sectionTitle = prev.kind === "context_fact" ? "Context" : "Confirmed requirements";
      const range = findSectionRange(lines, sectionTitle);
      if (range) {
        const oldBullet = `- ${prev.text} ("${prev.quote}")`;
        const idx = lines.findIndex(
          (line, i) => i > range.start && i < range.end && line.trim() === oldBullet.trim(),
        );
        if (idx !== -1) {
          lines.splice(idx, 1);
          const updatedRange = findSectionRange(lines, sectionTitle);
          if (
            updatedRange &&
            lines.slice(updatedRange.start + 1, updatedRange.end).every((l) => !l.trim())
          ) {
            lines.splice(updatedRange.start + 1, 0, "- To be confirmed");
          }
        }
      }
    }
  }

  return lines.join("\n");
}

/**
 * Assumption Guard: shows plain-language refusals ONLY when relevant to the analysed text.
 */
export function buildAssumptionGuard(
  originalText: string,
  points: Point[],
  subFields: Record<SubFieldKey, SubFieldState>,
): AssumptionGuardItem[] {
  const items: AssumptionGuardItem[] = [];
  const lower = originalText.toLowerCase();

  const orderingMentioned =
    /\border/i.test(lower) ||
    points.some((p) => p.kind === "requirement" && /\border/i.test(`${p.text} ${p.quote}`));
  const paymentResolved =
    subFields.online_payment.state === "confirmed" ||
    subFields.online_payment.state === "not_required";
  const fulfilmentResolved = subFields.order_fulfilment.state === "confirmed";

  if (orderingMentioned && (!paymentResolved || !fulfilmentResolved)) {
    items.push({
      id: "guard-ordering",
      title: "Online ordering without payment or delivery details",
      message:
        "'Place orders online' does not mean online payment. Payment, pickup and delivery are still To be confirmed.",
    });
  }

  if (/\b(asap|quickly|soon)\b/i.test(lower) && subFields.deadline.state !== "confirmed") {
    items.push({
      id: "guard-deadline",
      title: "Urgency without a calendar date",
      message: "No date was given, so no deadline is assumed.",
    });
  }

  if (
    /\b(modern|simple|attractive|nice|professional|clean|luxury|premium)\b/i.test(lower) &&
    subFields.style_reference.state !== "confirmed"
  ) {
    items.push({
      id: "guard-style",
      title: "Subjective style adjectives",
      message: "Style words were not turned into a design direction.",
    });
  }

  if (
    /\b(photos?|images?|pictures?)\b/i.test(lower) &&
    /\b(later|soon|eventually|tbd|next month|next week)\b/i.test(lower)
  ) {
    items.push({
      id: "guard-content",
      title: "Content mentioned without firm handoff date",
      message: "Image delivery date unknown; no content timeline is assumed.",
    });
  }

  return items;
}
