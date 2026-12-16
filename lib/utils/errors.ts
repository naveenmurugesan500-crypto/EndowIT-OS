import { ZodError } from "zod";

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(message: string, code = "INTERNAL_ERROR", statusCode = 500) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code: string; fieldErrors?: Record<string, string[]> };

/** Convert unknown errors into safe, structured ActionResult payloads without hiding errors. */
export function toActionError(error: unknown): ActionResult<never> {
  if (error instanceof AppError) {
    return { ok: false, error: error.message, code: error.code };
  }

  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "_root";
      if (!fieldErrors[key]) fieldErrors[key] = [];
      fieldErrors[key].push(issue.message);
    }
    return {
      ok: false,
      error: error.issues[0]?.message ?? "Validation failed",
      code: "VALIDATION_ERROR",
      fieldErrors,
    };
  }

  if (error instanceof Error) {
    return {
      ok: false,
      error: error.message,
      code: "UNEXPECTED_ERROR",
    };
  }

  return {
    ok: false,
    error: "An unexpected error occurred",
    code: "UNKNOWN_ERROR",
  };
}
