/** Gründe für „Bild melden“ (geteilt von App und Server, darum ohne Abhängigkeiten). */
export const REPORT_REASONS = ['sexual', 'offensive', 'disturbing', 'wrong', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 500;
