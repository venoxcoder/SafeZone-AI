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

export interface GeoProperties {
  shapeID?: string;
  shapeName?: string;
  shapeISO?: string;
  shapeType?: string;
  region?: string | null;
}

export interface GeoFeature {
  type: "Feature";
  geometry: GeoJSON.Geometry;
  properties: GeoProperties;
}

export interface GeoFeatureCollection {
  type: "FeatureCollection";
  features: GeoFeature[];
}

export interface GeoBoundaries {
  type: "FeatureCollectionSet";
  regions: GeoFeatureCollection;
  districts: GeoFeatureCollection;
  source: string;
}

export interface GeoSummary {
  id: string;
  name: string;
  level: "ADM1" | "ADM2" | string;
  region?: string | null;
  iso?: string | null;
}

export interface LocateResult {
  lat: number;
  lon: number;
  region: GeoSummary | null;
  district: GeoSummary | null;
}

export interface DistrictReports {
  feature: GeoSummary;
  reports: PublicReportMarker[];
  total: number;
}

export interface PublicReportMarker {
  id: string;
  report_number: string;
  category: string;
  ai_category: string | null;
  status: string;
  priority: string;
  ai_priority: string | null;
  latitude: number | null;
  longitude: number | null;
  location_text: string | null;
  district_name: string | null;
  mahalla_name: string | null;
  created_at: string | null;
}

export interface MarkersResponse {
  items: PublicReportMarker[];
  total: number;
}

export interface MapPoi {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  address: string | null;
  phone: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
}

export interface DistrictRiskItem {
  feature_id: string;
  name: string;
  region: string | null;
  level: "GRAY" | "GREEN" | "YELLOW" | "ORANGE" | "RED";
  score: number;
  verified_events: number;
  reports_total: number;
  reports_open: number;
  last_event_at: string | null;
}

export interface DistrictRiskResponse {
  items: DistrictRiskItem[];
  days: number | null;
  generated_at: string;
}

export interface NewsPublic {
  id: string;
  title: string;
  category: string;
  occurred_at: string;
  latitude: number | null;
  longitude: number | null;
  district_id: string | null;
  district_name: string | null;
  region_id: string | null;
  source_name: string;
}

export interface NewsEventAdmin {
  id: string;
  title: string;
  description: string | null;
  source_name: string;
  source_url: string | null;
  source_reliability: "LOW" | "MEDIUM" | "HIGH";
  source_type?: "CITIZEN" | "OFFICER" | "EXTERNAL";
  author_id?: string | null;
  author_role?: string | null;
  photos?: string[];
  false_reason?: string | null;
  category: string;
  occurred_at: string;
  latitude: number | null;
  longitude: number | null;
  district_id: string | null;
  district_name: string | null;
  region_id: string | null;
  status: "PENDING" | "RAW" | "ANALYZED" | "PENDING_REVIEW" | "UNDER_REVIEW" | "VERIFIED" | "REJECTED" | "FALSE_INFORMATION" | "ARCHIVED";
  ai_is_safety: boolean | null;
  ai_category: string | null;
  ai_confidence: number | null;
  ai_summary: string | null;
  verified_at: string | null;
  reject_reason: string | null;
  created_at: string;
}

export interface MapStats {
  reports_total: number;
  reports_open: number;
  reports_resolved: number;
  reports_by_category: Record<string, number>;
  reports_by_status: Record<string, number>;
  pois_total: number;
  sos_open?: number;
}

export interface SosMapEvent {
  id: string;
  kind: "CITIZEN_SOS" | "OFFICER_BACKUP";
  category: string | null;
  description: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  status: "CREATED" | "SENT" | "ACKNOWLEDGED" | "CLOSED";
  created_at: string | null;
}

export interface MahallaGeoProperties {
  id: string;
  name: string;
  district: string | null;
  official_color: string | null;
  ai_color: string;
  ai_score: number;
  officer_color: string | null;
  assessment_status: string | null;
  status?: string;
  has_inspector?: boolean;
  inspector_name?: string | null;
  inspector_phone?: string | null;
  last_verified_at?: string | null;
}

export interface MahallaGeoFeature {
  type: "Feature";
  geometry: GeoJSON.Geometry;
  properties: MahallaGeoProperties;
}

export interface MahallaGeoJSON {
  type: "FeatureCollection";
  features: MahallaGeoFeature[];
}

export interface MahallaContact {
  id: string;
  kind: string;
  name: string;
  title: string | null;
  phone: string | null;
  address: string | null;
  hours: string | null;
  is_verified: boolean;
  sort_order: number;
}

export interface MahallaBrief {
  id: string;
  name: string;
  district_id: string;
  district_name: string | null;
  region: string | null;
  official_color: string | null;
  has_boundary: boolean;
  status?: string;
  has_inspector?: boolean;
}

export interface InspectorBrief {
  id: string;
  full_name: string;
  position: string | null;
  photo_url: string | null;
  official_work_phone: string | null;
  official_work_email: string | null;
  office_address: string | null;
  reception_schedule: string | null;
  status: string;
}

export interface PreventionInspector {
  id: string;
  full_name: string;
  photo_url: string | null;
  position: string | null;
  official_work_phone: string | null;
  official_work_email: string | null;
  office_address: string | null;
  reception_schedule: string | null;
  responsibilities: string | null;
  appointment_information: string | null;
  status: string;
  last_verified_at: string | null;
  mahallas: { id: string; name: string; district_name: string | null }[];
  created_at: string;
  updated_at: string;
}

export interface AiAssessment {
  score: number;
  color: string;
  confidence: string;
  report_count: number;
  factors: { key: string; value: number | string }[];
}

export interface OfficerAssessment {
  id: string;
  mahalla_id: string;
  officer_id: string;
  officer_name: string | null;
  color: string;
  explanation: string;
  problems: unknown[];
  photo_urls: unknown[];
  status: string;
  is_current: boolean;
  created_at: string;
}

export interface MahallaDetail {
  id: string;
  name: string;
  district_id: string;
  district_name: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
  official_address: string | null;
  chairman_name: string | null;
  official_phone: string | null;
  official_email: string | null;
  working_hours: string | null;
  public_services: string[];
  official_color: string | null;
  official_note: string | null;
  status: string;
  last_verified_at: string | null;
  information_source: string | null;
  is_active: boolean;
  has_boundary: boolean;
  geometry: GeoJSON.Geometry | null;
  ai_assessment: AiAssessment;
  current_assessment: OfficerAssessment | null;
  contacts: MahallaContact[];
  inspectors: InspectorBrief[];
  unresolved_reports: Report[];
  territory_officer_id: string | null;
  territory_officer_name: string | null;
}

export interface TerritoryOut {
  mahalla: MahallaBrief;
  ai_assessment: AiAssessment;
  current_assessment: OfficerAssessment | null;
  history: OfficerAssessment[];
}

export interface MahallaListOut {
  items: MahallaBrief[];
  total: number;
}

export interface LocateMahallaOut {
  lat: number;
  lon: number;
  mahalla: MahallaBrief | null;
  reason: "matched" | "no_boundary_data" | "outside_known_mahallas";
  boundaries_available: boolean;
}

export interface LocationContext {
  lat: number;
  lon: number;
  accuracy: number | null;
  current_mahalla: MahallaBrief | null;
  home_mahalla: MahallaBrief | null;
  is_home_mahalla: boolean | null;
  reason: string;
}

export interface EmergencyEvent {
  id: string;
  kind: "CITIZEN_SOS" | "OFFICER_BACKUP";
  category: string | null;
  description: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  status: "CREATED" | "SENT" | "ACKNOWLEDGED" | "CLOSED";
  acknowledged_at: string | null;
  closed_at: string | null;
  created_at: string;
  user_id: string;
  user_name: string | null;
  user_role: string | null;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  username: string;
  role: string;
  home_mahalla_id: string | null;
  avatar_url: string | null;
  notification_prefs: Record<string, boolean>;
  pending_email: string | null;
  created_at: string;
}

export interface GeoDatasetInfo {
  type: string;
  regions: GeoFeatureCollection;
  districts: GeoFeatureCollection;
  source: string;
}

export function fmtDate(iso: string, locale: string): string {
  const tag = locale === "uz-Latn-new" ? "uz-Latn" : locale === "uz-Cyrl" ? "uz-Cyrl" : locale;
  return new Date(iso).toLocaleString(tag, { dateStyle: "medium", timeStyle: "short" });
}

export interface NewsComment {
  id: string;
  text: string;
  is_internal: boolean;
  author_role: string;
  author_name: string;
  created_at: string | null;
}

export interface NewsComplaint {
  id: string;
  news_id: string;
  news_title: string;
  news_status: string | null;
  complainant: string;
  reason: string;
  details: string | null;
  status: string;
  resolution: string | null;
  created_at: string | null;
}

export interface ModerationStats {
  pending: number;
  under_review: number;
  verified: number;
  rejected: number;
  false_information: number;
  archived: number;
  open_complaints: number;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string | null;
}
