/**
 * Sanitize user search input before embedding inside PostgREST `.or(...)` / `.ilike` filter expressions.
 * Prevents comma/parenthesis filter syntax errors and wildcard abuse.
 */
export function sanitizePostgrestSearch(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/[%_,()*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}
