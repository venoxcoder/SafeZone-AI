export interface District {
  id: string;
  name: string;
  code: string;
  created_at: string;
}

export interface Report {
  id: string;
  report_number: string;
  category: string;
  ai_category: string | null;
  description: string;
  location_text: string | null;
  latitude: number | null;
  longitude: number | null;
  photo_urls: string[];
  status: string;
  priority: string;
  ai_priority: string | null;
  district_id: string | null;
  district_name: string | null;
  citizen_id: string;
  citizen_name: string | null;
  assigned_officer_id: string | null;
  assigned_officer_name: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface ReportNote {
  id: string;
  body: string;
  author_id: string;
  author_name: string | null;
  created_at: string;
}

export interface ReportHistoryItem {
  id: string;
  old_status: string | null;
  new_status: string;
  changed_by_id: string | null;
  changed_by_name: string | null;
  note: string | null;
  created_at: string;
}

export interface ReportAssignmentItem {
  id: string;
  officer_id: string;
  officer_name: string | null;
  assigned_by_id: string | null;
  assigned_by_name: string | null;
  created_at: string;
}

export interface ReportDetail extends Report {
  notes: ReportNote[];
  history: ReportHistoryItem[];
  assignments: ReportAssignmentItem[];
}

export interface ReportList {
  items: Report[];
  total: number;
  page: number;
  page_size: number;
}

export interface UserAdmin {
  id: string;
  full_name: string;
  email: string;
  username: string;
  role: string;
  is_active: boolean;
  created_at: string;
  district_id: string | null;
  district_name: string | null;
  badge_number: string | null;
  phone: string | null;
  assigned_reports: number;
}

export interface UserList {
  items: UserAdmin[];
  total: number;
  page: number;
  page_size: number;
}

export interface AdminAnalytics {
  total_citizens: number;
  total_officers: number;
  total_admins: number;
  total_reports: number;
  new_reports: number;
  in_progress_reports: number;
  resolved_reports: number;
  reports_by_category: Record<string, number>;
  reports_by_district: Record<string, number>;
  reports_by_status: Record<string, number>;
}

export interface AuditEntry {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  created_at: string;
}

export interface AuditList {
  items: AuditEntry[];
  total: number;
  page: number;
  page_size: number;
}

export function fmtDate(iso: string, locale: string): string {
  const tag = locale === "uz-Latn-new" ? "uz-Latn" : locale === "uz-Cyrl" ? "uz-Cyrl" : locale;
  return new Date(iso).toLocaleString(tag, { dateStyle: "medium", timeStyle: "short" });
}
