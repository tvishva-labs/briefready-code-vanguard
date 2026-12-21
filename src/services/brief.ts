import type {
  AssumptionGuardItem,
  BriefField,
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

export function buildBriefFields(subFields: Record<SubFieldKey, SubFieldState>): BriefField[] {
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

  return [
    {
      key: "style",
      label: "Style",
      value: fieldValue(subFields.style_reference),
      isConfirmed: isFieldConfirmed(subFields.style_reference),
      flashReplyNumber: subFields.style_reference.updatedAtReply,
    },
    {
      key: "deadline",
      label: "Deadline",
      value: fieldValue(subFields.deadline),
      isConfirmed: isFieldConfirmed(subFields.deadline),
      flashReplyNumber: subFields.deadline.updatedAtReply,
    },
    {
      key: "pages",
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
      label: "Hosting / domain",
      value: fieldValue(subFields.hosting_domain),
      isConfirmed: isFieldConfirmed(subFields.hosting_domain),
      flashReplyNumber: subFields.hosting_domain.updatedAtReply,
    },
    {
      key: "budget",
      label: "Budget",
      value: fieldValue(subFields.budget),
      isConfirmed: isFieldConfirmed(subFields.budget),
      flashReplyNumber: subFields.budget.updatedAtReply,
    },
  ];
}

export function generateDeliverables(points: Point[]): DeliverableItem[] {
  return points
    .filter((p) => p.kind === "requirement" && p.quoteVerified && p.reviewStatus !== "rejected")
    .map((p) => ({
      id: `deliv-${p.id}`,
      text: p.text,
      checked: false,
      sourceLabel: p.sourceLabel,
      pointId: p.id,
    }));
}

export function generateBrief(
  projectType: string,
  points: Point[],
  subFields: Record<SubFieldKey, SubFieldState>,
): { text: string; fields: BriefField[] } {
  const activePoints = points.filter((p) => p.reviewStatus !== "rejected");
  const contextFacts = activePoints.filter((p) => p.kind === "context_fact" && p.quoteVerified);
  const requirements = activePoints.filter((p) => p.kind === "requirement" && p.quoteVerified);

  const hasOrdering = requirements.some((p) =>
    /order|booking|donate|donation|checkout/i.test(`${p.text} ${p.quote}`),
  );

  const fields = buildBriefFields(subFields).map((f) => {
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
