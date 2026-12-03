import type { ReturnStatus } from "@/lib/types";

export const RETURN_STATUS_LIST: ReturnStatus[] = ["requested", "approved", "rejected", "in_transit", "received", "refunded", "closed"];

/** Wording used in the customer e-mail, per storefront language. */
export const RETURN_STATUS_TEXT: Record<"en" | "sq", Record<ReturnStatus, string>> = {
  en: {
    requested: "Received — we are reviewing it",
    approved: "Approved",
    rejected: "Not approved",
    in_transit: "On its way back to us",
    received: "Received at our atelier",
    refunded: "Refunded",
    closed: "Closed",
  },
  sq: {
    requested: "E pranuar — po e shqyrtojmë",
    approved: "E miratuar",
    rejected: "Nuk u miratua",
    in_transit: "Në rrugë drejt nesh",
    received: "E pranuar në atelienë tonë",
    refunded: "E rimbursuar",
    closed: "E mbyllur",
  },
};

export const CONDITION_LABELS: Record<string, string> = {
  as_new: "As new — can be sold again",
  minor_defect: "Minor defect",
  damaged: "Damaged",
  not_received: "Not received",
};

/** Which statuses the owner may move a return to from each status. */
export const RETURN_TRANSITIONS: Record<ReturnStatus, ReturnStatus[]> = {
  requested: ["approved", "rejected"],
  approved: ["in_transit", "received", "rejected"],
  in_transit: ["received"],
  received: ["refunded", "closed"],
  refunded: ["closed"],
  rejected: ["closed"],
  closed: [],
};
