export type ErrorCode = "UNAUTHORIZED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "CONFLICT" | "RATE_LIMITED" | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION: 422, CONFLICT: 409, RATE_LIMITED: 429, INTERNAL: 500,
};

/** User-facing error. `message` is Arabic and safe to show. */
export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public fields?: Record<string, string>) {
    super(message);
  }
  get status() { return STATUS[this.code]; }
}

export const unauthorized = (m = "يرجى تسجيل الدخول للمتابعة") => new AppError("UNAUTHORIZED", m);
export const forbidden = (m = "ليست لديك صلاحية لتنفيذ هذا الإجراء") => new AppError("FORBIDDEN", m);
export const notFound = (m = "العنصر المطلوب غير موجود") => new AppError("NOT_FOUND", m);
export const invalid = (m: string, fields?: Record<string, string>) => new AppError("VALIDATION", m, fields);
export const conflict = (m: string) => new AppError("CONFLICT", m);
