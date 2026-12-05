import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { buildGmpDossierPdf } from './pdf-exporter';
import { AuditService } from '../audit/audit.service';
import { AiBridgeService } from '../ai-bridge/ai-bridge.service';
import { StorageService, StoredRun } from '../storage/storage.service';
import { RunsService } from './runs.service';

function makeMockRun(overrides?: Partial<StoredRun>): StoredRun {
  return {
    run_id: 'run_test_001',
    module_id: 'module_1',
    created_at: '2026-12-04T10:00:00.000Z',
    created_by: { id: 'usr_qa_01', name: 'Dr. Amine B.', role: 'QA_PHARMACIST' },
    inputs: { batch_id: 'LOT-2026-089', product_code: 'AMX-500' },
    files: [
      {
        file_id: 'file_001',
        file_name: 'synthetic_bmr_lot089.csv',
        stored_path: '/tmp/synthetic_bmr_lot089.csv',
        mime_type: 'text/csv',
        size_bytes: 1024,
        sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        uploaded_at: '2026-12-04T10:00:00.000Z',
      },
    ],
    status: 'Draft Ready for QA Review',
    is_synthetic_data: true,
    template_version: 'MBR-TEST-v1',
    summary: {
      total_checks: 10,
      deterministic_flags: 0,
      ai_flags: 0,
      missing_data_count: 0,
    },
    draft_sections: [
      {
        section_id: 'sec_1',
        title: 'Yield Balance',
        original_title: 'Yield Balance',
        generated_by: 'DETERMINISTIC',
        verified: true,
        content: 'Calculated mass yield is 98.4%.',
        original_content: 'Calculated mass yield is 98.4%.',
        tables: [{ headers: ['Metric', 'Value'], rows: [['Yield', '98.4%']] }],
        charts: [],
        citations: [],
      },
      {
        section_id: 'sec_2',
        title: 'Optional AI Note',
        original_title: 'Optional AI Note',
        generated_by: 'AI',
        verified: true,
        removed: true,
        removed_reason: 'Duplicate summary excluded by QA',
        content: 'Excluded draft note.',
        original_content: 'Excluded draft note.',
        tables: [],
        charts: [],
        citations: [],
      },
    ],
    exceptions: [],
    review_confirmed: false,
    ...overrides,
  };
}

test('buildGmpDossierPdf renders valid PDF across custom fonts, colors, and draft preview mode', async () => {
  const run = makeMockRun({
    pdf_style: {
      presetId: 'clinical_navy',
      primaryColor: '#1e3a5f',
      accentColor: '#2563eb',
      textColor: '#111827',
      fontFamily: 'Times-Roman',
      fontSize: 10,
      headerTitle: 'Custom Clinical QA Template',
      footerText: 'Internal Controlled Copy',
      tableDensity: 'compact',
      showSyntheticWatermark: true,
      includeAuditTrail: false,
    },
  });

  const buf = await buildGmpDossierPdf(
    run,
    [
      {
        event_id: 'evt_1',
        run_id: run.run_id,
        timestamp: '2026-12-04T10:00:00.000Z',
        user_id: 'usr_qa_01',
        user_name: 'Dr. Amine B.',
        user_role: 'QA_PHARMACIST',
        action: 'FILE_UPLOADED',
        details: 'Uploaded test CSV',
      },
    ],
    { preview: true },
  );

  assert.equal(buf.subarray(0, 5).toString('utf-8'), '%PDF-');
  assert.ok(buf.length > 1500);
});

test('RunsService supports custom PC folder JSON save, section add/edit/remove/restore, archive, and post-sign-off lock', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmadoss-studio-test-'));
  const customExportDir = path.join(tmpRoot, 'my-pc-jsons');
  process.env.PHARMADOSS_DATA_DIR = tmpRoot;

  try {
    const storage = new StorageService();
    storage.onModuleInit();
    const audit = new AuditService();
    audit.onModuleInit();
    const aiBridge = new AiBridgeService(storage);
    const service = new RunsService(storage, audit, aiBridge);

    // 1. Seed a run directly via saveRun + set custom PC folder
    const baseRun = makeMockRun({
      draft_sections: [
        {
          section_id: 'sec_1',
          title: 'Mass Reconciliation',
          original_title: 'Mass Reconciliation',
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: 'Yield 98.4%',
          original_content: 'Yield 98.4%',
          tables: [],
          charts: [],
          citations: [],
        },
      ],
    });
    storage.saveRun(baseRun);

    const cfg = service.updateStorageConfig(customExportDir);
    assert.equal(path.resolve(cfg.saveDir), path.resolve(customExportDir));

    // 2. Edit title + content preserves original_title & original_content
    const edited = service.editSection(baseRun.run_id, 'sec_1', {
      title: 'Mass Reconciliation (Verified)',
      content: 'Yield 98.4% checked against MES.',
      reason: 'Clarified MES source alignment',
    });
    assert.equal(edited.draft_sections[0].original_title, 'Mass Reconciliation');
    assert.equal(edited.draft_sections[0].original_content, 'Yield 98.4%');

    // 3. Add custom section, remove it with reason, then restore it
    const withAdded = service.addSection(baseRun.run_id, {
      title: 'QA Environmental Check',
      content: 'Cleanroom pressure differential remained +15 Pa.',
    });
    assert.equal(withAdded.draft_sections.length, 2);
    const customSecId = withAdded.draft_sections[1].section_id;

    const afterRemove = service.removeSection(baseRun.run_id, customSecId, {
      reason: 'Included in separate HVAC annex',
    });
    assert.equal(afterRemove.draft_sections[1].removed, true);

    const afterRestore = service.restoreSection(baseRun.run_id, customSecId, {});
    assert.equal(afterRestore.draft_sections[1].removed, false);

    // 4. Update PDF style & explicit Save JSON to custom PC folder
    service.updatePdfStyle(baseRun.run_id, {
      style: { primaryColor: '#1e3a5f', fontFamily: 'Courier', fontSize: 11 },
    });
    const saveResult = service.saveDossierToFolder(baseRun.run_id);
    assert.ok(fs.existsSync(saveResult.savedPath));
    assert.ok(saveResult.savedPath.startsWith(path.resolve(customExportDir)));
    const parsedSaved = JSON.parse(fs.readFileSync(saveResult.savedPath, 'utf-8'));
    assert.equal(parsedSaved.run.pdf_style.fontFamily, 'Courier');
    assert.ok(Array.isArray(parsedSaved.audit_trail) && parsedSaved.audit_trail.length >= 4);

    // 5. Confirm Sign-Off locks mutations and blocks hard deletion
    await service.confirmSignOff(baseRun.run_id, {
      user: { id: 'usr_pdt_01', name: 'Dr. Karim M.', role: 'PHARMACIST_TECHNICAL_DIRECTOR' },
    });
    assert.throws(() =>
      service.updatePdfStyle(baseRun.run_id, { style: { fontFamily: 'Helvetica' } }),
    );
    assert.throws(() =>
      service.removeSection(baseRun.run_id, customSecId, { reason: 'Late change' }),
    );

    // Verify Ibrahimomh/kodikos RAG payload adapter maps snapshot_id, markdown tables, facts & citations cleanly
    const adapted = aiBridge.adaptRagResponseToPharmaDoss('module_1', [], {
      status: 'Draft Ready for QA Review',
      snapshot_id: 'snap_abc123',
      pipeline_id: 'pipeline_bmr_review',
      document_fields: { product_code: 'PARA-1000', batch_number: 'PA-2026-088', yield_pct: 99.0 },
      field_completeness: { filled: 3, expected: 3, missing: 0 },
      facts_payload: [{ tool: 'mass_balance_yield', tool_run_id: 'tool_1', result: { yield_pct: 99.0 } }],
      exceptions: [],
      citations: [{ citation: '[MBR-01 | p.2]', doc_id: 'MBR-01', page: 2, score: 0.88, excerpt: 'Step 4 yield >= 98%' }],
      draft_markdown:
        '# BMR Draft\n\n| Parameter | Value |\n| :--- | :--- |\n| Yield | 99.0% |\n\nCalculated yield **99.0%** [MBR-01 | p.2].',
      verification_passed: true,
      llm_used: false,
    });
    assert.equal(adapted.snapshot_id, 'snap_abc123');
    assert.equal(adapted.status, 'Draft Ready for QA Review');
    assert.equal(adapted.draft_sections.length, 3);
    assert.equal(adapted.draft_sections[0].tables.length, 1);
    assert.deepEqual(adapted.draft_sections[0].tables[0].rows[0], ['Yield', '99.0%']);
    assert.equal(adapted.draft_sections[0].citations[0].source_ref.location, '2');
    assert.equal(adapted.draft_sections[2].tables.length, 2);

    // Archiving confirmed run hides from default list but leaves audit intact
    service.removeOrArchiveRun(baseRun.run_id, {
      mode: 'delete', // should auto-downgrade to archive since confirmed!
      reason: 'Move completed dossier to annual archive',
    });
    assert.equal(service.listRuns(false).length, 0);
    assert.equal(service.listRuns(true).length, 1);
    assert.ok(service.getAudit(baseRun.run_id).some((e) => e.action === 'RUN_ARCHIVED'));
  } finally {
    delete process.env.PHARMADOSS_DATA_DIR;
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
