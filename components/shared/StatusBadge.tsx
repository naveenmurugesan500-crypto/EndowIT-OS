import { Badge, type BadgeProps } from "@/components/ui/badge";

const STATUS_VARIANTS: Record<string, BadgeProps["variant"]> = {
  active: "success",
  completed: "success",
  paid: "success",
  approved: "success",
  present: "success",
  won: "success",
  enrolled: "success",
  offered: "success",
  joined: "success",
  good: "success",
  graded: "success",
  issued: "success",
  waived: "success",
  posted: "success",
  reconciled: "success",
  recovered: "success",
  acknowledged: "success",
  confirmed: "success",
  connected: "success",
  succeeded: "success",
  delivered: "success",
  read: "success",
  available: "success",
  retrying: "warning",
  token_expiring: "warning",
  skipped_opt_out: "default",
  duplicate: "default",
  disconnected: "default",
  error: "danger",
  failed: "danger",
  transferred: "info",
  in_progress: "info",
  returned: "default",
  fair: "info",
  maintenance: "warning",
  expiring_soon: "warning",
  expired: "danger",
  archived: "default",
  new: "primary",
  new_lead: "primary",
  upcoming: "primary",
  scheduled: "primary",
  published: "primary",
  probation: "primary",
  assigned: "info",
  ongoing: "info",
  partially_recovered: "info",
  open: "info",
  contacted: "info",
  pitched: "info",
  qualified: "info",
  shortlisted: "info",
  allocated: "info",
  submitted: "info",
  invoiced: "info",
  online: "info",
  hybrid: "primary",
  offline: "default",
  reversed: "warning",
  unreconciled: "warning",
  pending: "warning",
  unpaid: "warning",
  interested: "warning",
  follow_up: "warning",
  partially_paid: "warning",
  counseling_scheduled: "warning",
  proposal_sent: "warning",
  late: "warning",
  leave: "warning",
  on_hold: "warning",
  retest: "warning",
  half_day: "warning",
  paused: "warning",
  draft: "default",
  closed: "default",
  inactive: "default",
  not_interested: "default",
  rnr: "default",
  cancelled: "default",
  refunded: "default",
  overdue: "danger",
  lost: "danger",
  resigned: "default",
  terminated: "danger",
  rejected: "danger",
  revoked: "danger",
  absent: "danger",
  missed: "danger",
  dropped: "danger",
  needs_repair: "danger",
  retired: "danger",
  disposed: "danger",
  locked: "danger",
  void: "danger",
};

interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

/** Render a standardized semantic status pill for any module state. */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const normalized = status.toLowerCase();
  const variant = STATUS_VARIANTS[normalized] ?? "default";
  const display =
    label ??
    normalized
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");

  return (
    <Badge variant={variant} className={className}>
      {display}
    </Badge>
  );
}
