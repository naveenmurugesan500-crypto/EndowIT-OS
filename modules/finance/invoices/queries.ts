import { createClient } from "@/lib/supabase/server";
import { sanitizePostgrestSearch } from "@/lib/utils/search";

export interface InvoiceItemView {
  id: string;
  description: string;
  sac_code: string;
  quantity: number;
  unit_price_inr: number;
  discount_inr: number;
  taxable_inr: number;
  tax_rate_pct: number;
  tax_inr: number;
  line_total_inr: number;
}

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  branch_id: string | null;
  branch_code: string;
  branch_name: string;
  student_id: string;
  student_code: string;
  student_name: string;
  enrollment_id: string | null;
  invoice_type: string;
  sac_code: string;
  tax_mode: string;
  gst_type: string;
  tax_rate_pct: number;
  issue_date: string;
  due_date: string;
  subtotal_inr: number;
  discount_inr: number;
  tax_inr: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  total_inr: number;
  paid_inr: number;
  credited_inr: number;
  balance_inr: number;
  status: string;
  place_of_supply_state: string | null;
  student_gstin: string | null;
  payment_terms: string | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  last_emailed_at: string | null;
  notes: string | null;
  journal_entry_id: string | null;
  void_reason: string | null;
  items: InvoiceItemView[];
}

export interface CreditNoteRecord {
  id: string;
  credit_note_number: string;
  invoice_id: string;
  invoice_number: string;
  student_name: string;
  student_code: string;
  branch_code: string;
  issue_date: string;
  subtotal_inr: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  tax_inr: number;
  total_inr: number;
  reason: string;
  journal_entry_id: string | null;
}

export interface UninvoicedEnrollmentOption {
  id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  course_code: string;
  course_title: string;
  batch_code: string;
  branch_id: string;
  branch_code: string;
  branch_state_name: string;
  branch_default_sac: string;
  total_fee_inr: number;
  discount_inr: number;
  net_fee_inr: number;
}

export async function listInvoices(filters?: {
  branchId?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ rows: InvoiceRecord[]; totalCount: number }> {
  const supabase = await createClient();
  const page = Math.max(1, filters?.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, filters?.pageSize ?? 20));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from("invoices")
    .select(
      `
      id, invoice_number, branch_id, student_id, enrollment_id, invoice_type, sac_code,
      tax_mode, gst_type, tax_rate_pct, issue_date, due_date, subtotal_inr, discount_inr, tax_inr,
      cgst_inr, sgst_inr, igst_inr, total_inr, paid_inr, credited_inr, balance_inr,
      status, place_of_supply_state, student_gstin, payment_terms, customer_name, customer_email,
      customer_phone, last_emailed_at, notes, journal_entry_id, void_reason,
      branches(code, name),
      students(student_code, full_name, email, phone),
      invoice_items(
        id, description, sac_code, quantity, unit_price_inr, discount_inr,
        taxable_inr, tax_rate_pct, tax_inr, line_total_inr
      )
    `,
      { count: "exact" }
    )
    .order("issue_date", { ascending: false })
    .order("invoice_number", { ascending: false })
    .range(from, to);

  if (filters?.branchId) query = query.eq("branch_id", filters.branchId);
  if (filters?.status) query = query.eq("status", filters.status);

  const safeSearch = filters?.search ? sanitizePostgrestSearch(filters.search) : "";
  if (safeSearch) {
    query = query.or(`invoice_number.ilike.%${safeSearch}%,notes.ilike.%${safeSearch}%`);
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(`Failed to load invoices: ${error.message}`);
  }

  const rows: InvoiceRecord[] = (data ?? []).map((inv) => {
    const br = Array.isArray(inv.branches) ? inv.branches[0] : inv.branches;
    const st = Array.isArray(inv.students) ? inv.students[0] : inv.students;
    const items = Array.isArray(inv.invoice_items) ? inv.invoice_items : [];

    return {
      id: inv.id,
      invoice_number: inv.invoice_number,
      branch_id: inv.branch_id,
      branch_code: br?.code ?? "MAIN",
      branch_name: br?.name ?? "Main Campus",
      student_id: inv.student_id,
      student_code: st?.student_code ?? "",
      student_name: st?.full_name ?? "Student",
      enrollment_id: inv.enrollment_id,
      invoice_type: inv.invoice_type,
      sac_code: inv.sac_code,
      tax_mode: inv.tax_mode,
      gst_type: inv.gst_type,
      tax_rate_pct: Number(inv.tax_rate_pct ?? 0),
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      subtotal_inr: Number(inv.subtotal_inr ?? 0),
      discount_inr: Number(inv.discount_inr ?? 0),
      tax_inr: Number(inv.tax_inr ?? 0),
      cgst_inr: Number(inv.cgst_inr ?? 0),
      sgst_inr: Number(inv.sgst_inr ?? 0),
      igst_inr: Number(inv.igst_inr ?? 0),
      total_inr: Number(inv.total_inr ?? 0),
      paid_inr: Number(inv.paid_inr ?? 0),
      credited_inr: Number(inv.credited_inr ?? 0),
      balance_inr: Number(inv.balance_inr ?? 0),
      status: inv.status,
      place_of_supply_state: inv.place_of_supply_state,
      student_gstin: inv.student_gstin,
      payment_terms: inv.payment_terms ?? null,
      customer_name: inv.customer_name ?? st?.full_name ?? "Student",
      customer_email: inv.customer_email ?? st?.email ?? null,
      customer_phone: inv.customer_phone ?? st?.phone ?? null,
      last_emailed_at: inv.last_emailed_at ?? null,
      notes: inv.notes,
      journal_entry_id: inv.journal_entry_id,
      void_reason: inv.void_reason,
      items: items.map((it: Record<string, unknown>) => ({
        id: String(it.id),
        description: String(it.description ?? ""),
        sac_code: String(it.sac_code ?? "999293"),
        quantity: Number(it.quantity ?? 1),
        unit_price_inr: Number(it.unit_price_inr ?? 0),
        discount_inr: Number(it.discount_inr ?? 0),
        taxable_inr: Number(it.taxable_inr ?? 0),
        tax_rate_pct: Number(it.tax_rate_pct ?? 0),
        tax_inr: Number(it.tax_inr ?? 0),
        line_total_inr: Number(it.line_total_inr ?? 0),
      })),
    };
  });

  return { rows, totalCount: count ?? 0 };
}

export async function listCreditNotes(branchId?: string): Promise<CreditNoteRecord[]> {
  const supabase = await createClient();
  let query = supabase
    .from("credit_notes")
    .select(
      `
      id, credit_note_number, invoice_id, issue_date, subtotal_inr, cgst_inr, sgst_inr,
      igst_inr, tax_inr, total_inr, reason, journal_entry_id,
      invoices(invoice_number),
      students(student_code, full_name),
      branches(code)
    `
    )
    .order("issue_date", { ascending: false })
    .limit(100);

  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load credit notes: ${error.message}`);

  return (data ?? []).map((cn) => {
    const inv = Array.isArray(cn.invoices) ? cn.invoices[0] : cn.invoices;
    const st = Array.isArray(cn.students) ? cn.students[0] : cn.students;
    const br = Array.isArray(cn.branches) ? cn.branches[0] : cn.branches;
    return {
      id: cn.id,
      credit_note_number: cn.credit_note_number,
      invoice_id: cn.invoice_id,
      invoice_number: inv?.invoice_number ?? "",
      student_name: st?.full_name ?? "",
      student_code: st?.student_code ?? "",
      branch_code: br?.code ?? "MAIN",
      issue_date: cn.issue_date,
      subtotal_inr: Number(cn.subtotal_inr ?? 0),
      cgst_inr: Number(cn.cgst_inr ?? 0),
      sgst_inr: Number(cn.sgst_inr ?? 0),
      igst_inr: Number(cn.igst_inr ?? 0),
      tax_inr: Number(cn.tax_inr ?? 0),
      total_inr: Number(cn.total_inr ?? 0),
      reason: cn.reason,
      journal_entry_id: cn.journal_entry_id,
    };
  });
}

export async function listUninvoicedEnrollments(): Promise<UninvoicedEnrollmentOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select(
      `
      id, student_id, total_fee_inr, discount_inr, net_fee_inr,
      students(student_code, full_name),
      courses(code, title),
      batches(code, branch_id, branches(code, state_name, default_sac_code))
    `
    )
    .is("invoice_id", null)
    .gt("net_fee_inr", 0)
    .not("status", "in", "(cancelled,dropped)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new Error(`Failed to load uninvoiced enrollments: ${error.message}`);

  return (data ?? []).map((enr) => {
    const st = Array.isArray(enr.students) ? enr.students[0] : enr.students;
    const cr = Array.isArray(enr.courses) ? enr.courses[0] : enr.courses;
    const bt = Array.isArray(enr.batches) ? enr.batches[0] : enr.batches;
    const br = bt ? (Array.isArray(bt.branches) ? bt.branches[0] : bt.branches) : null;

    return {
      id: enr.id,
      student_id: enr.student_id,
      student_code: st?.student_code ?? "",
      student_name: st?.full_name ?? "Student",
      course_code: cr?.code ?? "",
      course_title: cr?.title ?? "Course",
      batch_code: bt?.code ?? "",
      branch_id: bt?.branch_id ?? "",
      branch_code: br?.code ?? "MAIN",
      branch_state_name: br?.state_name ?? "Karnataka",
      branch_default_sac: br?.default_sac_code ?? "999293",
      total_fee_inr: Number(enr.total_fee_inr ?? 0),
      discount_inr: Number(enr.discount_inr ?? 0),
      net_fee_inr: Number(enr.net_fee_inr ?? 0),
    };
  });
}

export async function getInvoiceDetail(invoiceId: string) {
  const supabase = await createClient();
  const { data: inv, error } = await supabase
    .from("invoices")
    .select(
      `
      *,
      branches(code, name, address, gstin, state_name),
      students(student_code, full_name, email, phone),
      invoice_items(*)
    `
    )
    .eq("id", invoiceId)
    .maybeSingle();

  if (error || !inv) {
    return null;
  }

  const [{ data: allocations }, { data: credits }, { data: emailLogs }] = await Promise.all([
    supabase
      .from("payment_allocations")
      .select("id, allocated_inr, payments(id, receipt_number, payment_date, payment_mode, reference_no, status)")
      .eq("invoice_id", invoiceId)
      .order("created_at", { ascending: false }),
    supabase
      .from("credit_notes")
      .select("id, credit_note_number, issue_date, total_inr, reason")
      .eq("invoice_id", invoiceId)
      .order("issue_date", { ascending: false }),
    supabase
      .from("document_email_logs")
      .select("id, recipient_email, status, attempts, error_message, sent_at, last_attempt_at")
      .eq("document_type", "invoice")
      .eq("document_id", invoiceId)
      .order("last_attempt_at", { ascending: false })
      .limit(10),
  ]);

  const br = Array.isArray(inv.branches) ? inv.branches[0] : inv.branches;
  const st = Array.isArray(inv.students) ? inv.students[0] : inv.students;
  const items = Array.isArray(inv.invoice_items) ? inv.invoice_items : [];

  return {
    invoice: {
      id: inv.id as string,
      invoice_number: inv.invoice_number as string,
      branch_id: (inv.branch_id as string | null) ?? null,
      branch_code: br?.code ?? "MAIN",
      branch_name: br?.name ?? "Main Campus",
      branch_address: (br?.address as string | null) ?? null,
      branch_gstin: (br?.gstin as string | null) ?? null,
      student_id: inv.student_id as string,
      student_code: st?.student_code ?? "",
      student_name: st?.full_name ?? "Student",
      enrollment_id: (inv.enrollment_id as string | null) ?? null,
      invoice_type: inv.invoice_type as string,
      sac_code: inv.sac_code as string,
      tax_mode: inv.tax_mode as string,
      gst_type: inv.gst_type as string,
      tax_rate_pct: Number(inv.tax_rate_pct ?? 0),
      issue_date: inv.issue_date as string,
      due_date: inv.due_date as string,
      subtotal_inr: Number(inv.subtotal_inr ?? 0),
      discount_inr: Number(inv.discount_inr ?? 0),
      tax_inr: Number(inv.tax_inr ?? 0),
      cgst_inr: Number(inv.cgst_inr ?? 0),
      sgst_inr: Number(inv.sgst_inr ?? 0),
      igst_inr: Number(inv.igst_inr ?? 0),
      total_inr: Number(inv.total_inr ?? 0),
      paid_inr: Number(inv.paid_inr ?? 0),
      credited_inr: Number(inv.credited_inr ?? 0),
      balance_inr: Number(inv.balance_inr ?? 0),
      status: inv.status as string,
      place_of_supply_state: (inv.place_of_supply_state as string | null) ?? null,
      student_gstin: (inv.student_gstin as string | null) ?? null,
      payment_terms: (inv.payment_terms as string | null) ?? null,
      customer_name: (inv.customer_name as string | null) ?? st?.full_name ?? "Student",
      customer_email: (inv.customer_email as string | null) ?? st?.email ?? null,
      customer_phone: (inv.customer_phone as string | null) ?? st?.phone ?? null,
      last_emailed_at: (inv.last_emailed_at as string | null) ?? null,
      notes: (inv.notes as string | null) ?? null,
      journal_entry_id: (inv.journal_entry_id as string | null) ?? null,
      void_reason: (inv.void_reason as string | null) ?? null,
      items: items.map((it: Record<string, unknown>) => ({
        id: it.id as string,
        description: it.description as string,
        sac_code: it.sac_code as string,
        quantity: Number(it.quantity ?? 1),
        unit_price_inr: Number(it.unit_price_inr ?? 0),
        discount_inr: Number(it.discount_inr ?? 0),
        taxable_inr: Number(it.taxable_inr ?? 0),
        tax_rate_pct: Number(it.tax_rate_pct ?? 0),
        tax_inr: Number(it.tax_inr ?? 0),
        line_total_inr: Number(it.line_total_inr ?? 0),
      })),
    },
    payments: (allocations ?? []).map((a) => {
      const p = Array.isArray(a.payments) ? a.payments[0] : a.payments;
      return {
        allocation_id: a.id as string,
        allocated_inr: Number(a.allocated_inr ?? 0),
        receipt_number: p?.receipt_number ?? "REC",
        payment_date: p?.payment_date ?? inv.issue_date,
        payment_mode: p?.payment_mode ?? "other",
        reference_no: p?.reference_no ?? null,
        status: p?.status ?? "posted",
      };
    }),
    creditNotes: (credits ?? []).map((c) => ({
      id: c.id as string,
      credit_note_number: c.credit_note_number as string,
      issue_date: c.issue_date as string,
      total_inr: Number(c.total_inr ?? 0),
      reason: c.reason as string,
    })),
    emailLogs: emailLogs ?? [],
  };
}
