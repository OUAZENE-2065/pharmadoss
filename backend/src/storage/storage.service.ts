import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as XLSX from 'xlsx';
import { RunStatus } from '../config/app.config';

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
  generated_by: 'DETERMINISTIC' | 'AI';
  verified: boolean;
  content: string;
  original_content: string;
  edit_history?: Array<{
    edited_at: string;
    user_id: string;
    user_name: string;
    user_role: string;
    previous_content: string;
    new_content: string;
    reason: string;
  }>;
  tables: Array<{ headers: string[]; rows: string[][] }>;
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
  review_confirmed: boolean;
  signed_by?: { id: string; name: string; role: string };
  signed_at?: string;
  confirmation_note?: string;
}

export interface ParsedSheet {
  name: string;
  headers: string[];
  columns: string[];
  rows: Array<{ rowNumber: number; cells: string[] }>;
}

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly dataDir = path.resolve(process.cwd(), 'data');
  private readonly uploadsRoot = path.join(this.dataDir, 'uploads');
  private readonly storeFilePath = path.join(this.dataDir, 'store.json');
  private readonly runs = new Map<string, StoredRun>();

  onModuleInit() {
    fs.mkdirSync(this.uploadsRoot, { recursive: true });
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

  private persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const list = Array.from(this.runs.values());
    fs.writeFileSync(this.storeFilePath, JSON.stringify(list, null, 2), 'utf-8');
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

  listRuns(): StoredRun[] {
    return Array.from(this.runs.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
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

    // .docx or plain text fallback preview
    let textPreview = '';
    if (ext === '.docx') {
      const raw = buffer.toString('utf-8');
      const stripped = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      textPreview = stripped.slice(0, 4000) || '[DOCX binary stored immutably — preview text unavailable]';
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
