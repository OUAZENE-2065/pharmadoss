import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as path from 'path';
import * as fs from 'fs';
import { buildGmpDossierPdf, resolvePdfStyle } from './pdf-exporter';
import { AuditService } from '../audit/audit.service';
import { AiBridgeService } from '../ai-bridge/ai-bridge.service';
import { DEFAULT_PDF_STYLE, DraftSection, PdfStyleConfig, StorageService, StoredRun } from '../storage/storage.service';
import { GMP_MODULES } from '../config/modules.config';
import { APP_CONFIG } from '../config/app.config';

export interface ActorIdentity {
  id: string;
  name: string;
  role: string;
}

@Injectable()
export class RunsService {
  constructor(
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly aiBridge: AiBridgeService,
  ) {}

  listRuns(includeArchived = false): StoredRun[] {
    return this.storage.listRuns(includeArchived);
  }

  getRun(runId: string): StoredRun {
    return this.storage.getRun(runId);
  }

  getAudit(runId: string) {
    return this.audit.listForRun(runId);
  }

  getStorageConfig() {
    return this.storage.getStorageConfig();
  }

  updateStorageConfig(saveDir: string) {
    return this.storage.setSaveDir(saveDir);
  }

  getAiConfig() {
    return this.storage.getAiRuntimeConfig();
  }

  updateAiConfig(mode?: string, baseUrl?: string) {
    return this.storage.setAiRuntimeConfig(mode, baseUrl);
  }

  checkAiHealth(overrideUrl?: string) {
    return this.aiBridge.checkHealth(overrideUrl);
  }

  saveDossierToFolder(runId: string, actor?: ActorIdentity) {
    const run = this.storage.getRun(runId);
    const user = actor || run.signed_by || run.created_by;
    const preAudit = this.audit.listForRun(runId);
    const ev = this.audit.append({
      run_id: runId,
      user,
      action: 'DOSSIER_SAVED_JSON',
      details: `Saved portable JSON dossier snapshot to local PC folder.`,
    });
    const saved = this.storage.saveDossierBundle(runId, [...preAudit, ev]);
    return {
      run_id: saved.run.run_id,
      fileName: saved.fileName,
      savedPath: saved.fullPath,
      savedAt: saved.savedAt,
      run: saved.run,
    };
  }

  getFileContent(runId: string, fileId: string) {
    const run = this.storage.getRun(runId);
    const meta = run.files.find((f) => f.file_id === fileId);
    if (!meta) {
      throw new NotFoundException(`File ${fileId} not found in run ${runId}`);
    }
    return this.storage.readStoredFilePreview(meta);
  }

  getSampleFile(moduleId: string): { fileName: string; content: string } {
    const mod = GMP_MODULES.find((m) => m.module_id === moduleId);
    if (!mod || !mod.sampleFiles.length) {
      throw new NotFoundException(`No sample file configured for ${moduleId}`);
    }
    const fileName = mod.sampleFiles[0];
    const candidates = [
      path.resolve(process.cwd(), '..', 'sample-data', fileName),
      path.resolve(process.cwd(), 'sample-data', fileName),
      path.resolve(__dirname, '..', '..', '..', 'sample-data', fileName),
    ];
    const samplePath = candidates.find((p) => fs.existsSync(p));
    if (!samplePath) {
      throw new NotFoundException(`Sample file ${fileName} not found in sample-data/`);
    }
    return {
      fileName,
      content: fs.readFileSync(samplePath, 'utf-8'),
    };
  }

  async createRun(params: {
    moduleId: string;
    uploadedFiles: Express.Multer.File[];
    inputs: Record<string, string>;
    user: ActorIdentity;
  }): Promise<StoredRun> {
    const mod = GMP_MODULES.find((m) => m.module_id === params.moduleId);
    if (!mod) {
      throw new BadRequestException(`Unknown module: ${params.moduleId}`);
    }
    if (!params.uploadedFiles || params.uploadedFiles.length === 0) {
      throw new BadRequestException('At least one source file must be uploaded.');
    }

    const runId = `run_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const storedFiles = this.storage.saveImmutableFiles(runId, params.uploadedFiles);

    for (const f of storedFiles) {
      this.audit.append({
        run_id: runId,
        user: params.user,
        action: 'FILE_UPLOADED',
        details: `Uploaded immutable source file ${f.file_name} (${f.file_id}, sha256:${f.sha256.slice(0, 12)})`,
      });
    }

    const aiResult = await this.aiBridge.executeModuleRun({
      moduleId: params.moduleId,
      inputs: params.inputs,
      user: params.user,
      files: storedFiles,
    });

    for (const ev of aiResult.audit_events || []) {
      this.audit.append({
        run_id: runId,
        user: params.user,
        action: ev.action,
        details: ev.details,
        timestamp: ev.timestamp,
      });
    }

    const exceptions = (aiResult.exceptions || []).map((ex) => ({ ...ex, verified: Boolean(ex.verified) }));
    const hasUnresolved = exceptions.some((ex) => !ex.verified);
    const computedStatus = hasUnresolved
      ? 'Exceptions Detected'
      : aiResult.status === 'Pending Pharmacist Sign-Off'
      ? 'Pending Pharmacist Sign-Off'
      : 'Draft Ready for QA Review';

    const run: StoredRun = {
      run_id: runId,
      module_id: params.moduleId,
      created_at: new Date().toISOString(),
      created_by: params.user,
      inputs: params.inputs,
      files: storedFiles,
      status: computedStatus,
      is_synthetic_data: aiResult.is_synthetic_data ?? true,
      template_version: aiResult.template_version || 'v1.0',
      summary: aiResult.summary,
      draft_sections: (aiResult.draft_sections || []).map((s) => ({
        ...s,
        original_title: s.title,
        original_content: s.content,
        edit_history: [],
      })),
      exceptions,
      pdf_style: { ...DEFAULT_PDF_STYLE },
      snapshot_id: aiResult.snapshot_id,
      ai_raw: aiResult.ai_raw,
      review_confirmed: false,
    };

    return this.storage.saveRun(run);
  }

  updatePdfStyle(
    runId: string,
    body: { style?: Partial<PdfStyleConfig>; user?: ActorIdentity },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('PDF styling is locked after Pharmacist Review Sign-Off.');
    }
    const actor = body.user || run.created_by;
    const resolved = resolvePdfStyle(run.pdf_style, body.style);
    run.pdf_style = resolved;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'PDF_STYLE_UPDATED',
      details: `Updated PDF template style (preset:${resolved.presetId}, font:${resolved.fontFamily} ${resolved.fontSize}pt, primary:${resolved.primaryColor}, accent:${resolved.accentColor}).`,
    });

    return this.storage.saveRun(run);
  }

  updateRunInputs(
    runId: string,
    body: { inputs?: Record<string, string>; reason?: string; user?: ActorIdentity },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Run metadata is locked after Pharmacist Review Sign-Off.');
    }
    if (!body.reason?.trim()) {
      throw new BadRequestException('A written ALCOA+ reason is required to edit dossier metadata.');
    }
    if (!body.inputs || typeof body.inputs !== 'object') {
      throw new BadRequestException('Updated inputs object is required.');
    }
    const actor = body.user || run.created_by;
    const changedKeys: string[] = [];
    for (const [k, v] of Object.entries(body.inputs)) {
      const nextVal = String(v ?? '');
      if (run.inputs[k] !== nextVal) {
        changedKeys.push(`${k}: "${run.inputs[k] ?? ''}" -> "${nextVal}"`);
        run.inputs[k] = nextVal;
        if (k === 'mbr_version' || k === 'specification_version') {
          run.template_version = nextVal;
        }
      }
    }

    if (changedKeys.length > 0) {
      this.audit.append({
        run_id: runId,
        user: actor,
        action: 'RUN_METADATA_EDITED',
        details: `Updated metadata (${changedKeys.join('; ')}). Reason: ${body.reason.trim()}`,
      });
    }

    return this.storage.saveRun(run);
  }

  addSection(
    runId: string,
    body: { title?: string; content?: string; user?: ActorIdentity },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Cannot add sections after Pharmacist Review Sign-Off.');
    }
    const title = (body.title || '').trim();
    const content = (body.content || '').trim();
    if (!title || !content) {
      throw new BadRequestException('Both section title and content are required.');
    }

    const actor = body.user || run.created_by;
    const sectionId = `sec_custom_${crypto.randomBytes(3).toString('hex')}`;
    const newSec: DraftSection = {
      section_id: sectionId,
      title,
      original_title: title,
      generated_by: 'DETERMINISTIC',
      verified: true,
      custom: true,
      content,
      original_content: content,
      edit_history: [],
      tables: [],
      charts: [],
      citations: [],
    };
    run.draft_sections.push(newSec);

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'SECTION_ADDED',
      details: `Added custom pharmacist section "${title}" (${sectionId}).`,
    });

    return this.storage.saveRun(run);
  }

  editSection(
    runId: string,
    sectionId: string,
    body: {
      title?: string;
      content?: string;
      tables?: Array<{ headers: string[]; rows: string[][] }>;
      reason?: string;
      user?: ActorIdentity;
    },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Sections are locked after Pharmacist Review Sign-Off.');
    }
    const section = run.draft_sections.find((s) => s.section_id === sectionId);
    if (!section) {
      throw new NotFoundException(`Section ${sectionId} not found`);
    }
    if (!body.content?.trim() || !body.reason?.trim()) {
      throw new BadRequestException('Both edited content and a human reason are required.');
    }
    const actor = body.user || run.created_by;
    const prevContent = section.content;
    const prevTitle = section.title;
    const nextTitle = body.title?.trim() || section.title;

    if (!section.original_title) {
      section.original_title = prevTitle;
    }
    if (body.tables && !section.original_tables) {
      section.original_tables = JSON.parse(JSON.stringify(section.tables || []));
    }

    section.edit_history = section.edit_history || [];
    section.edit_history.push({
      edited_at: new Date().toISOString(),
      user_id: actor.id,
      user_name: actor.name,
      user_role: actor.role,
      previous_content: prevContent,
      new_content: body.content,
      ...(nextTitle !== prevTitle ? { previous_title: prevTitle, new_title: nextTitle } : {}),
      reason: body.reason.trim(),
    });
    section.title = nextTitle;
    section.content = body.content;
    if (Array.isArray(body.tables)) {
      section.tables = body.tables.map((t) => ({
        headers: Array.isArray(t.headers) ? t.headers.map((h) => String(h ?? '')) : [],
        rows: Array.isArray(t.rows) ? t.rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [])) : [],
      }));
    }
    section.verified = true;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'HUMAN_EDITED',
      details: `Edited section "${section.title}" (original preserved). Reason: ${body.reason.trim()}`,
    });

    return this.storage.saveRun(run);
  }

  removeSection(
    runId: string,
    sectionId: string,
    body: { reason?: string; user?: ActorIdentity },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Sections cannot be removed after Pharmacist Review Sign-Off.');
    }
    const section = run.draft_sections.find((s) => s.section_id === sectionId);
    if (!section) {
      throw new NotFoundException(`Section ${sectionId} not found`);
    }
    const reason = (body.reason || '').trim();
    if (!reason) {
      throw new BadRequestException('A written ALCOA+ reason is required to remove a section from the PDF output.');
    }

    const actor = body.user || run.created_by;
    section.removed = true;
    section.removed_reason = reason;
    section.removed_at = new Date().toISOString();
    section.removed_by = actor;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'SECTION_REMOVED',
      details: `Removed section "${section.title}" from PDF output (original preserved). Reason: ${reason}`,
    });

    return this.storage.saveRun(run);
  }

  restoreSection(runId: string, sectionId: string, body: { user?: ActorIdentity }): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Sections cannot be restored after Pharmacist Review Sign-Off.');
    }
    const section = run.draft_sections.find((s) => s.section_id === sectionId);
    if (!section) {
      throw new NotFoundException(`Section ${sectionId} not found`);
    }

    const actor = body.user || run.created_by;
    section.removed = false;
    section.removed_reason = undefined;
    section.removed_at = undefined;
    section.removed_by = undefined;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'SECTION_RESTORED',
      details: `Restored section "${section.title}" into PDF output.`,
    });

    return this.storage.saveRun(run);
  }

  removeOrArchiveRun(
    runId: string,
    body: { mode?: 'archive' | 'delete'; reason?: string; user?: ActorIdentity },
  ) {
    const run = this.storage.getRun(runId);
    const mode: 'archive' | 'delete' = body.mode === 'delete' && !run.review_confirmed ? 'delete' : 'archive';
    const reason = (body.reason || '').trim() || (mode === 'delete' ? 'Unconfirmed draft removed from workspace' : '');
    if (mode === 'archive' && !reason) {
      throw new BadRequestException('A written reason is required to archive a dossier.');
    }
    const actor = body.user || run.created_by;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: mode === 'delete' ? 'RUN_REMOVED' : 'RUN_ARCHIVED',
      details:
        mode === 'delete'
          ? `Removed unconfirmed draft ${runId} (archived snapshot preserved). Reason: ${reason}`
          : `Archived dossier ${runId}. Reason: ${reason}`,
    });

    const auditTrail = this.audit.listForRun(runId);
    return this.storage.archiveOrRemoveRun(runId, mode, actor, reason, auditTrail);
  }

  restoreRun(runId: string, body: { user?: ActorIdentity }): StoredRun {
    const run = this.storage.getRun(runId);
    const actor = body.user || run.created_by;
    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'RUN_RESTORED',
      details: `Restored archived dossier ${runId} to active workspace.`,
    });
    return this.storage.restoreRun(runId);
  }

  resolveException(
    runId: string,
    exceptionId: string,
    body: {
      decision?: 'CONFIRMED' | 'DISMISSED';
      reason?: string;
      comment?: string;
      user?: ActorIdentity;
    },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    if (run.review_confirmed) {
      throw new BadRequestException('Exceptions cannot be altered after Pharmacist Review Sign-Off.');
    }
    const exception = run.exceptions.find((e) => e.exception_id === exceptionId);
    if (!exception) {
      throw new NotFoundException(`Exception ${exceptionId} not found`);
    }

    if (body.decision !== 'CONFIRMED' && body.decision !== 'DISMISSED') {
      throw new BadRequestException('Decision must be CONFIRMED or DISMISSED.');
    }

    const trimmedReason = (body.reason || '').trim();
    if (body.decision === 'DISMISSED' && !trimmedReason) {
      throw new BadRequestException('A mandatory written reason is required when dismissing an exception.');
    }

    const actor = body.user || run.created_by;
    exception.decision = body.decision;
    exception.reason = trimmedReason || (body.decision === 'CONFIRMED' ? 'Confirmed by pharmacist reviewer' : '');
    exception.comment = body.comment?.trim() || undefined;
    exception.verified = true;
    exception.resolved_by = actor;
    exception.resolved_at = new Date().toISOString();

    const allResolved = run.exceptions.every((e) => e.verified);
    if (allResolved) {
      run.status = 'Pending Pharmacist Sign-Off';
    }

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'EXCEPTION_RESOLVED',
      details: `Exception ${exception.exception_id} ${body.decision}: ${exception.reason}`,
    });

    return this.storage.saveRun(run);
  }

  async confirmSignOff(
    runId: string,
    body: { user?: ActorIdentity; confirmation_note?: string },
  ): Promise<StoredRun> {
    const run = this.storage.getRun(runId);
    const unresolvedCount = run.exceptions.filter((e) => !e.verified).length;
    if (unresolvedCount > 0) {
      throw new BadRequestException(
        `Cannot confirm review sign-off: ${unresolvedCount} exception(s) remain unresolved.`,
      );
    }

    const actor = body.user || run.created_by;
    const sameAuthor = actor.id === run.created_by.id;
    const sodNote = sameAuthor
      ? 'Decree 22-247 SoD note: reviewer matches draft creator; independent second review recommended before GMP release.'
      : `Decree 22-247 SoD verified: independent reviewer (${actor.role}) distinct from creator (${run.created_by.role}).`;
    run.review_confirmed = true;
    run.signed_by = actor;
    run.signed_at = new Date().toISOString();
    run.confirmation_note = body.confirmation_note?.trim() || 'Internal Reviewer Sign-Off Gate confirmed (Synthetic Demo)';
    run.status = 'Pending Pharmacist Sign-Off';

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'PHARMACIST_REVIEW_CONFIRMED',
      details: `Internal Reviewer Sign-Off Gate completed by ${actor.name} (${actor.role}). Not a Law 26-02 qualified e-signature. ${sodNote}`,
    });

    const aiSync = await this.aiBridge.notifySignOff(run.snapshot_id, actor);
    if (aiSync.synced) {
      this.audit.append({
        run_id: runId,
        user: actor,
        action: 'AI_SIGN_OFF_SYNCED',
        details: `Synced POST /sign-off to live AI service for snapshot ${run.snapshot_id}.`,
      });
    }

    return this.storage.saveRun(run);
  }

  async generatePdfPreview(runId: string, styleOverride?: Partial<PdfStyleConfig>): Promise<Buffer> {
    const run = this.storage.getRun(runId);
    const auditTrail = this.audit.listForRun(runId);
    return buildGmpDossierPdf(run, auditTrail, {
      preview: true,
      styleOverride,
    });
  }

  async generateExport(
    runId: string,
    format: 'pdf' | 'csv',
    actor?: ActorIdentity,
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const run = this.storage.getRun(runId);
    if (!run.review_confirmed) {
      throw new BadRequestException('Export blocked until Reviewer Sign-Off Gate is confirmed.');
    }

    const auditTrail = this.audit.listForRun(runId);
    const user = actor || run.signed_by || run.created_by;

    this.audit.append({
      run_id: runId,
      user,
      action: 'REPORT_EXPORTED',
      details: `Exported verified ${format.toUpperCase()} dossier with ALCOA+ audit history.`,
    });

    if (format === 'csv') {
      const lines = [
        `"SYNTHETIC DEMO DATA — ${APP_CONFIG.name} GMP Quality Dossier"`,
        `"Run ID","${run.run_id}","Module","${run.module_id}","Reviewer Sign-Off","${run.signed_by?.name || ''}"`,
        '',
        '"Section ID","Title","Generated By","Removed","Current Content","Original Content"',
        ...run.draft_sections.map((s) =>
          [s.section_id, s.title, s.generated_by, String(Boolean(s.removed)), s.content, s.original_content]
            .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
            .join(','),
        ),
        '',
        '"Exception ID","Severity","Engine","Title","Decision","Reason"',
        ...run.exceptions.map((e) =>
          [e.exception_id, e.severity, e.source_engine, e.title, e.decision || '', e.reason || '']
            .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
            .join(','),
        ),
        '',
        '"Audit Timestamp","User","Role","Action","Details"',
        ...auditTrail.map((a) =>
          [a.timestamp, a.user_name, a.user_role, a.action, a.details]
            .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
            .join(','),
        ),
      ];
      return {
        buffer: Buffer.from(lines.join('\n'), 'utf-8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `${run.module_id}_${run.run_id}_verified.csv`,
      };
    }

    const pdfBuffer = await buildGmpDossierPdf(run, auditTrail, { preview: false });
    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      filename: `${run.module_id}_${run.run_id}_verified.pdf`,
    };
  }
}
