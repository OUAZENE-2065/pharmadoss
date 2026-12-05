import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as XLSX from 'xlsx';
import { RunStatus } from '../config/app.config';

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

export const DEFAULT_PDF_STYLE: PdfStyleConfig = {
  presetId: 'pharma_teal',
  primaryColor: '#17363b',
  accentColor: '#17675d',
  textColor: '#17363b',
  fontFamily: 'Helvetica',
  fontSize: 9,
  headerTitle: 'Controlled GMP Quality Dossier · Decree No. 22-247',
  footerText: 'Synthetic Demo Data · Decree No. 22-247 / ANPP Traceability Export',
  tableDensity: 'comfortable',
  showSyntheticWatermark: true,
  includeAuditTrail: true,
};

export interface StoredFileMeta {
  file_id: string;
  file_name: string;
  stored_path: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  uploaded_at: string;
}

export interface SourceRef {
  file_id: string;
  file_name: string;
  location_type: 'row' | 'cell' | 'pdf_page';
  location: string;
  bounding_box: null | Record<string, number>;
}

export interface DraftCitation {
  citation_id: string;
  label: string;
  source_ref: SourceRef;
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
  removed_by?: { id: string; name: string; role: string };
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
  citations: DraftCitation[];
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
  comment?: string;
  resolved_by?: { id: string; name: string; role: string };
  resolved_at?: string;
  source_ref: SourceRef;
}

export interface StoredRun {
  run_id: string;
  module_id: string;
  created_at: string;
  created_by: { id: string; name: string; role: string };
  inputs: Record<string, string>;
  files: StoredFileMeta[];
  status: RunStatus;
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
  confirmation_note?: string;
  archived?: boolean;
  archived_at?: string;
  archived_reason?: string;
  archived_by?: { id: string; name: string; role: string };
  last_saved_at?: string;
  last_saved_path?: string;
  snapshot_id?: string;
  ai_raw?: Record<string, unknown>;
}

export interface ParsedSheet {
  name: string;
  headers: string[];
  columns: string[];
  rows: Array<{ rowNumber: number; cells: string[] }>;
}

export interface SavedJsonFileInfo {
  fileName: string;
  fullPath: string;
  sizeBytes: number;
  updatedAt: string;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly dataDir = process.env.PHARMADOSS_DATA_DIR
    ? path.resolve(process.env.PHARMADOSS_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  private readonly uploadsRoot = path.join(this.dataDir, 'uploads');
  private readonly storeFilePath = path.join(this.dataDir, 'store.json');
  private readonly settingsFilePath = path.join(this.dataDir, 'settings.json');
  private readonly defaultSaveDir = path.join(this.dataDir, 'dossiers');
  private readonly archiveDir = path.join(this.dataDir, 'archive');
  private saveDir = this.defaultSaveDir;
  private aiModeOverride: 'mock' | 'live' | null = null;
  private aiBaseUrlOverride: string | null = null;
  private readonly runs = new Map<string, StoredRun>();

  onModuleInit() {
    fs.mkdirSync(this.uploadsRoot, { recursive: true });
    fs.mkdirSync(this.defaultSaveDir, { recursive: true });
    fs.mkdirSync(this.archiveDir, { recursive: true });

    if (fs.existsSync(this.settingsFilePath)) {
      try {
        const cfg = JSON.parse(fs.readFileSync(this.settingsFilePath, 'utf-8'));
        if (cfg?.saveDir && typeof cfg.saveDir === 'string') {
          const candidate = path.resolve(cfg.saveDir);
          fs.mkdirSync(candidate, { recursive: true });
          this.saveDir = candidate;
        }
        if (cfg?.aiMode === 'live' || cfg?.aiMode === 'mock') {
          this.aiModeOverride = cfg.aiMode;
        }
        if (typeof cfg?.aiBaseUrl === 'string' && cfg.aiBaseUrl.trim()) {
          this.aiBaseUrlOverride = cfg.aiBaseUrl.trim().replace(/\/+$/, '');
        }
      } catch {
        this.saveDir = this.defaultSaveDir;
      }
    } else {
      this.persistSettings();
    }

    if (fs.existsSync(this.storeFilePath)) {
      try {
        const raw = fs.readFileSync(this.storeFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const run of parsed) {
            if (run && run.run_id) {
              this.runs.set(run.run_id, run);
            }
          }
        }
      } catch {
        this.runs.clear();
      }
    } else {
      this.persist();
    }
  }

  private persistSettings() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(
      this.settingsFilePath,
      JSON.stringify(
        {
          saveDir: this.saveDir,
          ...(this.aiModeOverride ? { aiMode: this.aiModeOverride } : {}),
          ...(this.aiBaseUrlOverride ? { aiBaseUrl: this.aiBaseUrlOverride } : {}),
        },
        null,
        2,
      ),
      'utf-8',
    );
  }

  getAiRuntimeConfig(): { mode: 'mock' | 'live'; baseUrl: string } {
    const envMode = process.env.AI_MODE === 'live' ? 'live' : 'mock';
    const envUrl = (process.env.AI_BASE_URL || 'https://kodikos-kukm.onrender.com').replace(/\/+$/, '');
    return {
      mode: this.aiModeOverride || envMode,
      baseUrl: this.aiBaseUrlOverride || envUrl,
    };
  }

  setAiRuntimeConfig(mode?: string, baseUrl?: string): { mode: 'mock' | 'live'; baseUrl: string } {
    if (mode === 'live' || mode === 'mock') {
      this.aiModeOverride = mode;
    }
    if (typeof baseUrl === 'string') {
      const cleaned = baseUrl.trim().replace(/\/+$/, '');
      if (cleaned && !/^https?:\/\/.+/i.test(cleaned)) {
        throw new BadRequestException('AI service base URL must start with http:// or https://');
      }
      this.aiBaseUrlOverride = cleaned || null;
    }
    this.persistSettings();
    return this.getAiRuntimeConfig();
  }

  private persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const list = Array.from(this.runs.values());
    fs.writeFileSync(this.storeFilePath, JSON.stringify(list, null, 2), 'utf-8');
  }

  private buildDossierFileName(run: StoredRun): string {
    const rawRef =
      run.inputs?.batch_id ||
      run.inputs?.batch_ids ||
      run.inputs?.affected_batch_ids ||
      run.inputs?.product_code ||
      run.inputs?.sop_title ||
      'dossier';
    const safeRef = String(rawRef)
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'dossier';
    return `${run.module_id}_${safeRef}_${run.run_id}.json`;
  }

  private writeDossierFileToSaveDir(run: StoredRun, auditTrail?: unknown[]): { fullPath: string; fileName: string; savedAt: string } {
    fs.mkdirSync(this.saveDir, { recursive: true });
    const fileName = this.buildDossierFileName(run);
    const fullPath = path.join(this.saveDir, fileName);

    if (run.last_saved_path && run.last_saved_path !== fullPath) {
      try {
        if (path.dirname(run.last_saved_path) === this.saveDir && fs.existsSync(run.last_saved_path)) {
          fs.unlinkSync(run.last_saved_path);
        }
      } catch {
        // Non-blocking cleanup when batch ref was renamed
      }
    }

    const savedAt = new Date().toISOString();
    run.last_saved_at = savedAt;
    run.last_saved_path = fullPath;

    const payload = {
      saved_at: savedAt,
      app: 'PharmaDoss',
      is_synthetic_data: run.is_synthetic_data,
      run,
      ...(auditTrail ? { audit_trail: auditTrail } : {}),
    };
    fs.writeFileSync(fullPath, JSON.stringify(payload, null, 2), 'utf-8');
    return { fullPath, fileName, savedAt };
  }

  getStorageConfig(): { saveDir: string; defaultSaveDir: string; files: SavedJsonFileInfo[] } {
    fs.mkdirSync(this.saveDir, { recursive: true });
    const entries = fs
      .readdirSync(this.saveDir, { withFileTypes: true })
      .filter((d) => d.isFile() && d.name.toLowerCase().endsWith('.json'))
      .map((d) => {
        const fullPath = path.join(this.saveDir, d.name);
        const stat = fs.statSync(fullPath);
        return {
          fileName: d.name,
          fullPath,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    return {
      saveDir: this.saveDir,
      defaultSaveDir: this.defaultSaveDir,
      files: entries,
    };
  }

  setSaveDir(newPathRaw: string): { saveDir: string; defaultSaveDir: string; files: SavedJsonFileInfo[] } {
    const trimmed = (newPathRaw || '').trim();
    if (!trimmed) {
      throw new BadRequestException('A valid local folder path is required.');
    }
    const resolved = path.resolve(trimmed);
    try {
      fs.mkdirSync(resolved, { recursive: true });
      fs.accessSync(resolved, fs.constants.W_OK);
    } catch (err) {
      throw new BadRequestException(
        `Cannot create or write to folder "${resolved}": ${err instanceof Error ? err.message : 'permission error'}`,
      );
    }

    this.saveDir = resolved;
    this.persistSettings();

    // Sync active dossiers into newly chosen folder so user immediately sees their JSONs
    for (const run of this.runs.values()) {
      if (!run.archived) {
        this.writeDossierFileToSaveDir(run);
      }
    }
    this.persist();
    return this.getStorageConfig();
  }

  saveDossierBundle(runId: string, auditTrail: unknown[]) {
    const run = this.getRun(runId);
    const saved = this.writeDossierFileToSaveDir(run, auditTrail);
    this.runs.set(run.run_id, run);
    this.persist();
    return {
      run,
      ...saved,
    };
  }

  saveImmutableFiles(runId: string, uploadedFiles: Express.Multer.File[]): StoredFileMeta[] {
    const runUploadDir = path.join(this.uploadsRoot, runId);
    fs.mkdirSync(runUploadDir, { recursive: true });

    return uploadedFiles.map((file, index) => {
      const fileId = `file_${String(index + 1).padStart(3, '0')}`;
      const safeName = path.basename(file.originalname || `upload_${index + 1}.bin`).replace(/[^a-zA-Z0-9._-]/g, '_');
      const targetPath = path.join(runUploadDir, `${fileId}_${safeName}`);
      fs.writeFileSync(targetPath, file.buffer);
      const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

      return {
        file_id: fileId,
        file_name: file.originalname || safeName,
        stored_path: targetPath,
        mime_type: file.mimetype || 'application/octet-stream',
        size_bytes: file.size || file.buffer.length,
        sha256,
        uploaded_at: new Date().toISOString(),
      };
    });
  }

  saveRun(run: StoredRun): StoredRun {
    if (!run.archived) {
      this.writeDossierFileToSaveDir(run);
    }
    this.runs.set(run.run_id, run);
    this.persist();
    return run;
  }

  getRun(runId: string): StoredRun {
    const run = this.runs.get(runId);
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    return run;
  }

  listRuns(includeArchived = false): StoredRun[] {
    return Array.from(this.runs.values())
      .filter((r) => (includeArchived ? true : !r.archived))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  archiveOrRemoveRun(
    runId: string,
    mode: 'archive' | 'delete',
    actor: { id: string; name: string; role: string },
    reason: string,
    auditTrail: unknown[],
  ): { deleted: boolean; run_id: string; run?: StoredRun } {
    const run = this.getRun(runId);

    if (mode === 'delete' && run.review_confirmed) {
      throw new BadRequestException(
        'Confirmed dossiers cannot be hard-deleted under ALCOA+ rules; use archive mode with a written reason.',
      );
    }

    // Move or clean active dossier file from saveDir
    if (run.last_saved_path && fs.existsSync(run.last_saved_path)) {
      try {
        fs.unlinkSync(run.last_saved_path);
      } catch {
        // Ignore cleanup failure
      }
    }

    fs.mkdirSync(this.archiveDir, { recursive: true });
    const archivePath = path.join(this.archiveDir, `${mode}_${run.run_id}.json`);
    fs.writeFileSync(
      archivePath,
      JSON.stringify(
        {
          archived_at: new Date().toISOString(),
          mode,
          reason,
          actor,
          run,
          audit_trail: auditTrail,
        },
        null,
        2,
      ),
      'utf-8',
    );

    if (mode === 'delete') {
      this.runs.delete(runId);
      this.persist();
      return { deleted: true, run_id: runId };
    }

    run.archived = true;
    run.archived_at = new Date().toISOString();
    run.archived_reason = reason;
    run.archived_by = actor;
    run.last_saved_path = archivePath;
    this.runs.set(run.run_id, run);
    this.persist();
    return { deleted: false, run_id: runId, run };
  }

  restoreRun(runId: string): StoredRun {
    const run = this.getRun(runId);
    run.archived = false;
    run.archived_at = undefined;
    run.archived_reason = undefined;
    run.archived_by = undefined;
    return this.saveRun(run);
  }

  parseSpreadsheetBuffer(buffer: Buffer, fileName: string): ParsedSheet[] {
    const ext = path.extname(fileName).toLowerCase();
    const workbook =
      ext === '.csv'
        ? XLSX.read(buffer.toString('utf-8'), { type: 'string' })
        : XLSX.read(buffer, { type: 'buffer' });

    return workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      });

      const headerRow = (matrix[0] || []).map((cell) => String(cell ?? ''));
      const maxCols = Math.max(
        headerRow.length,
        ...matrix.map((row) => (Array.isArray(row) ? row.length : 0)),
      );
      const columns = Array.from({ length: maxCols }, (_, idx) => this.colIndexToLetter(idx));
      const rows = matrix.slice(1).map((row, i) => ({
        rowNumber: i + 2,
        cells: Array.from({ length: maxCols }, (_, cIdx) => String(row?.[cIdx] ?? '')),
      }));

      return {
        name: sheetName || 'Sheet1',
        headers: headerRow,
        columns,
        rows,
      };
    });
  }

  readStoredFilePreview(fileMeta: StoredFileMeta) {
    if (!fs.existsSync(fileMeta.stored_path)) {
      throw new NotFoundException(`Immutable file ${fileMeta.file_id} missing from storage`);
    }

    const ext = path.extname(fileMeta.file_name).toLowerCase();
    const buffer = fs.readFileSync(fileMeta.stored_path);

    if (ext === '.csv' || ext === '.xlsx') {
      const sheets = this.parseSpreadsheetBuffer(buffer, fileMeta.file_name);
      return {
        kind: 'spreadsheet' as const,
        file_id: fileMeta.file_id,
        file_name: fileMeta.file_name,
        sha256: fileMeta.sha256,
        sheets,
      };
    }

    if (ext === '.pdf') {
      return {
        kind: 'pdf' as const,
        file_id: fileMeta.file_id,
        file_name: fileMeta.file_name,
        sha256: fileMeta.sha256,
        buffer,
      };
    }

    let textPreview = '';
    if (ext === '.docx') {
      textPreview = `Stored .docx Word document (${fileMeta.size_bytes} bytes). Original binary preserved immutably; raw ZIP/XML text preview disabled to prevent binary garbling.`;
    } else {
      textPreview = buffer.toString('utf-8').slice(0, 6000);
    }

    return {
      kind: 'text' as const,
      file_id: fileMeta.file_id,
      file_name: fileMeta.file_name,
      sha256: fileMeta.sha256,
      text: textPreview,
    };
  }

  private colIndexToLetter(index: number): string {
    let n = index + 1;
    let out = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }
}
