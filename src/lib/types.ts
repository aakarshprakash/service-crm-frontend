export type Role =
  | 'super_admin' | 'admin' | 'coordinator' | 'accountant' | 'head_engineer' | 'hr_executive' | 'store_keeper' | 'service_tracker'
  | 'staff' | 'technician' | 'customer';

/** Roles a company admin can give staff, in the order they are offered. */
export const STAFF_ROLES: Role[] = ['technician', 'staff', 'head_engineer', 'coordinator', 'service_tracker', 'accountant', 'store_keeper', 'hr_executive', 'admin'];

/** What each staff role can do, shown when choosing a role. */
export const ROLE_SUMMARY: Record<string, string> = {
  admin: 'Everything in the company, including settings and users.',
  coordinator: 'Customers, jobs and assignment, team, attendance and leave.',
  accountant: 'Accounts, cash close, payments, expenses, stock and payroll.',
  head_engineer: 'Supervises technicians: all jobs and assignment, team, attendance and leave, stock view.',
  hr_executive: 'Employees, attendance corrections, leave approval and payroll.',
  store_keeper: 'Stock and assets: items, stock in/out, issuing parts.',
  service_tracker: 'Call centre: customers and jobs, follow-ups, reports, and technicians’ cancel and resume requests.',
  technician: 'Technician app: own jobs, visits, punch, cash and parts.',
  staff: 'Only their own attendance: punch in and out, leave, salary advance and payslips.',
};
export type JobStatus = 'open' | 'in_progress' | 'pending' | 'part_pending' | 'cancel_requested' | 'completed' | 'cancelled';
export type Priority = 'low' | 'medium' | 'high';
export type PaymentMethod = 'cash' | 'upi' | 'cheque' | 'bank_transfer' | 'credit' | 'online';

export interface TenantInfo {
  id: number;
  name: string;
  slug: string;
  status: string;
  timezone: string;
  currency: string;
  trial_ends_at: string | null;
  online_payments: boolean;
  portal_enabled: boolean;
  tutorial_mode: boolean;
  idle_timeout_minutes?: number;
  require_signature?: boolean;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  role_label: string;
  branch_id: number | null;
  customer_id: number | null;
  punch_status: 'in' | 'out';
  punched_at: string | null;
  two_factor_enabled: boolean;
  two_factor_method?: 'app' | 'email' | null;
  /** The company can switch two-step sign-in off in Settings. */
  two_factor_allowed?: boolean;
  /** Signed in with a temporary password set by an admin: must choose their own first. */
  must_change_password?: boolean;
  abilities: string[];
  impersonating: boolean;
  tenant: TenantInfo | null;
}

export interface Named {
  id: number;
  name: string;
}

export interface Customer {
  id: number;
  crm_id: string | null;
  name: string;
  phone: string;
  alt_phone: string | null;
  email: string | null;
  gstin?: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  lat: number | null;
  lng: number | null;
  location_updated_at?: string | null;
  location_source?: 'customer' | 'office' | 'technician' | null;
  branch_id: number | null;
  branch?: Named | null;
  jobs_count?: number;
  products?: CustomerProduct[];
  created_at: string;
}

export interface CustomerProduct {
  id: number;
  customer_id: number;
  product_id: number | null;
  /** The model as typed, e.g. by the technician from the unit's label. */
  model_no?: string | null;
  /** The unit's brand / product type – set even when the exact model isn't known yet. */
  brand_id?: number | null;
  category_id?: number | null;
  serial_no: string | null;
  outdoor_serial_no: string | null;
  purchase_date: string | null;
  warranty_type: string | null;
  warranty_expiry: string | null;
  dealer_id: number | null;
  under_warranty?: boolean;
  product?: { id: number; model_name: string; brand?: Named | null; category?: Named | null } | null;
  brand?: Named | null;
  category?: Named | null;
  dealer?: Named | null;
}

/** "LLOYD 1.5T INV-18", or "LLOYD · INVERTER AC (model not set)" while only the brand is known. */
export function unitLabel(p?: CustomerProduct | null): string {
  if (!p) return '';
  const brand = p.product?.brand?.name ?? p.brand?.name;
  if (p.model_no) return [brand, p.model_no].filter(Boolean).join(' ');
  return [brand, p.category?.name].filter(Boolean).join(' · ') || 'Product';
}

export interface Visit {
  id: number;
  signer_name?: string | null;
  signed_at?: string | null;
  job_id: number;
  technician_id: number;
  visit_date: string;
  service_type: string;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  status: string;
  action_taken_id: number | null;
  service_summary: string | null;
  labour_charge: number;
  spare_charge: number;
  total_charge: number;
  payment_method: PaymentMethod | null;
  amount_collected: number;
  location_lat: number | null;
  location_lng: number | null;
  technician?: Named;
  action_taken?: Named | null;
  assisted_staff?: Named | null;
  inventory_usage?: Usage[];
  charges?: VisitCharge[];
  invoice_id?: number | null;
  images?: JobImage[];
  job?: { id: number; crm_call_id: string };
}

/** A bill line that isn't from stock: a charge (bill head or typed in), or a part typed in by name. */
export interface VisitCharge {
  id: number;
  type: 'service' | 'part';
  bill_head_id: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  under_warranty?: boolean;
  job_part_id?: number | null;
}

export interface BillHead { id: number; name: string; amount: number }

export interface Usage {
  id: number;
  item_id: number;
  quantity: number;
  unit_price: number;
  total_price: number;
  from_technician_stock?: boolean;
  item?: { id: number; code: string; name: string; type: string; unit_of_measure: string; hsn_code?: string | null };
}

export interface VoiceNote {
  id: number;
  job_visit_id: number | null;
  duration_seconds: number;
  url: string;
  created_at: string;
  uploader?: Named | null;
}

export interface ExpenseClaim {
  id: number;
  user_id: number;
  job_id: number | null;
  expense_category_id: number;
  claim_date: string;
  amount: number;
  /** The part their office wallet pays; only the rest comes off what they hand over. */
  wallet_amount?: number;
  paid_from: 'cash_in_hand' | 'own_money';
  description: string | null;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  decided_at: string | null;
  decision_note: string | null;
  cash_close_id: number | null;
  created_at: string;
  user?: Named & { role?: string };
  category?: Named | null;
  job?: { id: number; crm_call_id: string } | null;
  decider?: Named | null;
  cash_close?: { id: number; close_date: string; status: string } | null;
}

export interface JobImage {
  id: number;
  job_visit_id: number | null;
  type: string;
  url: string;
  original_name: string | null;
  created_at: string;
}

export interface Payment {
  id: number;
  invoice_id: number;
  amount: number;
  method: PaymentMethod;
  receipt_number: string | null;
  reference_no: string | null;
  status: string;
  paid_at: string | null;
  remarks: string | null;
  collector?: Named | null;
  /** Who typed it in; null on payments from before this was kept. */
  enterer?: Named | null;
  cash_close_id: number | null;
}

export interface InvoiceItem {
  id: number;
  type: 'service' | 'part';
  item_id: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  /** The line's own GST rate on a counter bill; null: the part's rate, else Settings → GST. */
  gst_rate?: number | null;
  /** HSN typed on a part line; null: the price-list item's. */
  hsn_code?: string | null;
  total: number;
  item?: { id: number; code: string; name: string; unit_of_measure: string; unit_price?: number; gst_rate?: number | string | null; hsn_code?: string | null } | null;
}

export interface GstLine {
  type: string;
  description: string;
  hsn: string | null;
  qty: number;
  gross: number;
  discount: number;
  net: number;
  gst_rate: number;
  unit_taxable: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
}

export interface GstSummaryRow {
  hsn: string | null;
  gst_rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
}

export interface EstimateItem {
  id: number;
  type: 'service' | 'part';
  item_id: number | null;
  /** The item or service name. */
  description: string;
  /** Longer description printed under the name, e.g. the equipment specification. */
  details: string | null;
  quantity: number;
  /** Nos, Mtr, Set… For a part from the price list, its unit unless changed. */
  unit: string | null;
  unit_price: number;
  /** The line's GST rate; null takes the rate from Settings → GST (or the part's own rate). */
  gst_rate: number | null;
  /** HSN typed on a part line; null: the price-list item's. */
  hsn_code: string | null;
  total: number;
  item?: { id: number; code: string; name: string; unit_of_measure: string; hsn_code?: string | null } | null;
}

/** What a job will cost, given to the customer before the work. Never moves stock or money. */
export interface Estimate {
  id: number;
  estimate_number: string;
  customer_id: number;
  customer_product_id: number | null;
  job_id: number | null;
  branch_id: number | null;
  status: 'draft' | 'sent' | 'approved' | 'rejected';
  /** Still open after its last valid day. */
  is_expired: boolean;
  estimate_date: string;
  valid_until: string | null;
  subject: string | null;
  notes: string | null;
  terms: string | null;
  total_service_charge: number;
  total_spare_charge: number;
  discount_amount: number;
  total_amount: number;
  is_gst: boolean;
  /** True: the rates typed include GST. False: they are before GST and GST is added on top. */
  prices_include_gst: boolean;
  /** Whether the company signature and stamp print on this estimate. */
  show_signature: boolean;
  customer_gstin: string | null;
  /** The tax worked out per line when saved; each line's rate is the one actually used. */
  gst_breakup?: { lines?: { gst_rate: number; tax?: number; net?: number }[] } | null;
  place_of_supply: string | null;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  sent_at: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  /** Opens the PDF without signing in: what is sent to the customer. */
  share_url?: string;
  customer?: Pick<Customer, 'id' | 'name' | 'phone'> & Partial<Customer>;
  customer_product?: CustomerProduct | null;
  job?: { id: number; crm_call_id: string; status?: JobStatus } | null;
  branch?: Named | null;
  creator?: Named | null;
  decider?: Named | null;
  items?: EstimateItem[];
}

export interface Invoice {
  id: number;
  job_id: number | null;
  source: 'job' | 'walk_in';
  customer_id: number;
  invoice_number: string;
  total_service_charge: number;
  total_spare_charge: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  is_credit: boolean;
  notes: string | null;
  generated_at: string;
  /** GST tax invoice: taxable + taxes = total. */
  is_gst?: boolean;
  /** True: the prices include GST (every job bill). False: GST exclusive, added on top (counter bills only). */
  prices_include_gst?: boolean;
  taxable_amount?: number;
  cgst_amount?: number;
  sgst_amount?: number;
  igst_amount?: number;
  place_of_supply?: string | null;
  customer_gstin?: string | null;
  gst_breakup?: { lines: GstLine[]; summary: GstSummaryRow[] } | null;
  customer?: Customer;
  creator?: Named | null;
  items?: InvoiceItem[];
  job?: { id: number; crm_call_id: string; status?: JobStatus; technician?: Named | null; visits?: Visit[] };
  branch?: Named | null;
  payments?: Payment[];
  pay_link?: string;
  /** On a job: made or edited by the office, so a visit's charges go on another bill. */
  by_office?: boolean;
  /** Made by the office before the visit, unpaid: the technician's bill starts with it and takes its number. */
  is_prebill?: boolean;
  upi?: { account_id: number; name: string; vpa: string; payee_name: string; amount: number; link: string } | null;
}

/** A part ordered for a job. `status` is chosen in the Order part dialog and can be changed later. */
export interface JobPart {
  id: number;
  part_name: string;
  /** Maker's or supplier's code for the part; jobs can be searched by it. */
  part_code?: string | null;
  status: 'to_order' | 'ordered' | 'reordered' | 'partly_received' | 'received' | 'returned' | 'cancelled';
  /** Whether the part is covered by warranty; null = not said. */
  coverage: 'warranty' | 'non_warranty' | null;
  /** What the order cost, in minor units. */
  cost: number | null;
  quantity_needed: number | null;
  quantity_ordered: number | null;
  quantity_received: number | null;
  ordered_on: string | null;
  expected_on: string | null;
  received_on: string | null;
  supplier: string | null;
  reference: string | null;
}

export interface Job {
  id: number;
  /** The company's own job number, e.g. AJ26120251. */
  crm_call_id: string;
  /** The brand's complaint number, if any. Searchable; never the job number. */
  external_call_id?: string | null;
  customer_id: number;
  customer_product_id: number | null;
  branch_id: number | null;
  service_location_id: number | null;
  complaint_type_id: number | null;
  complaint_summary_id: number | null;
  complaint_details: string | null;
  /** Formatted details (sanitised HTML) when entered with the editor. */
  complaint_details_html?: string | null;
  /** Free text, searched from the Jobs list. */
  product_category?: string | null;
  /** Collected from the customer, usually by the technician. */
  customer_satisfaction_code?: string | null;
  /** When the customer's feedback was taken (their code, a portal rating, or the office's tick). */
  feedback_taken_at?: string | null;
  /** The staff member who marked the feedback collected; empty for older jobs and portal ratings. */
  feedback_taken_by?: number | null;
  feedback_note?: string | null;
  feedback_taker?: Named | null;
  /** Completed, with the customer's feedback still to come: the job stays in the technician's app. */
  feedback_pending?: boolean;
  priority: Priority;
  call_type: string;
  status: JobStatus;
  /** Which part a part-pending job is waiting for, and since when. */
  part_pending_note?: string | null;
  part_pending_at?: string | null;
  service_type: string | null;
  scheduled_at: string | null;
  assigned_technician_id: number | null;
  parent_job_id: number | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  /** Set while a technician's cancellation waits for an admin. */
  cancel_requested_by?: number | null;
  cancel_requested_at?: string | null;
  cancel_requester?: Named | null;
  /** Left pending / part pending: the next visit waits for the office (Settings → Technician app). */
  needs_resume_approval?: boolean;
  resume_requested_at?: string | null;
  resume_request_note?: string | null;
  resume_approved_at?: string | null;
  created_at: string;
  call_age_days: number | null;
  customer?: Customer;
  customer_product?: CustomerProduct | null;
  branch?: Named | null;
  service_location?: Named | null;
  complaint_type?: Named | null;
  complaint_summary?: Named | null;
  technician?: (Named & { phone?: string }) | null;
  creator?: Named | null;
  visits?: Visit[];
  images?: JobImage[];
  voice_notes?: VoiceNote[];
  status_history?: { id: number; status: JobStatus; remarks: string | null; changed_at: string; user?: Named | null }[];
  /** Parts the office ordered for this job (Order part). */
  parts?: JobPart[];
  /** Job list only: how many parts, how many still to order and how many not yet arrived. */
  parts_count?: number;
  parts_to_order_count?: number;
  parts_waiting_count?: number;
  /** The bill the next visit's charges go on. */
  invoice?: Invoice | null;
  /** Every bill: the one from its visits and any the office made. */
  invoices?: Invoice[];
  review?: { rating: number; comment: string | null } | null;
  parent?: { id: number; crm_call_id: string; status: JobStatus } | null;
  follow_ups?: { id: number; crm_call_id: string; status: JobStatus; scheduled_at: string | null }[];
}

export interface StaffUser {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  /** Extra office roles: they add abilities; the main role still decides the app and home page. */
  extra_roles?: Role[] | null;
  status: 'active' | 'inactive' | 'invited';
  branch_id: number | null;
  branch?: Named | null;
  service_locations?: Named[];
  punch_status: 'in' | 'out';
  last_login_at: string | null;
}

export interface InventoryItem {
  id: number;
  code: string;
  name: string;
  type: 'spare' | 'consumable' | 'common';
  category: string | null;
  hsn_code?: string | null;
  gst_rate?: number | string | null;
  unit_of_measure: string;
  unit_price: number;
  reorder_level: number;
  is_active: boolean;
  stock_total?: number | string | null;
}

export interface Lookups {
  branches: Named[];
  brands: Named[];
  categories: Named[];
  products: { id: number; model_name: string; brand_id: number | null; category_id: number | null; brand?: Named | null }[];
  dealers: Named[];
  complaint_types: Named[];
  complaint_summaries: { id: number; name: string; complaint_type_id: number | null }[];
  action_taken_options: Named[];
  expense_categories: Named[];
  income_categories?: Named[];
  service_locations: { id: number; name: string; city: string | null; pincodes: string | null }[];
  upi_accounts: UpiAccount[];
  leave_types: LeaveType[];
  /** Models typed on earlier units, most recent first. */
  model_suggestions: { model_no: string; brand_id: number | null }[];
  /** Working hours staff can be put on. */
  /** weekly_offs: the shift's days off (ISO weekdays, 7 = Sunday); null = Sunday. */
  shifts?: { id: number; name: string; start_time: string; end_time: string; grace_minutes: number; weekly_offs?: number[] | null; is_default: boolean }[];
  /** Photo sections on a visit, set by the company under Settings. */
  photo_types?: { key: string; label: string }[];
  /** Names of sections since removed, for the photos already taken under them. */
  photo_labels?: Record<string, string>;
  /** From how many days an unfinished job shows amber, orange ("old") and red. */
  job_age: JobAgeSettings;
  /** Whether staff can choose GST / non-GST on a bill, and what a walk-in bill starts as. */
  billing: {
    gst_registered: boolean;
    /** False when the company GSTIN fails its check digit (a placeholder or a typo). */
    gstin_valid?: boolean;
    walkin_bills: 'gst' | 'non_gst';
    job_bills?: 'gst' | 'non_gst' | null;
    /** Settings → GST rates: on service charges, and on parts without their own rate. */
    service_rate?: number;
    part_rate?: number;
    /** The SAC code printed on service lines. */
    service_sac?: string;
    /** Settings → GST: how a new estimate starts, and whether its rates are typed before or including GST. */
    estimates?: 'gst' | 'non_gst' | null;
    estimate_prices?: 'before_gst' | 'include_gst' | null;
    /** Settings → GST: whether the prices on a counter bill include GST or have it added on top. */
    walkin_prices?: 'before_gst' | 'include_gst' | null;
    /** The same for bills from technician visits (the technician can change a new bill). */
    job_prices?: 'before_gst' | 'include_gst' | null;
  };
  /** The company signature and stamp: whether they are uploaded, and whether a new estimate shows them by default. */
  signature?: {
    has_signature: boolean;
    has_stamp: boolean;
    on_estimates: boolean;
  };
  /** Permanent delete of test entries is switched on right now (Settings → Preferences). */
  hard_delete?: boolean;
  /** Bills can be edited right now (Settings → Preferences → Edit invoices). */
  invoice_edit?: boolean;
  /** Settings → Preferences → Jobs: the office may edit a completed job / set a job's status, with a reason. */
  job_edit_completed?: boolean;
  job_manual_status?: boolean;
  /** Jobs without a technician blink in the Jobs list. */
  job_blink_unassigned?: boolean;
  /** The office can make a job's invoice before the visit. */
  job_pre_invoice?: boolean;
  /** What visits are charged for, with the usual amount (paise). */
  bill_heads?: BillHead[];
  tech_app?: { show_leave: boolean; gst_bills?: boolean };
}

export interface JobAgeSettings {
  warning: number;
  old: number;
  critical: number;
}

export interface UpiAccount {
  id: number;
  name: string;
  vpa: string;
  payee_name: string;
  branch_id: number | null;
  is_default: boolean;
}

export interface LeaveType {
  id: number;
  name: string;
  code: string | null;
  annual_quota: number;
  is_paid: boolean;
}

export interface LeaveRequest {
  id: number;
  user_id: number;
  leave_type_id: number | null;
  from_date: string;
  to_date: string;
  half_day: boolean;
  days: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  user?: Named & { role?: Role };
  type?: Named & { code?: string | null };
  decider?: Named | null;
}

export interface LeaveBalance {
  leave_type: { id: number; name: string; code: string | null; is_paid: boolean };
  quota: number;
  used: number;
  pending: number;
  remaining: number | null;
}

export type DayStatus = 'present' | 'half_day' | 'absent' | 'leave' | 'unpaid_leave' | 'holiday' | 'weekly_off' | 'not_joined' | 'future';

export interface AttendanceDay {
  date?: string;
  status: DayStatus;
  code: string;
  in: string | null;
  out: string | null;
  minutes: number;
  outside: boolean;
  leave_type?: string | null;
  holiday?: string | null;
  adjusted: boolean;
  note?: string | null;
  late_minutes?: number;
  early_minutes?: number;
  extra_minutes?: number;
  shift?: { name: string; start: string; end: string } | null;
  /** The company's short-day rule turned this day into a half day or absent. */
  short_day?: boolean;
  /** A weekly off or holiday. */
  off_day?: boolean;
  /** The day uses times from an approved punch correction. */
  corrected?: boolean;
  /** Closed by the automatic punch out: counted to shift end only, until corrected. */
  auto_out?: boolean;
}

export interface AttendanceSummary {
  present: number;
  half_days: number;
  absent: number;
  paid_leave: number;
  unpaid_leave: number;
  holidays: number;
  weekly_offs: number;
  not_joined: number;
  minutes: number;
  late_days?: number;
  late_minutes?: number;
  early_days?: number;
  early_minutes?: number;
  extra_minutes?: number;
}

export type SalaryCalc = 'fixed' | 'percent_basic' | 'percent_gross';

export interface SalaryComponent {
  name: string;
  type: 'earning' | 'deduction';
  amount: number;
  /** Absent on salaries saved before percentages existed. */
  calc?: SalaryCalc;
  percent?: number | null;
}

export interface SalaryComponentMaster {
  id: number;
  name: string;
  type: 'earning' | 'deduction';
  calc: SalaryCalc;
  amount: number;
  percent: number;
  is_active: boolean;
}

export type EmployeeStage = 'onboarding' | 'active' | 'notice' | 'exited';

export interface EmployeeProfile {
  id: number;
  user_id: number;
  employee_code: string | null;
  designation: string | null;
  department: string | null;
  date_of_joining: string | null;
  date_of_leaving: string | null;
  monthly_salary: number;
  components: SalaryComponent[] | null;
  /** This person's own days off; null = the same as their shift. */
  weekly_offs: number[] | null;
  shift_id?: number | null;
  /** False: paid unless on leave, without punching. */
  track_attendance?: boolean;
  bank_name: string | null;
  bank_account: string | null;
  ifsc: string | null;
  pan: string | null;
  uan: string | null;
  stage: EmployeeStage;
  /** Null when only the gross was entered (before basic pay was kept apart). */
  basic_salary: number | null;
  employment_type: string | null;
  probation_ends_on: string | null;
  date_of_birth: string | null;
  personal_email: string | null;
  address: string | null;
  blood_group: string | null;
  emergency_name: string | null;
  emergency_relation: string | null;
  emergency_phone: string | null;
  esi_no: string | null;
  resigned_on: string | null;
  exit_type: string | null;
  exit_reason: string | null;
  shift?: Named | null;
}

export interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  /** Ticked by itself from the records. */
  auto: boolean;
  manual: boolean;
  detail: string | null;
  at: string | null;
  by: string | null;
  /** Must be settled before an exit is completed. */
  blocks: boolean;
}

export interface EmployeeDocument {
  id: number;
  type: string;
  type_label: string;
  title: string | null;
  expires_on: string | null;
  filename: string;
  mime: string | null;
  size: number;
  created_at: string;
  uploader?: Named | null;
}

export interface SalaryAdvance {
  id: number;
  user_id: number;
  requested_amount: number;
  amount: number;
  outstanding: number;
  recovered: number;
  reason: string | null;
  status: 'requested' | 'approved' | 'rejected' | 'cancelled' | 'paid' | 'closed';
  months: number;
  monthly_amount: number;
  recover_from: string | null;
  decision_note: string | null;
  paid_on: string | null;
  payment_method: string | null;
  created_at: string;
  user?: Named & { role?: Role };
  decider?: Named | null;
  monthly_salary?: number;
  recoveries?: { id: number; amount: number; recovered_on: string | null; month: string | null; payroll_run_id: number | null; draft: boolean }[];
}

export interface EmployeeDetail {
  user: { id: number; name: string; email: string | null; phone: string | null; role: Role; status: string; branch: string | null; last_login_at: string | null };
  profile: EmployeeProfile;
  checklist: ChecklistItem[];
  balances: LeaveBalance[];
  revisions: { id: number; effective_from: string; basic_salary: number | null; monthly_salary: number; reason: string | null; applied: boolean; creator?: Named | null }[];
  documents: EmployeeDocument[];
  document_types: Record<string, string>;
  advances: SalaryAdvance[];
  payslips: Payslip[];
  assets: { id: number; asset_code: string; name: string; serial_no: string | null }[];
}

export interface Payslip {
  id: number;
  payroll_run_id: number;
  user_id: number;
  days_in_month: number;
  working_days: number;
  present_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  absent_days: number;
  holidays: number;
  weekly_offs: number;
  lop_days: number;
  gross: number;
  earnings: { name: string; amount: number }[] | null;
  deductions: { name: string; amount: number }[] | null;
  lop_amount: number;
  bonus: number;
  other_deduction: number;
  net_pay: number;
  note: string | null;
  /** rule: worked out from the attendance rules (late arrivals, overtime) on every recalculation. */
  adjustments?: { name: string; type: 'earning' | 'deduction'; amount: number; rule?: 'late' | 'overtime' | null }[] | null;
  advance_recovery?: number;
  advance_outstanding?: number;
  advance_manual?: boolean;
  lop_manual?: boolean;
  employee_code?: string | null;
  designation?: string | null;
  no_bank?: boolean;
  last_salary?: boolean;
  user?: Named & { role?: Role; branch?: Named | null };
  run?: { id: number; month: string; status: string; paid_at: string | null };
}

export interface PayrollRun {
  id: number;
  month: string;
  status: 'draft' | 'finalized' | 'paid';
  total_gross: number;
  total_deductions: number;
  total_net: number;
  finalized_at: string | null;
  paid_at: string | null;
  payment_method: string | null;
  created_at: string;
  payslips_count?: number;
  creator?: Named | null;
  payslips?: Payslip[];
  /** On a draft: who worked that month but isn't on it, and why. */
  missing?: { user_id: number; name: string; reason: 'no_salary' | 'left_out' | 'new' }[];
}

export type AssetStatus = 'available' | 'assigned' | 'under_repair' | 'lost' | 'retired';
export type AssetCondition = 'new' | 'good' | 'fair' | 'poor' | 'damaged';

export interface Asset {
  id: number;
  asset_code: string;
  name: string;
  category: 'tool' | 'vehicle' | 'device' | 'equipment' | 'other';
  brand: string | null;
  model: string | null;
  serial_no: string | null;
  purchase_date: string | null;
  purchase_cost: number | null;
  warranty_expiry: string | null;
  branch_id: number | null;
  status: AssetStatus;
  condition: AssetCondition;
  assigned_to: number | null;
  notes: string | null;
  holder?: (Named & { phone?: string | null }) | null;
  branch?: Named | null;
  assignments?: {
    id: number;
    user?: Named;
    issuer?: Named | null;
    receiver?: Named | null;
    issued_at: string;
    issue_condition: string | null;
    issue_notes: string | null;
    returned_at: string | null;
    return_condition: string | null;
    return_notes: string | null;
  }[];
}

export type ExpenseMethod = 'cash' | 'upi' | 'cheque' | 'bank_transfer';

export interface Expense {
  id: number;
  expense_date: string;
  expense_category_id: number | null;
  amount: number;
  payment_method: ExpenseMethod;
  paid_to: string | null;
  reference_no: string | null;
  description: string | null;
  branch_id: number | null;
  user_id: number | null;
  created_at: string;
  category?: Named | null;
  branch?: Named | null;
  user?: Named | null;
  creator?: Named | null;
}

/** Money received without an invoice (Accounts → Income). */
export interface Income {
  id: number;
  income_date: string;
  income_category_id: number | null;
  amount: number;
  payment_method: ExpenseMethod;
  received_from: string | null;
  phone: string | null;
  reference_no: string | null;
  description: string | null;
  branch_id: number | null;
  user_id: number | null;
  created_at: string;
  category?: Named | null;
  branch?: Named | null;
  user?: Named | null;
}

export interface BooksSummary {
  from: string;
  to: string;
  income: number;
  expense: number;
  net: number;
  income_by_method: Record<string, number>;
  income_by_source: { job: number; walk_in: number; other?: number };
  expense_by_method: Record<string, number>;
  expense_by_category: Record<string, number>;
  cash: { in: number; out: number; net: number };
  series: { date: string; income: number; expense: number }[];
}

export interface DayBookRow {
  at: string;
  kind: string;
  ref: string | null;
  party: string | null;
  details: string | null;
  method: string;
  in: number;
  out: number;
}

export interface CashClose {
  id: number;
  technician_id: number;
  branch_id: number | null;
  close_date: string;
  opening_balance: number;
  total_cash_collected: number;
  total_cheque_collected: number;
  total_digital_collected: number;
  /** Their expenses taken off this close. */
  total_expenses?: number;
  /** Paid by the office and taken in by this close: added to what the technician held. */
  total_advances?: number;
  expected_in_hand: number;
  amount_confirmed: number;
  technician_remarks: string | null;
  amount_verified: number | null;
  discrepancy_amount: number;
  discrepancy_remarks: string | null;
  total_deposited: number;
  closing_balance: number;
  status: 'submitted' | 'verified' | 'closed';
  force_closed: boolean;
  submitted_at: string;
  verified_at: string | null;
  technician?: Named & { phone?: string };
  branch?: Named | null;
  verifier?: Named | null;
  deposits?: { id: number; amount: number; deposited_to: string; reference_no: string | null; deposit_date: string; remarks: string | null; recorder?: Named }[];
}

/** The money in a technician's office wallet. `held`: promised to expenses waiting for approval. */
export interface WalletBalance {
  balance: number;
  held: number;
  available: number;
}

/** One movement of a wallet: money in, money given back, or an expense paid from it. */
export interface WalletRow {
  key: string;
  id: number;
  type: 'topup' | 'return' | 'expense';
  /** Expenses only: one still waiting has not left the wallet yet. */
  status: 'pending' | 'approved' | null;
  date: string;
  amount: number;
  /** The whole bill, when it is an expense: the wallet may pay only part of it. */
  claim_amount: number | null;
  method: ExpenseMethod | null;
  reference_no: string | null;
  category: string | null;
  note: string | null;
  by: string | null;
  call_id: string | null;
}

/** A wallet on one day, shown beside that day's cash. It is in none of the cash figures. */
export interface WalletDay {
  opening: number;
  added: number;
  returned: number;
  spent: number;
  closing: number;
  held: number;
  rows: WalletRow[];
  now: WalletBalance;
}

export interface CashSummaryClaim {
  id: number;
  claim_date: string;
  /** What comes off this hand-over: the bill less what their wallet paid. */
  amount: number;
  /** The whole bill. */
  claim_amount?: number;
  wallet_amount?: number;
  status: 'pending' | 'approved';
  category: string | null;
  job_id?: number | null;
  call_id: string | null;
  description: string | null;
  /** How the bill was paid, when the office recorded it. */
  paid_by?: string | null;
  receipt_url?: string | null;
}

/** Money the office paid a technician: for job expenses, or to settle what it owed them. */
export interface CashAdvanceRow {
  id: number;
  given_on: string;
  amount: number;
  method: 'cash' | 'upi' | 'bank_transfer' | 'cheque';
  reference_no: string | null;
  note: string | null;
  given_by: string | null;
  /** Taken in by a cash close: it can't be removed until that close is reverted. */
  in_close: boolean;
}

export interface CashSummary {
  date: string;
  technician: Named;
  close: CashClose | null;
  opening_balance: number;
  cash: number;
  cheque: number;
  digital: number;
  credit: number;
  /** Their expense claims not rejected (pending ones included): already taken off expected_in_hand. */
  expenses: number;
  expense_claims: CashSummaryClaim[];
  /** Expenses the office entered for this technician: part of `expenses`. `locked` once their handover is checked. */
  office_expenses?: (Omit<Expense, 'created_at' | 'category' | 'branch' | 'user' | 'creator'> & { category: string | null; locked: boolean })[];
  /** Cash the office gave them: added to their balance, their expenses (claims and what the office entered) come off it. Below zero, the office owes them. */
  advances?: number;
  advance_rows?: CashAdvanceRow[];
  /** Their office wallet that day, for information. Null when they never had one. */
  wallet?: WalletDay | null;
  expected_in_hand: number;
  pending_dates: string[];
  /** Cash and cheques taken after the day was handed over: they go on the next hand-over. */
  after_close?: number;
  payments: {
    id: number;
    receipt_number: string | null;
    method: PaymentMethod;
    amount: number;
    reference_no: string | null;
    paid_at: string;
    invoice_id?: number | null;
    invoice_number: string | null;
    job_id?: number | null;
    call_id: string | null;
    customer_id?: number | null;
    customer: string | null;
  }[];
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string | null;
  message: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  type: 'text' | 'number' | 'quantity' | 'money' | 'date' | 'datetime' | 'location';
}

export interface ReportData {
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  summary: Record<string, string | number>;
  truncated: boolean;
}

/** A punch correction a staff member asked for. */
export interface PunchCorrection {
  id: number;
  user_id: number;
  date: string;
  in_time: string;
  out_time: string;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_note: string | null;
  created_at: string;
  user?: { id: number; name: string; role: string };
  decider?: { id: number; name: string } | null;
}
