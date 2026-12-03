/** Production stages shown on the board (shared by server pages and client cards). */
export const STAGES: { value: string; label: string }[] = [
  { value: "awaiting_production", label: "Waiting to start" },
  { value: "cutting", label: "Cutting" },
  { value: "sewing", label: "Sewing" },
  { value: "finishing", label: "Finishing" },
  { value: "quality_control", label: "Quality check" },
  { value: "ready_for_dispatch", label: "Ready to ship" },
];
