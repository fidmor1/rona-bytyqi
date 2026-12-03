"use client";
export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="no-print fixed right-6 top-6 rounded-sm bg-ink px-5 py-2.5 text-xs uppercase tracking-[0.16em] text-ivory shadow-lg hover:bg-charcoal">
      Print / Save as PDF
    </button>
  );
}
