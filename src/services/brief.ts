import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import type {
  AssumptionGuardItem,
  BriefField,
  ChecklistApprovalRecord,
  ChecklistId,
  DeliverableItem,
  Point,
  ProjectCategory,
  SubFieldKey,
  SubFieldState,
} from "../types.ts";

function makeSubField(
  key: SubFieldKey,
  label: string,
  checklistId: ChecklistId,
): SubFieldState {
  return {
    key,
    label,
    checklistId,
    state: "missing",
    value: "To be confirmed",
  };
}

export function createInitialSubFields(
  category: ProjectCategory = "website",
): Partial<Record<SubFieldKey, SubFieldState>> {
  if (category === "website") {
    return {
      budget: makeSubField("budget", "Budget", "budget"),
      deadline: makeSubField("deadline", "Deadline", "deadline"),
      pages: makeSubField("pages", "Pages", "pages"),
      online_payment: makeSubField("online_payment", "Online payment", "order_fulfilment_payment"),
      order_fulfilment: makeSubField("order_fulfilment", "Order fulfilment", "order_fulfilment_payment"),
      payment_at_pickup: makeSubField("payment_at_pickup", "Payment at pickup", "order_fulfilment_payment"),
      product_images: makeSubField("product_images", "Product images", "content_provider"),
      product_text: makeSubField("product_text", "Product descriptions and text", "content_provider"),
      style_reference: makeSubField("style_reference", "Style", "style_reference"),
      hosting_domain: makeSubField("hosting_domain", "Hosting / domain", "hosting_domain"),
    };
  }

  const out: Partial<Record<SubFieldKey, SubFieldState>> = {};
  for (const item of getChecklistForCategory(category)) {
    if (item.subFields && item.subFields.length > 0) {
      for (const sf of item.subFields) {
        out[sf.key] = makeSubField(sf.key, sf.label, item.id);
      }
    } else {
      const key = item.id as SubFieldKey;
      out[key] = makeSubField(key, item.label, item.id);
    }
  }
  return out;
}

function fieldValue(sf: SubFieldState | undefined): string {
  if (sf && (sf.state === "confirmed" || sf.state === "not_required")) {
    return sf.value || "Confirmed";
  }
  return "To be confirmed";
}

function isFieldConfirmed(sf: SubFieldState | undefined): boolean {
  return Boolean(sf && (sf.state === "confirmed" || sf.state === "not_required"));
}

function deriveDynamicPointLabel(pt: Point): string {
  if (pt.clarificationLabel && pt.clarificationLabel.trim()) {
    return pt.clarificationLabel.trim();
  }
  const source = (pt.originalText || pt.text || "").trim();
  const stripped = source
    .replace(/^(?:client\s+(?:wants?|needs?|asks?\s+for)|unclear\s+requirement(?:\s+for)?|need(?:s)?|want(?:s)?|include|make\s+(?:the\s+)?(?:website|site|app|store)\s+)/i, "")
    .replace(/[.!?]+$/, "")
    .trim();
  const candidate = stripped || source || "Clarified requirement";
  const words = candidate.split(/\s+/).slice(0, 4).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function buildBriefFields(
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  points: Point[] = [],
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
  category: ProjectCategory = "website",
): BriefField[] {
  let baseFields: BriefField[];

  if (category === "website") {
    const op = subFields.online_payment;
    const of = subFields.order_fulfilment;
    const pap = subFields.payment_at_pickup;
    const imgs = subFields.product_images;
    const txt = subFields.product_text;

    const paymentParts: string[] = [];
    const paymentConfirmed =
      isFieldConfirmed(op) || isFieldConfirmed(of) || isFieldConfirmed(pap);

    if (paymentConfirmed) {
      paymentParts.push(`Online payment: ${fieldValue(op)}`);
      paymentParts.push(`Fulfilment: ${fieldValue(of)}`);
      paymentParts.push(`Payment at pickup: ${fieldValue(pap)}`);
    }

    const contentParts: string[] = [];
    const contentConfirmed = isFieldConfirmed(imgs) || isFieldConfirmed(txt);

    if (contentConfirmed) {
      contentParts.push(`Images: ${fieldValue(imgs)}`);
      contentParts.push(`Text: ${fieldValue(txt)}`);
    }

    baseFields = [
      {
        key: "style",
        checklistId: "style_reference",
        label: "Style",
        value: fieldValue(subFields.style_reference),
        isConfirmed: isFieldConfirmed(subFields.style_reference),
        flashReplyNumber: subFields.style_reference?.updatedAtReply,
      },
      {
        key: "deadline",
        checklistId: "deadline",
        label: "Deadline",
        value: fieldValue(subFields.deadline),
        isConfirmed: isFieldConfirmed(subFields.deadline),
        flashReplyNumber: subFields.deadline?.updatedAtReply,
      },
      {
        key: "pages",
        checklistId: "pages",
        label: "Pages",
        value: fieldValue(subFields.pages),
        isConfirmed: isFieldConfirmed(subFields.pages),
        flashReplyNumber: subFields.pages?.updatedAtReply,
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
        flashReplyNumber:
          Math.max(
            op?.updatedAtReply ?? 0,
            of?.updatedAtReply ?? 0,
            pap?.updatedAtReply ?? 0,
          ) || undefined,
      },
      {
        key: "content_provider",
        checklistId: "content_provider",
        label: "Content (images, text)",
        value: contentConfirmed ? contentParts.join(" · ") : "To be confirmed",
        isConfirmed: contentConfirmed,
        flashReplyNumber:
          Math.max(imgs?.updatedAtReply ?? 0, txt?.updatedAtReply ?? 0) || undefined,
      },
      {
        key: "hosting_domain",
        checklistId: "hosting_domain",
        label: "Hosting / domain",
        value: fieldValue(subFields.hosting_domain),
        isConfirmed: isFieldConfirmed(subFields.hosting_domain),
        flashReplyNumber: subFields.hosting_domain?.updatedAtReply,
      },
      {
        key: "budget",
        checklistId: "budget",
        label: "Budget",
        value: fieldValue(subFields.budget),
        isConfirmed: isFieldConfirmed(subFields.budget),
        flashReplyNumber: subFields.budget?.updatedAtReply,
      },
    ];
  } else {
    baseFields = getChecklistForCategory(category).map((item) => {
      if (item.id === "content_provider") {
        const imgs = subFields.product_images;
        const txt = subFields.product_text;
        const confirmed = isFieldConfirmed(imgs) || isFieldConfirmed(txt);
        return {
          key: item.id,
          checklistId: item.id,
          label: item.label,
          value: confirmed
            ? `Images: ${fieldValue(imgs)} · Text: ${fieldValue(txt)}`
            : "To be confirmed",
          isConfirmed: confirmed,
          flashReplyNumber:
            Math.max(imgs?.updatedAtReply ?? 0, txt?.updatedAtReply ?? 0) || undefined,
        };
      }
      const key = item.id as SubFieldKey;
      const sf = subFields[key];
      return {
        key: item.id === "style_reference" ? "style" : item.id,
        checklistId: item.id,
        label: item.id === "style_reference" ? "Style" : item.label,
        value: fieldValue(sf),
        isConfirmed: isFieldConfirmed(sf),
        flashReplyNumber: sf?.updatedAtReply,
      };
    });
  }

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
  blockedChecklistIds: Set<ChecklistId> = new Set(),
): DeliverableItem[] {
  const checkedByPointId = new Map(existingDeliverables.map((d) => [d.pointId, d.checked]));
  return points
    .filter(
      (p) =>
        p.kind === "requirement" &&
        p.quoteVerified &&
        p.reviewStatus === "approved" &&
        !(p.checklistId && blockedChecklistIds.has(p.checklistId)),
    )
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
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
  category: ProjectCategory = "website",
  blockedChecklistIds: Set<ChecklistId> = new Set(),
): { text: string; fields: BriefField[] } {
  const activePoints = points.filter((p) => p.reviewStatus !== "rejected");
  const contextFacts = activePoints.filter((p) => p.kind === "context_fact" && p.quoteVerified);
  const eligibleRequirements = activePoints.filter(
    (p) =>
      p.kind === "requirement" &&
      p.quoteVerified &&
      !(p.checklistId && blockedChecklistIds.has(p.checklistId)),
  );
  const approvedRequirements = eligibleRequirements.filter(
    (p) => p.reviewStatus === "approved",
  );
  const pendingRequirements = eligibleRequirements.filter(
    (p) => p.reviewStatus === "pending",
  );

  const hasOrdering =
    category === "website" &&
    approvedRequirements.some((p) => /order|booking|donate|donation|checkout/i.test(`${p.text} ${p.quote}`));

  const fields = buildBriefFields(subFields, points, checklistApprovals, category).map((f) => {
    if (f.checklistId && blockedChecklistIds.has(f.checklistId)) {
      return {
        ...f,
        value: "Conflict — needs clarification",
        isConfirmed: false,
      };
    }
    if (f.key === "online_ordering" && hasOrdering) {
      const match = approvedRequirements.find((p) =>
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

  const reviewedCount =
    activePoints.filter((p) => p.reviewStatus === "approved").length +
    points.filter((p) => p.reviewStatus === "rejected").length;
  const totalCount = points.length;

  const lines: string[] = [
    "# Project Brief",
    "",
    `## Project`,
    `Type: ${projectType || CATEGORY_LABELS[category]}`,
    "",
    `## Context`,
    ...(contextFacts.length > 0
      ? contextFacts.map((p) => `- ${p.text} ("${p.quote}")`)
      : ["- To be confirmed"]),
    "",
    `## Confirmed requirements`,
    ...(approvedRequirements.length > 0
      ? approvedRequirements.map((p) => `- ${p.text} ("${p.quote}")`)
      : ["- To be confirmed"]),
    "",
    `## Awaiting your review`,
    ...(pendingRequirements.length > 0
      ? pendingRequirements.map((p) => `- ${p.text} ("${p.quote}")`)
      : ["- None"]),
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

type BriefPointSection = "Context" | "Confirmed requirements" | "Awaiting your review";

function getBriefSectionPlaceholder(sectionTitle: BriefPointSection): string {
  return sectionTitle === "Awaiting your review" ? "- None" : "- To be confirmed";
}

function getPointBriefSection(
  p: Point | undefined,
  blockedChecklistIds: Set<ChecklistId>,
): BriefPointSection | null {
  if (!p) return null;
  if (p.reviewStatus === "rejected" || !p.quoteVerified || p.kind === "unclear") return null;
  if (p.kind === "context_fact") return "Context";
  if (p.checklistId && blockedChecklistIds.has(p.checklistId)) return null;
  if (p.reviewStatus === "approved") return "Confirmed requirements";
  if (p.reviewStatus === "pending") return "Awaiting your review";
  return null;
}

function removeBulletsFromSection(
  lines: string[],
  sectionTitle: BriefPointSection,
  bulletsToRemove: string[],
): { lines: string[]; removed: boolean } {
  const range = findSectionRange(lines, sectionTitle);
  if (!range || bulletsToRemove.length === 0) return { lines, removed: false };

  const targetSet = new Set(bulletsToRemove.map((b) => b.trim()).filter(Boolean));
  const next = [...lines];
  let removed = false;

  for (let i = range.end - 1; i > range.start; i--) {
    if (targetSet.has(next[i].trim())) {
      next.splice(i, 1);
      removed = true;
    }
  }

  if (removed) {
    const updatedRange = findSectionRange(next, sectionTitle);
    if (
      updatedRange &&
      next.slice(updatedRange.start + 1, updatedRange.end).every((l) => !l.trim())
    ) {
      next.splice(updatedRange.start + 1, 0, getBriefSectionPlaceholder(sectionTitle));
    }
  }

  return { lines: next, removed };
}

function upsertBulletInSection(
  lines: string[],
  sectionTitle: BriefPointSection,
  newBullet: string,
  matchCandidates: string[],
): string[] {
  const range = findSectionRange(lines, sectionTitle);
  if (!range) {
    const next = [...lines];
    if (sectionTitle === "Awaiting your review") {
      const confirmedRange = findSectionRange(next, "Confirmed requirements");
      if (confirmedRange) {
        let insertAt = confirmedRange.end;
        while (insertAt > confirmedRange.start + 1 && next[insertAt - 1].trim() === "") {
          insertAt -= 1;
        }
        next.splice(insertAt, 0, "", `## ${sectionTitle}`, newBullet);
        return next;
      }
      const keyRange = findSectionRange(next, "Key decisions");
      if (keyRange) {
        next.splice(keyRange.start, 0, `## ${sectionTitle}`, newBullet, "");
        return next;
      }
    }
    return [...next, "", `## ${sectionTitle}`, newBullet];
  }

  const next = [...lines];
  const bodySlice = next.slice(range.start + 1, range.end);

  const existingIdx = bodySlice.findIndex((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("-")) return false;
    return matchCandidates.some((cand) => cand && trimmed.includes(cand));
  });
  if (existingIdx !== -1) {
    next[range.start + 1 + existingIdx] = newBullet;
    return next;
  }

  if (bodySlice.some((line) => line.trim() === newBullet.trim())) {
    return next;
  }

  const placeholderIdx = bodySlice.findIndex((line) =>
    sectionTitle === "Awaiting your review"
      ? /^-\s+(?:none|to be confirmed)\s*$/i.test(line.trim())
      : /^-\s+to be confirmed\s*$/i.test(line.trim()),
  );
  if (placeholderIdx !== -1) {
    next[range.start + 1 + placeholderIdx] = newBullet;
    return next;
  }

  let insertAt = range.end;
  while (insertAt > range.start + 1 && next[insertAt - 1].trim() === "") {
    insertAt -= 1;
  }
  next.splice(insertAt, 0, newBullet);
  return next;
}

/**
 * Synchronizes the Markdown Brief editor with updated confirmed decisions and points.
 */
export function syncMarkdownBrief(
  currentText: string,
  prevFields: BriefField[],
  nextFields: BriefField[],
  prevPoints: Point[],
  nextPoints: Point[],
  generatedText: string,
  briefEdited: boolean,
  blockedChecklistIds: Set<ChecklistId> = new Set(),
): string {
  if (!briefEdited || !currentText.trim()) {
    return generatedText;
  }

  let lines = currentText.split("\n");
  const prevFieldMap = new Map(prevFields.map((f) => [f.key, f]));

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

  const allSections: BriefPointSection[] = [
    "Context",
    "Confirmed requirements",
    "Awaiting your review",
  ];
  const prevPointMap = new Map(prevPoints.map((p) => [p.id, p]));
  for (const pt of nextPoints) {
    const prev = prevPointMap.get(pt.id);
    const nextSection = getPointBriefSection(pt, blockedChecklistIds);
    const newBullet = `- ${pt.text} ("${pt.quote}")`;
    const oldBullet = prev ? `- ${prev.text} ("${prev.quote}")` : "";
    const bulletsToRemove = [oldBullet, newBullet].filter(Boolean);

    let removedFromOther = false;
    for (const sec of allSections) {
      if (sec === nextSection) continue;
      const result = removeBulletsFromSection(lines, sec, bulletsToRemove);
      lines = result.lines;
      if (result.removed) removedFromOther = true;
    }

    if (nextSection) {
      const changed =
        !prev ||
        prev.reviewStatus !== pt.reviewStatus ||
        prev.kind !== pt.kind ||
        prev.quoteVerified !== pt.quoteVerified ||
        prev.text !== pt.text ||
        prev.quote !== pt.quote;

      if (changed || removedFromOther) {
        const matchCandidates = [prev?.text, prev?.originalText, pt.originalText].filter(
          (c): c is string => Boolean(c && c.trim().length > 0),
        );
        lines = upsertBulletInSection(lines, nextSection, newBullet, matchCandidates);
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
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  category: ProjectCategory = "website",
): AssumptionGuardItem[] {
  const items: AssumptionGuardItem[] = [];
  const lower = originalText.toLowerCase();

  if (category === "website") {
    const orderingMentioned =
      /\border/i.test(lower) ||
      points.some((p) => p.kind === "requirement" && /\border/i.test(`${p.text} ${p.quote}`));
    const paymentResolved = isFieldConfirmed(subFields.online_payment);
    const fulfilmentResolved = subFields.order_fulfilment?.state === "confirmed";

    if (orderingMentioned && (!paymentResolved || !fulfilmentResolved)) {
      items.push({
        id: "guard-ordering",
        title: "Online ordering without payment or delivery details",
        message:
          "'Place orders online' does not mean online payment. Payment, pickup and delivery are still To be confirmed.",
      });
    }
  }

  if (category === "mobile_app") {
    if (
      /\b(app|mobile)\b/i.test(lower) &&
      !isFieldConfirmed(subFields.target_platforms)
    ) {
      items.push({
        id: "guard-platforms",
        title: "Mobile platforms not assumed",
        message:
          "Android, iOS, or cross-platform support is not assumed until explicitly stated.",
      });
    }
    if (
      /\b(store|publish|launch)\b/i.test(lower) &&
      !isFieldConfirmed(subFields.store_publishing)
    ) {
      items.push({
        id: "guard-store-accounts",
        title: "Developer store accounts not assumed",
        message:
          "Google Play and Apple Developer account ownership is still To be confirmed.",
      });
    }
  }

  if (category === "ecommerce") {
    if (
      /\b(payment|pay|checkout|sell)\b/i.test(lower) &&
      !isFieldConfirmed(subFields.payment_methods)
    ) {
      items.push({
        id: "guard-ecom-payments",
        title: "Payment gateway not assumed",
        message:
          "Specific payment methods (UPI, card, COD, Razorpay/Stripe) are still To be confirmed.",
      });
    }
    if (
      /\b(tax|gst|invoice)\b/i.test(lower) &&
      !isFieldConfirmed(subFields.tax_invoicing)
    ) {
      items.push({
        id: "guard-ecom-tax",
        title: "Tax and invoicing rules not assumed",
        message:
          "GST rates and automated invoicing remain To be confirmed.",
      });
    }
  }

  if (/\b(asap|quickly|soon)\b/i.test(lower) && subFields.deadline?.state !== "confirmed") {
    items.push({
      id: "guard-deadline",
      title: "Urgency without a calendar date",
      message: "No date was given, so no deadline is assumed.",
    });
  }

  if (
    /\b(modern|simple|attractive|nice|professional|clean|luxury|premium)\b/i.test(lower) &&
    subFields.style_reference?.state !== "confirmed"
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
