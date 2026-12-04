import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as path from 'path';
import * as fs from 'fs';
import { buildGmpDossierPdf } from './pdf-exporter';
import { AuditService } from '../audit/audit.service';
import { AiBridgeService } from '../ai-bridge/ai-bridge.service';
import { StorageService, StoredRun } from '../storage/storage.service';
import { GMP_MODULES } from '../config/modules.config';
import { APP_CONFIG } from '../config/app.config';

@Injectable()
export class RunsService {
  constructor(
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly aiBridge: AiBridgeService,
  ) {}

  listRuns(): StoredRun[] {
    return this.storage.listRuns();
  }

  getRun(runId: string): StoredRun {
    return this.storage.getRun(runId);
  }

  getAudit(runId: string) {
    this.storage.getRun(runId);
    return this.audit.listForRun(runId);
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
    const samplePath = path.resolve(process.cwd(), '..', 'sample-data', fileName);
    if (!fs.existsSync(samplePath)) {
      throw new NotFoundException(`Sample file ${fileName} not found at ${samplePath}`);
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
    user: { id: string; name: string; role: string };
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
        original_content: s.content,
        edit_history: [],
      })),
      exceptions,
      review_confirmed: false,
    };

    return this.storage.saveRun(run);
  }

  editSection(
    runId: string,
    sectionId: string,
    body: { content?: string; reason?: string; user?: { id: string; name: string; role: string } },
  ): StoredRun {
    const run = this.storage.getRun(runId);
    const section = run.draft_sections.find((s) => s.section_id === sectionId);
    if (!section) {
      throw new NotFoundException(`Section ${sectionId} not found`);
    }
    if (!body.content?.trim() || !body.reason?.trim()) {
      throw new BadRequestException('Both edited content and a human reason are required.');
    }
    const actor = body.user || run.created_by;
    const prev = section.content;
    section.edit_history = section.edit_history || [];
    section.edit_history.push({
      edited_at: new Date().toISOString(),
      user_id: actor.id,
      user_name: actor.name,
      user_role: actor.role,
      previous_content: prev,
      new_content: body.content,
      reason: body.reason.trim(),
    });
    section.content = body.content;
    section.verified = true;

    this.audit.append({
      run_id: runId,
      user: actor,
      action: 'HUMAN_EDITED',
      details: `Edited section ${section.title} (original preserved). Reason: ${body.reason.trim()}`,
    });

    return this.storage.saveRun(run);
  }

  resolveException(
    runId: string,
    exceptionId: string,
    body: {
      decision?: 'CONFIRMED' | 'DISMISSED';
      reason?: string;
      comment?: string;
      user?: { id: string; name: string; role: string };
    },
  ): StoredRun {
    const run = this.storage.getRun(runId);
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

  confirmSignOff(
    runId: string,
    body: { user?: { id: string; name: string; role: string }; confirmation_note?: string },
  ): StoredRun {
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

    return this.storage.saveRun(run);
  }

  async generateExport(
    runId: string,
    format: 'pdf' | 'csv',
    actor?: { id: string; name: string; role: string },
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
        '"Section ID","Title","Generated By","Current Content","Original Content"',
        ...run.draft_sections.map((s) =>
          [s.section_id, s.title, s.generated_by, s.content, s.original_content]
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

    const pdfBuffer = await buildGmpDossierPdf(run, auditTrail);
    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      filename: `${run.module_id}_${run.run_id}_verified.pdf`,
    };
  }
}
