/**
 * Normalize an Indian mobile number (with or without +91 / 91 / leading 0)
 * to canonical E.164 format (`+91XXXXXXXXXX`) matching `public.normalize_indian_phone`.
 */
export function normalizeIndianPhone(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/[^0-9]/g, "");

  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits[2] ?? "")) {
    return `+91${digits.slice(2)}`;
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits[1] ?? "")) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 10 && /^[6-9]/.test(digits[0] ?? "")) {
    return `+91${digits}`;
  }
  if (digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}
