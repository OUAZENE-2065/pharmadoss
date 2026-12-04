import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { getAiConfig, RunStatus } from '../config/app.config';
import { DraftSection, ParsedSheet, RunException, StorageService, StoredFileMeta } from '../storage/storage.service';
import { computeBasicStats, computeRecallBalance, computeSpcAndCapability } from './deterministic-calc';

export interface AiBridgeResponse {
  module_id: string;
  status: RunStatus;
  is_synthetic_data: boolean;
  template_version: string;
  summary: {
    total_checks: number;
    deterministic_flags: number;
    ai_flags: number;
    missing_data_count: number;
  };
  draft_sections: Array<Omit<DraftSection, 'original_content'>>;
  exceptions: RunException[];
  audit_events: Array<{ action: string; timestamp: string; details: string }>;
}

@Injectable()
export class AiBridgeService {
  constructor(private readonly storage: StorageService) {}

  async executeModuleRun(params: {
    moduleId: string;
    inputs: Record<string, string>;
    user: { id: string; name: string; role: string };
    files: StoredFileMeta[];
  }): Promise<AiBridgeResponse> {
    const aiCfg = getAiConfig();

    if (aiCfg.mode === 'live') {
      return this.callLiveAiService(aiCfg.baseUrl, params);
    }

    return this.buildMockResponse(params.moduleId, params.inputs, params.files);
  }

  private async callLiveAiService(
    baseUrl: string,
    params: {
      moduleId: string;
      inputs: Record<string, string>;
      user: { id: string; name: string; role: string };
      files: StoredFileMeta[];
    },
  ): Promise<AiBridgeResponse> {
    const formData = new FormData();
    formData.append('inputs', JSON.stringify(params.inputs));
    formData.append('user', JSON.stringify(params.user));

    for (const fileMeta of params.files) {
      const buf = fs.readFileSync(fileMeta.stored_path);
      const blob = new Blob([buf], { type: fileMeta.mime_type || 'application/octet-stream' });
      formData.append('files[]', blob, fileMeta.file_name);
    }

    const response = await fetch(`${baseUrl}/ai/run/${encodeURIComponent(params.moduleId)}`, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`Live AI service returned ${response.status}: ${body}`);
    }

    return (await response.json()) as AiBridgeResponse;
  }

  private parsePrimarySheet(primaryFile: { file_name: string; stored_path?: string }): ParsedSheet | null {
    if (!primaryFile.stored_path || !fs.existsSync(primaryFile.stored_path)) return null;
    const ext = path.extname(primaryFile.file_name).toLowerCase();
    if (ext !== '.csv' && ext !== '.xlsx') return null;
    const sheets = this.storage.parseSpreadsheetBuffer(fs.readFileSync(primaryFile.stored_path), primaryFile.file_name);
    return sheets[0] || null;
  }

  private buildMockResponse(
    moduleId: string,
    inputs: Record<string, string>,
    files: StoredFileMeta[],
  ): AiBridgeResponse {
    const now = new Date().toISOString();
    const primaryFile = files[0] || {
      file_id: 'file_001',
      file_name: 'synthetic_source_record.csv',
      stored_path: '',
    };
    const isPdf = primaryFile.file_name.toLowerCase().endsWith('.pdf');
    const batchId = inputs.batch_id || inputs.batch_ids || inputs.affected_batch_ids || 'LOT-2026-089';
    const productCode = inputs.product_code || 'AMX-500-CAP';

    if (moduleId === 'module_1') return this.buildModule1Mock(batchId, productCode, inputs, primaryFile, isPdf, now);
    if (moduleId === 'module_2') return this.buildModule2Mock(batchId, inputs, primaryFile, isPdf, now);
    if (moduleId === 'module_3') return this.buildModule3Mock(productCode, inputs, primaryFile, isPdf, now);
    if (moduleId === 'module_4') return this.buildModule4Mock(batchId, inputs, primaryFile, isPdf, now);
    if (moduleId === 'module_5') return this.buildModule5Mock(inputs, primaryFile, isPdf, now);
    if (moduleId === 'module_6') return this.buildModule6Mock(productCode, inputs, primaryFile, isPdf, now);
    return this.buildModule7Mock(batchId, inputs, primaryFile, isPdf, now);
  }

  private buildModule1Mock(
    batchId: string,
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    let calRowNum = 6;
    let noteRowNum = 7;
    let yieldCell = 'Sheet1!D4';
    let yieldValue = '98.4%';
    let noteText = 'Note operateur manuscrite: reajustement presse non journalise 20 min suite vibration';
    let calEqId = 'EQ-BAL-04';

    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    if (sheet && sheet.rows.length > 0) {
      const sheetPrefix = `${sheet.name}!`;
      for (const row of sheet.rows) {
        const joined = row.cells.join(' ').toLowerCase();
        if (joined.includes('expir') || joined.includes('échue') || joined.includes('cal')) {
          calRowNum = row.rowNumber;
          calEqId = row.cells[2] || row.cells[0] || calEqId;
        }
        if (joined.includes('note') || joined.includes('readjust') || joined.includes('réajust') || joined.includes('20 min')) {
          noteRowNum = row.rowNumber;
          noteText = row.cells[4] || row.cells.find((c) => /note|20 min/i.test(c)) || row.cells.join(' · ');
        }
        if (joined.includes('yield') || joined.includes('rendement') || joined.includes('kg')) {
          const targetCol = sheet.columns[Math.min(3, Math.max(0, row.cells.length - 1))] || 'D';
          yieldCell = `${sheetPrefix}${targetCol}${row.rowNumber}`;
          yieldValue = row.cells[Math.min(3, row.cells.length - 1)] || yieldValue;
        }
      }
    }

    const firstSheetName = yieldCell.includes('!') ? yieldCell.split('!')[0] : 'Sheet1';

    return {
      module_id: 'module_1',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: inputs.mbr_version || 'MBR-AMX500-v2.1',
      summary: { total_checks: Math.max(12, (sheet?.rows.length || 7) * 6), deterministic_flags: 1, ai_flags: 1, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_1',
          title: 'Bilan Matière & Réconciliation Étiquettes',
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Synthèse déterministe pour ${productCode} (${batchId}). Réconciliation calculée à partir des ${sheet?.rows.length || 7} étapes importées.`,
          tables: [
            {
              headers: ['Paramètre', 'Cible / Référence', 'Valeur Extraite', 'Écart Calculé'],
              rows: [
                ['Rendement granulation (Bilan matière)', '97.0 – 102.0%', yieldValue, 'Conforme (dans limites)'],
                ['Étiquettes délivrées vs utilisées + retournées + détruites', '120 000', '120 000', '0 unité (Équilibré)'],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_bmr_1',
              label: yieldValue,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'cell',
                location: isPdf ? '1' : yieldCell,
                bounding_box: null,
              },
            },
            {
              citation_id: 'cit_bmr_2',
              label: calEqId,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : String(calRowNum),
                bounding_box: null,
              },
            },
          ],
        },
        {
          section_id: 'sec_2',
          title: 'Synthèse Revue par Exception (ALCOA+)',
          generated_by: 'AI',
          verified: false,
          content: `Mention opérateur non structurée détectée (« ${noteText} »). Statut : valeur extraite non vérifiée — confirmation pharmacien requise avant revue finale.`,
          tables: [],
          charts: [],
          citations: [
            {
              citation_id: 'cit_bmr_3',
              label: `Ligne ${noteRowNum}`,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'cell',
                location: isPdf ? '2' : `${firstSheetName}!E${noteRowNum}`,
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions: [
        {
          exception_id: 'exp_01',
          source_engine: 'DETERMINISTIC',
          severity: 'HIGH',
          category: 'EXPIRED_EQUIPMENT_CALIBRATION',
          title: `Étalonnage expiré détecté (${calEqId})`,
          description: `La validité d’étalonnage enregistrée pour ${calEqId} à la date de fabrication est dépassée selon le contrôle déterministe ALCOA+.`,
          suggested_action: 'Vérifier le certificat QMS de métrologie ou ouvrir une déviation associée.',
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : String(calRowNum),
            bounding_box: null,
          },
        },
        {
          exception_id: 'exp_02',
          source_engine: 'AI',
          severity: 'MEDIUM',
          category: 'UNLOGGED_DEVIATION_IN_NOTES',
          title: 'Intervention presse non référencée en déviation',
          description: `Note opérateur détectée: "${noteText}". Aucun identifiant DEV-* associé sur cette étape.`,
          suggested_action: 'Confirmer si une fiche de déviation mineure est requise ou rejeter avec justification documentée.',
          confidence: 0.91,
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '2' : String(noteRowNum),
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'RULE_CHECK_FAILED', timestamp: now, details: `Écart métrologie détecté (${calEqId}) sur ${primaryFile.file_name}` },
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Synthèse BMR & détection notes générées pour revue QA' },
      ],
    };
  }

  private buildModule2Mock(
    batchId: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    const rows: string[][] = [];
    const exceptions: RunException[] = [];

    if (sheet && sheet.rows.length > 0) {
      for (const r of sheet.rows) {
        const param = r.cells[1] || r.cells[0] || `Test ${r.rowNumber}`;
        const spec = r.cells[2] || 'N/A';
        const measured = r.cells[3] ? `${r.cells[3]} ${r.cells[4] || ''}`.trim() : 'N/A';
        const statusRaw = (r.cells[6] || r.cells[r.cells.length - 1] || '').toUpperCase();
        const isOos = statusRaw.includes('OOS') || statusRaw.includes('FAIL') || statusRaw.includes('NON');
        const recoupement = isOos ? 'ÉCART OOS — Bloqué' : 'Validé LIMS (Lecture seule)';
        rows.push([param, spec, measured, recoupement]);

        if (isOos) {
          exceptions.push({
            exception_id: `exp_qc_${String(exceptions.length + 1).padStart(2, '0')}`,
            source_engine: 'DETERMINISTIC',
            severity: 'HIGH',
            category: 'LIMS_OOS_RESULT',
            title: `Résultat hors spécification détecté : ${param} (${measured})`,
            description: `La mesure LIMS (${measured}) viole la spécification ${spec}. Le projet de CoA est bloqué sans modifier les données LIMS sources.`,
            suggested_action: 'Ouvrir investigation Phase I (Module 04) avant toute décision sur le lot.',
            verified: false,
            source_ref: {
              file_id: primaryFile.file_id,
              file_name: primaryFile.file_name,
              location_type: 'row',
              location: String(r.rowNumber),
              bounding_box: null,
            },
          });
        }
      }
    }

    if (rows.length === 0) {
      rows.push(
        ['Dosage Principe Actif (HPLC)', '95.0 - 105.0 %', '99.4 %', 'Validé LIMS (Lecture seule)'],
        ['Dissolution à 30 min', 'Q >= 80 %', '74.0 %', 'ÉCART OOS — Bloqué'],
      );
      exceptions.push({
        exception_id: 'exp_qc_01',
        source_engine: 'DETERMINISTIC',
        severity: 'HIGH',
        category: 'LIMS_OOS_RESULT',
        title: 'Résultat Dissolution hors spécification (74.0% < Q 80%)',
        description: 'Le comparateur déterministe signale un écart critique sur le test de dissolution.',
        suggested_action: 'Ouvrir investigation Phase I (Module 04).',
        verified: false,
        source_ref: {
          file_id: primaryFile.file_id,
          file_name: primaryFile.file_name,
          location_type: isPdf ? 'pdf_page' : 'row',
          location: isPdf ? '1' : '4',
          bounding_box: null,
        },
      });
    }

    const firstEx = exceptions[0];
    return {
      module_id: 'module_2',
      status: exceptions.length > 0 ? 'Exceptions Detected' : 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: inputs.specification_version || 'SPEC-AMX500-v3.0',
      summary: {
        total_checks: rows.length * 3,
        deterministic_flags: exceptions.length,
        ai_flags: 0,
        missing_data_count: 0,
      },
      draft_sections: [
        {
          section_id: 'sec_qc_1',
          title: `Certificat d’Analyse & Recoupement LIMS · ${batchId}`,
          generated_by: 'DETERMINISTIC',
          verified: exceptions.length === 0,
          content: `Comparaison déterministe selon ${inputs.pharmacopeia_standard || 'EP'} (${inputs.material_type || 'FINISHED_PRODUCT'}). ${rows.length} paramètre(s) recoupé(s) ; les valeurs LIMS sources restent immuables.`,
          tables: [{ headers: ['Paramètre', 'Spécification', 'Résultat LIMS', 'Recoupement / Statut'], rows }],
          charts: [],
          citations: firstEx
            ? [
                {
                  citation_id: 'cit_qc_1',
                  label: firstEx.title,
                  source_ref: firstEx.source_ref,
                },
              ]
            : [],
        },
      ],
      exceptions,
      audit_events: [
        {
          action: exceptions.length > 0 ? 'RULE_CHECK_FAILED' : 'AI_DRAFT_GENERATED',
          timestamp: now,
          details: `Recoupement LIMS exécuté sur ${rows.length} paramètres (${exceptions.length} alerte(s) OOS)`,
        },
      ],
    };
  }

  private buildModule3Mock(
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const isStage1 = inputs.stage === 'STAGE_1_PROTOCOL';
    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    const sendingVals: number[] = [];
    const receivingVals: number[] = [];

    if (sheet && sheet.rows.length > 0) {
      for (const r of sheet.rows) {
        const unit = (r.cells[1] || '').toLowerCase();
        const assay = parseFloat(r.cells[3] || '');
        if (!Number.isFinite(assay)) continue;
        if (unit.includes('receiv') || unit.includes('dz-02')) receivingVals.push(assay);
        else sendingVals.push(assay);
      }
    }

    const suStats = computeBasicStats(sendingVals.length ? sendingVals : [99.2, 99.8, 99.5]);
    const ruStats = computeBasicStats(receivingVals.length ? receivingVals : [99.5, 99.7, 99.6]);
    const meanDiff = Number(Math.abs(suStats.mean - ruStats.mean).toFixed(2));
    const passes = meanDiff <= 2.0 && suStats.rsdPct <= 2.0 && ruStats.rsdPct <= 2.0;

    return {
      module_id: 'module_3',
      status: isStage1 || !passes ? 'Draft Ready for QA Review' : 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: isStage1 ? 'AMT-PROTO-v1.0 (STAGE 1)' : 'AMT-REPORT-v1.0 (STAGE 2)',
      summary: { total_checks: suStats.n + ruStats.n + 4, deterministic_flags: passes ? 0 : 1, ai_flags: 0, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_amt_1',
          title: isStage1
            ? `Protocole de Transfert Analytique (Étape 1) · ${productCode}`
            : `Rapport Statistique Comparatif (Étape 2) · ${productCode}`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: isStage1
            ? `Protocole préparé pour ${inputs.originating_lab || 'DZ-01'} → ${inputs.receiving_lab || 'DZ-02'} (${inputs.test_name || 'Assay'}). Critères pré-verrouillés : ${inputs.acceptance_criteria}.`
            : `Comparaison déterministe sur ${suStats.n} réplicats émetteur vs ${ruStats.n} réplicats receveur. Critères pré-verrouillés : ${inputs.acceptance_criteria}. Écart observé = ${meanDiff} pp (${passes ? 'Dans les limites' : 'Hors limite'}).`,
          tables: [
            {
              headers: ['Laboratoire', 'n Réplicats', 'Moyenne (%)', 'Écart-type (SD)', 'RSD (%)', 'Écart Moyennes'],
              rows: [
                [inputs.originating_lab || 'DZ-01', String(suStats.n), `${suStats.mean.toFixed(2)}%`, String(suStats.sd), `${suStats.rsdPct}%`, 'Référence'],
                [inputs.receiving_lab || 'DZ-02', String(ruStats.n), `${ruStats.mean.toFixed(2)}%`, String(ruStats.sd), `${ruStats.rsdPct}%`, `${meanDiff} pp (${passes ? '<= 2.0 pp' : '> 2.0 pp'})`],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_amt_1',
              label: `Δ ${meanDiff} pp`,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '2',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions: passes
        ? []
        : [
            {
              exception_id: 'exp_amt_01',
              source_engine: 'DETERMINISTIC',
              severity: 'HIGH',
              category: 'METHOD_TRANSFER_CRITERIA_EXCEEDED',
              title: `Écart transfert méthode hors critères pré-verrouillés (Δ ${meanDiff} pp)`,
              description: 'Les statistiques calculées dépassent les critères pré-approuvés de l’étape 1.',
              suggested_action: 'Ouvrir une évaluation analytique avant validation du rapport.',
              verified: false,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: 'row',
                location: '2',
                bounding_box: null,
              },
            },
          ],
      audit_events: [
        {
          action: 'AI_DRAFT_GENERATED',
          timestamp: now,
          details: `${isStage1 ? 'Protocole Étape 1' : 'Calcul statistique Étape 2'} généré (Δ = ${meanDiff} pp, RSD = ${suStats.rsdPct}% / ${ruStats.rsdPct}%)`,
        },
      ],
    };
  }

  private buildModule4Mock(
    batchId: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    const timelineRows: string[][] = [];
    const impactedBatches = new Set<string>();
    let limsRow = 3;

    if (sheet && sheet.rows.length > 0) {
      for (const r of sheet.rows) {
        timelineRows.push([r.cells[0] || '', r.cells[1] || '', r.cells[5] || r.cells.join(' · ')]);
        if (r.cells[2]) impactedBatches.add(r.cells[2]);
        if ((r.cells[1] || '').toUpperCase() === 'LIMS') limsRow = r.rowNumber;
      }
    }
    if (timelineRows.length === 0) {
      timelineRows.push(
        ['03 Dec 08:15', 'MES', 'Réajustement presse signalé en note'],
        ['03 Dec 09:15', 'LIMS', 'Résultat dissolution 74.0% (< 80%) enregistré'],
      );
    }
    const batchList = impactedBatches.size > 0 ? Array.from(impactedBatches).join(', ') : batchId;

    return {
      module_id: 'module_4',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: 'DEV-INV-v2.0',
      summary: { total_checks: timelineRows.length * 4, deterministic_flags: 0, ai_flags: 1, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_dev_1',
          title: `Chronologie Déterministe & Généalogie (${batchList})`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Lots liés identifiés via généalogie API/Équipement : ${batchList}. Résumé initial : ${inputs.incident_summary || 'OOS dissolution'}.`,
          tables: [{ headers: ['Horodatage', 'Système', 'Événement Enregistré'], rows: timelineRows }],
          charts: [],
          citations: [
            {
              citation_id: 'cit_dev_1',
              label: `LIMS Ligne ${limsRow}`,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : String(limsRow),
                bounding_box: null,
              },
            },
          ],
        },
        {
          section_id: 'sec_dev_2',
          title: 'Hypotheses for Pharmacist Review',
          generated_by: 'AI',
          verified: false,
          content:
            'Hypotheses for Pharmacist Review (suggestions non confirmées — décision pharmacien obligatoire) :\n1. Évaluer la variabilité de compression suite au réajustement presse.\n2. Vérifier le dégazage du milieu et le montage du bain de dissolution Phase I.',
          tables: [
            {
              headers: ['Action CAPA Proposée', 'Responsable Assigné', 'Échéance'],
              rows: [
                ['Vérifier enregistrements force de compression Presse 02', '[AFFECTATION PHARMACIEN REQUISE]', '[À DÉFINIR PAR QA]'],
                ['Contrôler protocole dissolution Phase I LIMS', '[AFFECTATION PHARMACIEN REQUISE]', '[À DÉFINIR PAR QA]'],
              ],
            },
          ],
          charts: [],
          citations: [],
        },
      ],
      exceptions: [
        {
          exception_id: 'exp_dev_01',
          source_engine: 'AI',
          severity: 'HIGH',
          category: 'UNCONFIRMED_ROOT_CAUSE',
          title: 'Hypotheses for Pharmacist Review — Confirmation requise',
          description: 'Les pistes causales générées ne constituent pas une cause racine validée. Le pharmacien doit assigner les responsables CAPA et confirmer.',
          suggested_action: 'Confirmer les hypothèses après revue Phase I/II des preuves brutes.',
          confidence: 0.87,
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : String(limsRow),
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: `Chronologie (${timelineRows.length} événements) et Hypotheses for Pharmacist Review préparées` },
      ],
    };
  }

  private buildModule5Mock(
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    const redlineRows: string[][] = [];
    const exceptions: RunException[] = [];

    if (sheet && sheet.rows.length > 0) {
      for (const r of sheet.rows) {
        const sec = r.cells[0] || `§${r.rowNumber}`;
        const formRef = r.cells[3] || '';
        const anchor = r.cells[4] || '';
        const summary = r.cells[5] || '';
        redlineRows.push([sec, `${r.cells[1]} → ${r.cells[2]}`, formRef, summary]);
        if (/retir|obsol|broken|fr-qa-009/i.test(formRef + ' ' + summary)) {
          exceptions.push({
            exception_id: `exp_sop_${String(exceptions.length + 1).padStart(2, '0')}`,
            source_engine: 'DETERMINISTIC',
            severity: 'MEDIUM',
            category: 'BROKEN_FORM_REFERENCE',
            title: `Référence documentaire obsolète (${sec} · ${formRef})`,
            description: `Le contrôleur de références croisées indique un formulaire retiré (${anchor}).`,
            suggested_action: 'Remplacer par un formulaire actif (ex. FR-QA-012 v2.0) avant revue réglementaire.',
            verified: false,
            source_ref: {
              file_id: primaryFile.file_id,
              file_name: primaryFile.file_name,
              location_type: 'row',
              location: String(r.rowNumber),
              bounding_box: null,
            },
          });
        }
      }
    }
    if (redlineRows.length === 0) {
      redlineRows.push(['§4.3', 'v3.1 → v3.2', 'FR-QA-009 v1.0 (Retired)', 'Référence obsolète détectée']);
    }

    return {
      module_id: 'module_5',
      status: exceptions.length > 0 ? 'Exceptions Detected' : 'Draft Ready for QA Review',
      is_synthetic_data: true,
      template_version: inputs.trigger === 'NEW' ? 'SOP-NEW-v1.0' : 'SOP-REDLINE-v3.2',
      summary: { total_checks: redlineRows.length * 4, deterministic_flags: exceptions.length, ai_flags: 0, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_sop_1',
          title: `Comparaison & Références · ${inputs.sop_title || 'SOP-QA-014'}`,
          generated_by: 'AI',
          verified: exceptions.length === 0,
          content: `Département : ${inputs.department || 'QA'} (${inputs.trigger || 'REGULATORY_UPDATE'}). Contrôle des ancres Décret n° 22-247 et vérification croisée des formulaires sur ${redlineRows.length} section(s).`,
          tables: [{ headers: ['Section', 'Versions', 'Formulaire Référencé', 'Modification / Résumé'], rows: redlineRows }],
          charts: [],
          citations: [
            {
              citation_id: 'cit_sop_1',
              label: 'Réf. Contrôlée',
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: exceptions[0]?.source_ref.location || '2',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions,
      audit_events: [
        {
          action: exceptions.length > 0 ? 'RULE_CHECK_FAILED' : 'AI_DRAFT_GENERATED',
          timestamp: now,
          details: `Contrôle références croisées SOP : ${exceptions.length} référence(s) retirée(s) détectée(s)`,
        },
      ],
    };
  }

  private buildModule6Mock(
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    const assayPoints: number[] = [];
    const exceptions: RunException[] = [];
    let missingCount = 0;

    if (sheet && sheet.rows.length > 0) {
      for (const r of sheet.rows) {
        const val = parseFloat(r.cells[2] || '');
        if (Number.isFinite(val)) assayPoints.push(val);
        const statusCell = (r.cells[5] || '').toUpperCase();
        if (statusCell.includes('MISSING') || statusCell.includes('MANQUANT')) {
          missingCount++;
          exceptions.push({
            exception_id: `exp_apqr_${String(exceptions.length + 1).padStart(2, '0')}`,
            source_engine: 'DETERMINISTIC',
            severity: 'HIGH',
            category: 'MISSING_APQR_RECORD',
            title: `Porte de complétude APQR : dossier ${r.cells[0]} manquant`,
            description: `${r.cells[6] || 'Dossier requis absent des données importées.'} Aucune donnée manquante n’a été estimée.`,
            suggested_action: 'Joindre le dossier manquant ou documenter l’exclusion justifiée avant génération finale.',
            verified: false,
            source_ref: {
              file_id: primaryFile.file_id,
              file_name: primaryFile.file_name,
              location_type: 'row',
              location: String(r.rowNumber),
              bounding_box: null,
            },
          });
        }
      }
    }

    const spc = computeSpcAndCapability(
      assayPoints.length > 0 ? assayPoints : [99.2, 99.8, 98.9, 100.1, 99.6, 100.4, 99.1, 99.7],
      95.0,
      105.0,
    );
    const periodLabel = `${inputs.review_period_start || '2026-01-01'} → ${inputs.review_period_end || '2026-11-30'}`;

    return {
      module_id: 'module_6',
      status: exceptions.length > 0 ? 'Exceptions Detected' : 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: 'APQR-2026-v1.0',
      summary: { total_checks: spc.n * 4, deterministic_flags: exceptions.length, ai_flags: 0, missing_data_count: missingCount },
      draft_sections: [
        {
          section_id: 'sec_apqr_1',
          title: `Statistiques SPC & Capabilité (${productCode})`,
          generated_by: 'DETERMINISTIC',
          verified: exceptions.length === 0,
          content: `Période : ${periodLabel} (n = ${spc.n} lots). Calculs SPC déterministes : Moyenne = ${spc.mean}%, UCL = ${spc.ucl}%, CL = ${spc.cl}%, LCL = ${spc.lcl}%, Cpk = ${spc.cpk}, Ppk = ${spc.ppk}. ${
            spc.lowSampleWarning ? 'Avertissement : échantillon < 30 lots (capabilité exploratoire uniquement).' : ''
          }${missingCount > 0 ? ` Complétude bloquée : [MISSING DATA - PHARMACIST INPUT REQUIRED]` : ''}`,
          tables: [
            {
              headers: ['Indicateur', 'Valeur Calculée', 'Observation'],
              rows: [
                ['Moyenne Dosage', `${spc.mean} %`, 'Spécification : 95.0 – 105.0 %'],
                ['Cpk / Ppk', `${spc.cpk} / ${spc.ppk}`, spc.lowSampleWarning ? `Faible échantillon (n=${spc.n} < 30)` : `Calculé sur n=${spc.n}`],
                [
                  'Porte de complétude',
                  missingCount > 0 ? '[MISSING DATA - PHARMACIST INPUT REQUIRED]' : `${spc.n}/${spc.n} vérifiés`,
                  missingCount > 0 ? `${missingCount} dossier(s) absent(s)` : 'Tous dossiers présents',
                ],
              ],
            },
          ],
          charts: [
            {
              type: 'spc_summary',
              ucl: spc.ucl,
              cl: spc.cl,
              lcl: spc.lcl,
              points: assayPoints.length ? assayPoints : [99.2, 99.8, 98.9, 100.1, 99.6, 100.4, 99.1, 99.7],
              period: periodLabel,
              sampleSize: spc.n,
              exclusions: missingCount,
            },
          ],
          citations: [
            {
              citation_id: 'cit_apqr_1',
              label: `Cpk ${spc.cpk} (n=${spc.n})`,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '2',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions,
      audit_events: [
        {
          action: exceptions.length > 0 ? 'RULE_CHECK_FAILED' : 'AI_DRAFT_GENERATED',
          timestamp: now,
          details: `Calcul SPC APQR exécuté sur n=${spc.n} lots (${missingCount} dossier(s) manquant(s))`,
        },
      ],
    };
  }

  private buildModule7Mock(
    batchId: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path?: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    const isStage2 = inputs.stage === 'STAGE_2_CLOSURE';
    const quarantinedInput = parseInt(String(inputs.quarantined_units || '20000').replace(/[^\d]/g, ''), 10) || 0;
    let totalShipped = 80000;
    let totalReturned = 65000;
    const distributorRows: string[][] = [];

    const sheet = !isPdf ? this.parsePrimarySheet(primaryFile) : null;
    if (sheet && sheet.rows.length > 0) {
      let sumDisp = 0;
      let sumRet = 0;
      for (const r of sheet.rows) {
        const disp = parseInt(String(r.cells[2] || '').replace(/[^\d]/g, ''), 10) || 0;
        const ret = parseInt(String(r.cells[3] || '').replace(/[^\d]/g, ''), 10) || 0;
        if (disp > 0) {
          sumDisp += disp;
          sumRet += ret;
          distributorRows.push([
            `${r.cells[0] || ''} · ${r.cells[1] || ''}`.trim(),
            String(disp),
            String(ret),
            String(disp - ret),
          ]);
        }
      }
      if (sumDisp > 0) {
        totalShipped = sumDisp;
        totalReturned = sumRet;
      }
    }

    const bal = computeRecallBalance(quarantinedInput, totalShipped, totalReturned);

    return {
      module_id: 'module_7',
      status: bal.unrecovered > 0 ? 'Exceptions Detected' : 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: isStage2 ? 'ANPP-Gd-DVIV01-STAGE2' : 'ANPP-Gd-DVIV01-STAGE1',
      summary: {
        total_checks: distributorRows.length * 4 || 12,
        deterministic_flags: bal.unrecovered > 0 ? 1 : 0,
        ai_flags: 0,
        missing_data_count: 0,
      },
      draft_sections: [
        {
          section_id: 'sec_rec_1',
          title: isStage2
            ? `Rapport de Clôture ANPP Gd-DVIV01/V01 · ${batchId}`
            : `Notification Urgence ANPP Gd-DVIV01/V01 (Note 09-2026) · ${batchId}`,
          generated_by: 'DETERMINISTIC',
          verified: bal.unrecovered === 0,
          content: `Calcul déterministe pur (aucun texte légal généré librement) : Fabriqué (${bal.manufactured.toLocaleString()}) = Quarantaine (${bal.quarantined.toLocaleString()}) + Retourné (${bal.returned.toLocaleString()}) + Non récupéré (${bal.unrecovered.toLocaleString()}) — Taux de récupération : ${bal.recoveryRatePct}%.`,
          tables: [
            {
              headers: ['Grossiste · Wilaya', 'Expédié', 'Retourné', 'Non récupéré'],
              rows: distributorRows.length
                ? distributorRows
                : [
                    ['DIST-ALG-001 · Alger Centre', '40000', '35000', '5000'],
                    ['DIST-ORN-002 · Oran Ouest', '25000', '20000', '5000'],
                    ['DIST-CST-003 · Constantine Est', '15000', '10000', '5000'],
                  ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_rec_1',
              label: `${bal.unrecovered} unités non récupérées`,
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '2',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions:
        bal.unrecovered > 0
          ? [
              {
                exception_id: 'exp_rec_01',
                source_engine: 'DETERMINISTIC',
                severity: 'HIGH',
                category: 'UNRECOVERED_RECALL_UNITS',
                title: `${bal.unrecovered} unités restent non récupérées (${bal.recoveryRatePct}% récupéré)`,
                description: isStage2
                  ? 'La clôture (Étape 2) nécessite les bons de retour ou certificats de destruction pour le reliquat.'
                  : 'Unités non récupérées tracées pour le suivi ANPP Note 09-2026.',
                suggested_action: 'Confirmer le suivi grossistes pour valider le dossier.',
                verified: false,
                source_ref: {
                  file_id: primaryFile.file_id,
                  file_name: primaryFile.file_name,
                  location_type: isPdf ? 'pdf_page' : 'row',
                  location: isPdf ? '1' : '2',
                  bounding_box: null,
                },
              },
            ]
          : [],
      audit_events: [
        {
          action: bal.unrecovered > 0 ? 'RULE_CHECK_FAILED' : 'OCR_EXTRACTED',
          timestamp: now,
          details: `Réconciliation déterministe ANPP Gd-DVIV01/V01 : Fabriqué ${bal.manufactured} = Q ${bal.quarantined} + R ${bal.returned} + NR ${bal.unrecovered}`,
        },
      ],
    };
  }
}
