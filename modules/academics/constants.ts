export const COURSE_CATEGORIES = [
  { value: "it_development", label: "IT Development" },
  { value: "digital_marketing", label: "Digital Marketing" },
  { value: "data_ai", label: "Data & AI" },
  { value: "cloud_devops", label: "Cloud & DevOps" },
  { value: "design", label: "UI/UX & Design" },
  { value: "other", label: "Other Programs" },
] as const;

export const DELIVERY_MODES = [
  { value: "offline", label: "Offline" },
  { value: "online", label: "Online" },
  { value: "hybrid", label: "Hybrid" },
] as const;

export const STUDENT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On Hold" },
  { value: "completed", label: "Completed" },
  { value: "dropped", label: "Dropped" },
] as const;

export const STUDENT_GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

export const DOCUMENT_TYPES = [
  { value: "id_proof", label: "ID Proof" },
  { value: "marksheet", label: "Marksheet / Certificate" },
  { value: "resume", label: "Resume / CV" },
  { value: "photo", label: "Passport Photo" },
  { value: "offer_letter", label: "Offer / Admission Letter" },
  { value: "other", label: "Other" },
] as const;

export const BATCH_STATUSES = [
  { value: "upcoming", label: "Upcoming" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export const ENROLLMENT_STATUSES = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "completed", label: "Completed" },
  { value: "dropped", label: "Dropped" },
  { value: "cancelled", label: "Cancelled" },
] as const;

export const ENROLLMENT_PAYMENT_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "unpaid", label: "Unpaid" },
  { value: "invoiced", label: "Invoiced" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "paid", label: "Paid" },
  { value: "waived", label: "Waived" },
  { value: "refunded", label: "Refunded" },
] as const;

export const ATTENDANCE_STATUSES = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "late", label: "Late" },
  { value: "leave", label: "Leave" },
] as const;

export const WEEKDAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
  { value: 7, label: "Sunday", short: "Sun" },
] as const;

export const ASSESSMENT_TYPES = [
  { value: "quiz", label: "Quiz" },
  { value: "assignment", label: "Assignment" },
  { value: "practical", label: "Practical Lab" },
  { value: "project", label: "Capstone Project" },
  { value: "final_exam", label: "Final Exam" },
] as const;

export const ASSESSMENT_STATUSES = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
  { value: "closed", label: "Closed" },
] as const;

export const SUBMISSION_STATUSES = [
  { value: "pending", label: "Pending" },
  { value: "submitted", label: "Submitted" },
  { value: "graded", label: "Graded" },
  { value: "absent", label: "Absent" },
  { value: "retest", label: "Retest" },
] as const;

export function getOptionLabel(
  options: ReadonlyArray<{ value: string | number; label: string }>,
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined || value === "") return "—";
  const match = options.find((item) => item.value === value);
  return match ? match.label : String(value);
}
