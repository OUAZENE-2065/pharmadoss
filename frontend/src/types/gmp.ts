export type ModuleFieldType = 'text' | 'textarea' | 'select' | 'date';

export interface ModuleFieldSchema {
  name: string;
  type: ModuleFieldType;
  required: boolean;
  labelFr: string;
  labelEn: string;
  placeholderFr?: string;
  placeholderEn?: string;
  options?: Array<{ value: string; labelFr: string; labelEn: string }>;
  lockedWhen?: { field: string; value: string };
}

export interface GmpModuleDefinition {
  module_id: string;
  code: string;
  titleFr: string;
  titleEn: string;
  descriptionFr: string;
  descriptionEn: string;
  acceptedFileTypes: string[];
  hasSample: boolean;
  sampleFiles: string[];
  defaultInputs: Record<string, string>;
  fields: ModuleFieldSchema[];
}

export interface SourceRef {
  file_id: string;
  file_name: string;
  location_type: 'row' | 'cell' | 'pdf_page';
  location: string;
  bounding_box: null | Record<string, number>;
}

export interface DraftSection {
  section_id: string;
  title: string;
  original_title?: string;
  generated_by: 'DETERMINISTIC' | 'AI';
  verified: boolean;
  content: string;
  original_content: string;
  custom?: boolean;
  removed?: boolean;
  removed_reason?: string;
  removed_at?: string;
  edit_history?: Array<{
    edited_at: string;
    user_id: string;
    user_name: string;
    user_role: string;
    previous_content: string;
    new_content: string;
    previous_title?: string;
    new_title?: string;
    reason: string;
  }>;
  tables: Array<{ headers: string[]; rows: string[][] }>;
  original_tables?: Array<{ headers: string[]; rows: string[][] }>;
  charts: Array<Record<string, unknown>>;
  citations: Array<{
    citation_id: string;
    label: string;
    source_ref: SourceRef;
  }>;
}

export interface RunException {
  exception_id: string;
  source_engine: 'DETERMINISTIC' | 'AI';
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  category: string;
  title: string;
  description: string;
  suggested_action: string;
  confidence?: number;
  verified: boolean;
  decision?: 'CONFIRMED' | 'DISMISSED';
  reason?: string;
  resolved_by?: { id: string; name: string; role: string };
  resolved_at?: string;
  source_ref: SourceRef;
}

export interface StoredFileMeta {
  file_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_at: string;
}

export type PdfFontFamily = 'Helvetica' | 'Times-Roman' | 'Courier';

export interface PdfStyleConfig {
  presetId?: 'pharma_teal' | 'clinical_navy' | 'audit_slate' | 'custom';
  primaryColor: string;
  accentColor: string;
  textColor: string;
  fontFamily: PdfFontFamily;
  fontSize: 9 | 10 | 11;
  headerTitle: string;
  footerText: string;
  tableDensity: 'comfortable' | 'compact';
  showSyntheticWatermark: boolean;
  includeAuditTrail: boolean;
}

export interface RunRecord {
  run_id: string;
  module_id: string;
  created_at: string;
  created_by: { id: string; name: string; role: string };
  inputs: Record<string, string>;
  files: StoredFileMeta[];
  status: 'Draft Ready for QA Review' | 'Exceptions Detected' | 'Pending Pharmacist Sign-Off';
  is_synthetic_data: boolean;
  template_version: string;
  summary: {
    total_checks: number;
    deterministic_flags: number;
    ai_flags: number;
    missing_data_count: number;
  };
  draft_sections: DraftSection[];
  exceptions: RunException[];
  pdf_style?: PdfStyleConfig;
  review_confirmed: boolean;
  signed_by?: { id: string; name: string; role: string };
  signed_at?: string;
  archived?: boolean;
  archived_at?: string;
  archived_reason?: string;
  last_saved_at?: string;
  last_saved_path?: string;
}

export interface AuditEventRecord {
  event_id: string;
  run_id: string;
  timestamp: string;
  user_id: string;
  user_name: string;
  user_role: string;
  action: string;
  details: string;
}

export interface ParsedSheet {
  name: string;
  headers: string[];
  columns: string[];
  rows: Array<{ rowNumber: number; cells: string[] }>;
}

export interface FilePreviewResponse {
  kind: 'spreadsheet' | 'text';
  file_id: string;
  file_name: string;
  sha256: string;
  sheets?: ParsedSheet[];
  text?: string;
}

export interface SavedJsonFileInfo {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface StorageConfigResponse {
  saveDir: string;
  defaultSaveDir: string;
  files: SavedJsonFileInfo[];
}
