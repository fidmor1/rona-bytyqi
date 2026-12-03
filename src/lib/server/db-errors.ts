/** Maps 'RB_<CODE>: detail' exceptions raised by the database functions. */
export interface DbBusinessError {
  code: string;
  detail: string;
}

export function parseDbError(error: { message?: string } | null | undefined): DbBusinessError | null {
  const m = error?.message?.match(/RB_([A-Z_]+):?\s*(.*)$/s);
  if (!m) return null;
  return { code: m[1], detail: m[2]?.trim() ?? "" };
}
