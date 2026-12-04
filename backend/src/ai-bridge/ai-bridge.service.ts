import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { getAiConfig, RunStatus } from '../config/app.config';
import { DraftSection, RunException, StorageService, StoredFileMeta } from '../storage/storage.service';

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

    if (moduleId === 'module_1') {
      return this.buildModule1Mock(batchId, productCode, inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_2') {
      return this.buildModule2Mock(batchId, inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_3') {
      return this.buildModule3Mock(productCode, inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_4') {
      return this.buildModule4Mock(batchId, inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_5') {
      return this.buildModule5Mock(inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_6') {
      return this.buildModule6Mock(productCode, inputs, primaryFile, isPdf, now);
    }
    if (moduleId === 'module_7') {
      return this.buildModule7Mock(batchId, inputs, primaryFile, isPdf, now);
    }

    return this.buildModule1Mock(batchId, productCode, inputs, primaryFile, isPdf, now);
  }

  private buildModule1Mock(
    batchId: string,
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string; stored_path: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    let calRowNum = 6;
    let noteRowNum = 14;
    let yieldCell = 'Sheet1!D4';
    let yieldValue = '98.4%';
    let noteText = 'Réajustement presse non journalisé de 20 min mentionné en note opérateur.';
    let calEqId = 'EQ-BAL-04';

    if (!isPdf && primaryFile.stored_path && fs.existsSync(primaryFile.stored_path)) {
      const ext = path.extname(primaryFile.file_name).toLowerCase();
      if (ext === '.csv' || ext === '.xlsx') {
        const sheets = this.storage.parseSpreadsheetBuffer(fs.readFileSync(primaryFile.stored_path), primaryFile.file_name);
        const sheet = sheets[0];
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
              noteText = row.cells[4] || row.cells.find(c => c.toLowerCase().includes('note') || c.toLowerCase().includes('20 min')) || row.cells.join(' · ');
            }
            if (joined.includes('yield') || joined.includes('rendement') || joined.includes('kg')) {
              const targetCol = sheet.columns[Math.min(3, Math.max(0, row.cells.length - 1))] || 'D';
              yieldCell = `${sheetPrefix}${targetCol}${row.rowNumber}`;
              yieldValue = row.cells[Math.min(3, row.cells.length - 1)] || yieldValue;
            }
          }
        }
      }
    }

    const firstSheetName = yieldCell.includes('!') ? yieldCell.split('!')[0] : 'Sheet1';

    return {
      module_id: 'module_1',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: inputs.mbr_version || 'MBR-AMX500-v2.1',
      summary: {
        total_checks: 42,
        deterministic_flags: 1,
        ai_flags: 1,
        missing_data_count: 0,
      },
      draft_sections: [
        {
          section_id: 'sec_1',
          title: 'Bilan Matière & Réconciliation Étiquettes',
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Synthèse déterministe pour ${productCode} (${batchId}). Réconciliation calculée par moteur réglementaire à partir du dossier importé.`,
          tables: [
            {
              headers: ['Paramètre', 'Quantité Théorique / Cible', 'Quantité Mesurée', 'Écart Calculé'],
              rows: [
                ['Rendement compression (Bilan matière)', '100.0%', yieldValue, '-1.6% (Conforme limite 97–102%)'],
                ['Étiquettes délivrées vs utilisées + détruites + retournées', '120 000', '120 000', '0 unité (Équilibré)'],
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
          content: `Une mention manuscrite / commentaire opérateur signale un arrêt technique non ouvert en déviation ("${noteText}"). Vérification humaine requise avant transmission au Pharmacien Directeur Technique.`,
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
        { action: 'OCR_EXTRACTED', timestamp: now, details: `Extraction structurée sur ${primaryFile.file_name}` },
        { action: 'RULE_CHECK_FAILED', timestamp: now, details: `Écart métrologie détecté (${calEqId})` },
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Synthèse BMR & détection notes générées pour revue QA' },
      ],
    };
  }

  private buildModule2Mock(
    batchId: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    return {
      module_id: 'module_2',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: inputs.specification_version || 'SPEC-AMX500-v3.0',
      summary: { total_checks: 18, deterministic_flags: 1, ai_flags: 0, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_qc_1',
          title: `Certificat d’Analyse (Projet) · ${batchId}`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Comparaison déterministe selon ${inputs.pharmacopeia_standard || 'EP'}. Les valeurs brutes LIMS restent en lecture seule.`,
          tables: [
            {
              headers: ['Paramètre', 'Spécification', 'Résultat LIMS', 'Statut'],
              rows: [
                ['Dosage Principe Actif (HPLC)', '95.0 – 105.0 %', '99.4 %', 'Conforme'],
                ['Dissolution (30 min)', 'Q >= 80 %', '74.0 %', 'Hors Spécification (OOS)'],
                ['Teneur en eau (Karl Fischer)', '<= 1.5 %', '0.6 %', 'Conforme'],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_qc_1',
              label: '74.0 % (OOS)',
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '4',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions: [
        {
          exception_id: 'exp_qc_01',
          source_engine: 'DETERMINISTIC',
          severity: 'HIGH',
          category: 'LIMS_OOS_RESULT',
          title: 'Résultat Dissolution hors spécification (74.0% < Q 80%)',
          description: 'Le comparateur déterministe signale un écart critique sur le test de dissolution. Le projet de CoA est bloqué pour libération.',
          suggested_action: 'Ouvrir investigation Phase I (Module 04) avant toute décision sur le lot.',
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : '4',
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'RULE_CHECK_FAILED', timestamp: now, details: 'Résultat Dissolution 74.0% signalé OOS vs limite 80%' },
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Dossier analytique pré-assemblé pour revue pharmacien QC' },
      ],
    };
  }

  private buildModule3Mock(
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    return {
      module_id: 'module_3',
      status: 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: 'AMT-PROTO-v1.0',
      summary: { total_checks: 14, deterministic_flags: 0, ai_flags: 0, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_amt_1',
          title: 'Comparaison Statistique Émetteur vs Receveur',
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Transfert ${inputs.transfer_type || 'COMPARATIVE'} pour ${productCode} (${inputs.test_name || 'Assay'}). Critères pré-verrouillés respectés.`,
          tables: [
            {
              headers: ['Laboratoire', 'Moyenne (n=6)', 'RSD (%)', 'Écart Absolu'],
              rows: [
                [inputs.originating_lab || 'DZ-01', '99.50 %', '0.32 %', 'Référence'],
                [inputs.receiving_lab || 'DZ-02', '99.65 %', '0.28 %', '0.15 pp (<= 2.0 pp)'],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_amt_1',
              label: '0.15 pp',
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '3',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions: [],
      audit_events: [
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Calcul comparatif transfert analytique généré sans exception' },
      ],
    };
  }

  private buildModule4Mock(
    batchId: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    return {
      module_id: 'module_4',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: 'DEV-INV-v2.0',
      summary: { total_checks: 22, deterministic_flags: 0, ai_flags: 1, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_dev_1',
          title: `Chronologie Déterministe & Généalogie (${batchId})`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Lot API partagé détecté sur LOT-2026-089 et LOT-2026-090. Synthèse factuelle: ${inputs.incident_summary || 'OOS dissolution'}.`,
          tables: [
            {
              headers: ['Horodatage', 'Source', 'Événement'],
              rows: [
                ['03 Dec 08:15', 'MES', 'Réajustement force de compression signalé en note'],
                ['03 Dec 09:15', 'LIMS', 'Résultat dissolution 74.0% (< 80%) enregistré'],
                ['03 Dec 09:30', 'QMS', 'Mise en quarantaine préventive des lots liés'],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_dev_1',
              label: 'LIMS 09:15',
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '4',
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
            'Hypotheses for Pharmacist Review (non confirmées — évaluation humaine obligatoire) :\n1. Variabilité de la force de compression suite au réajustement presse.\n2. Vérifier le dégazage du milieu de dissolution Phase I.',
          tables: [
            {
              headers: ['Action CAPA Proposée', 'Responsable', 'Échéance'],
              rows: [
                ['Vérifier enregistrements force de compression Presse 02', 'Production QA', '2026-12-10'],
                ['Contrôler paramètres bain de dissolution LIMS', 'Chef Labo QC', '2026-12-08'],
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
          description: 'Les pistes causales générées ne constituent pas une cause racine validée. Le pharmacien doit valider ou écarter chaque hypothèse.',
          suggested_action: 'Confirmer l’ouverture de la CAPA proposée après inspection des preuves brutes.',
          confidence: 0.87,
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : '4',
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Chronologie et Hypotheses for Pharmacist Review préparées' },
      ],
    };
  }

  private buildModule5Mock(
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    return {
      module_id: 'module_5',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: 'SOP-TPL-v3.2',
      summary: { total_checks: 16, deterministic_flags: 1, ai_flags: 0, missing_data_count: 0 },
      draft_sections: [
        {
          section_id: 'sec_sop_1',
          title: `Redline & Modifications (${inputs.sop_title || 'SOP-QA-014'})`,
          generated_by: 'AI',
          verified: false,
          content:
            'Section 4.2 révisée : Le pharmacien vérificateur contrôle les valeurs extraites par rapport aux fichiers sources immuables sans jamais écraser les données originales.',
          tables: [
            {
              headers: ['Section', 'Ancienne version', 'Nouveau projet'],
              rows: [
                ['§4.2', 'Modification directe admise', 'Justification obligatoire + trace ALCOA+'],
                ['§4.3', 'Formulaire FR-QA-009 v1.0', 'Référence obsolète détectée'],
              ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_sop_1',
              label: 'Décret 22-247',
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
      exceptions: [
        {
          exception_id: 'exp_sop_01',
          source_engine: 'DETERMINISTIC',
          severity: 'MEDIUM',
          category: 'BROKEN_FORM_REFERENCE',
          title: 'Référence documentaire retirée (§4.3 · FR-QA-009 v1.0)',
          description: 'Le contrôleur de références croisées indique que FR-QA-009 v1.0 est archivé.',
          suggested_action: 'Remplacer par FR-QA-012 v2.0 dans le texte avant approbation.',
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : '2',
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'RULE_CHECK_FAILED', timestamp: now, details: 'Référence obsolète FR-QA-009 détectée' },
      ],
    };
  }

  private buildModule6Mock(
    productCode: string,
    inputs: Record<string, string>,
    primaryFile: { file_id: string; file_name: string },
    isPdf: boolean,
    now: string,
  ): AiBridgeResponse {
    return {
      module_id: 'module_6',
      status: 'Exceptions Detected',
      is_synthetic_data: true,
      template_version: 'APQR-2026-v1.0',
      summary: { total_checks: 30, deterministic_flags: 1, ai_flags: 0, missing_data_count: 1 },
      draft_sections: [
        {
          section_id: 'sec_apqr_1',
          title: `Statistiques SPC & Capabilité (${productCode})`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content:
            'Calculs SPC déterministes sur la période sélectionnée : Moyenne dosage = 99.6%, Cpk = 1.28, Ppk = 1.23 (échantillon réduit — interprétation exploratoire). Données manquantes détectées : [MISSING DATA - PHARMACIST INPUT REQUIRED] pour lot LOT-2026-118.',
          tables: [
            {
              headers: ['Indicateur', 'Valeur Calculée', 'Observation'],
              rows: [
                ['Moyenne Dosage', '99.6 %', 'Dans limites 95.0 – 105.0 %'],
                ['Cpk / Ppk', '1.28 / 1.23', 'Avertissement faible taille d’échantillon'],
                ['Complétude dossiers', '[MISSING DATA - PHARMACIST INPUT REQUIRED]', 'Dossier LOT-2026-118 absent'],
              ],
            },
          ],
          charts: [
            { type: 'spc_summary', ucl: 103.2, cl: 99.6, lcl: 96.0, points: [99.2, 99.8, 98.9, 100.1, 99.6, 100.4, 99.1, 99.7] },
          ],
          citations: [
            {
              citation_id: 'cit_apqr_1',
              label: 'Cpk 1.28',
              source_ref: {
                file_id: primaryFile.file_id,
                file_name: primaryFile.file_name,
                location_type: isPdf ? 'pdf_page' : 'row',
                location: isPdf ? '1' : '3',
                bounding_box: null,
              },
            },
          ],
        },
      ],
      exceptions: [
        {
          exception_id: 'exp_apqr_01',
          source_engine: 'DETERMINISTIC',
          severity: 'HIGH',
          category: 'MISSING_APQR_RECORD',
          title: 'Porte de complétude APQR : dossier LOT-2026-118 manquant',
          description: 'Un dossier requis est absent des données importées. Aucune estimation manquante n’a été inventée.',
          suggested_action: 'Joindre le dossier manquant ou documenter l’exclusion justifiée.',
          verified: false,
          source_ref: {
            file_id: primaryFile.file_id,
            file_name: primaryFile.file_name,
            location_type: isPdf ? 'pdf_page' : 'row',
            location: isPdf ? '1' : '2',
            bounding_box: null,
          },
        },
      ],
      audit_events: [
        { action: 'RULE_CHECK_FAILED', timestamp: now, details: 'Porte de complétude APQR bloquée (1 dossier manquant)' },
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
    let totalShipped = 80000;
    let totalReturned = 65000;
    const quarantined = 20000;
    const sampleRows: string[][] = [];

    if (!isPdf && primaryFile.stored_path && fs.existsSync(primaryFile.stored_path)) {
      const ext = path.extname(primaryFile.file_name).toLowerCase();
      if (ext === '.csv' || ext === '.xlsx') {
        const sheets = this.storage.parseSpreadsheetBuffer(fs.readFileSync(primaryFile.stored_path), primaryFile.file_name);
        const sheet = sheets[0];
        if (sheet && sheet.rows.length > 0) {
          let sumDisp = 0;
          let sumRet = 0;
          for (const r of sheet.rows) {
            const disp = parseInt(String(r.cells[2] || '').replace(/[^\d]/g, ''), 10) || 0;
            const ret = parseInt(String(r.cells[3] || '').replace(/[^\d]/g, ''), 10) || 0;
            if (disp > 0) {
              sumDisp += disp;
              sumRet += ret;
              sampleRows.push([r.cells[0] || `Row ${r.rowNumber}`, String(disp), String(ret), String(disp - ret)]);
            }
          }
          if (sumDisp > 0) {
            totalShipped = sumDisp;
            totalReturned = sumRet;
          }
        }
      }
    }

    const manufactured = totalShipped + quarantined;
    const unrecovered = totalShipped - totalReturned;

    return {
      module_id: 'module_7',
      status: unrecovered > 0 ? 'Exceptions Detected' : 'Pending Pharmacist Sign-Off',
      is_synthetic_data: true,
      template_version: 'ANPP-Gd-DVIV01-V01',
      summary: {
        total_checks: 12,
        deterministic_flags: unrecovered > 0 ? 1 : 0,
        ai_flags: 0,
        missing_data_count: 0,
      },
      draft_sections: [
        {
          section_id: 'sec_rec_1',
          title: `Réconciliation ANPP Gd-DVIV01/V01 · ${batchId}`,
          generated_by: 'DETERMINISTIC',
          verified: true,
          content: `Équation réglementaire : Fabriqué (${manufactured.toLocaleString()}) = Quarantaine (${quarantined.toLocaleString()}) + Retourné (${totalReturned.toLocaleString()}) + Non récupéré (${unrecovered.toLocaleString()}). Niveau ANPP : ${inputs.anpp_severity_level || 'Note 09-2026'}.`,
          tables: [
            {
              headers: ['Grossiste / Entrepôt', 'Expédié', 'Retourné', 'Non récupéré'],
              rows: sampleRows.length
                ? sampleRows
                : [
                    ['Alger · Grossiste D-001', '40000', '35000', '5000'],
                    ['Oran · Grossiste D-002', '25000', '20000', '5000'],
                    ['Constantine · Grossiste D-003', '15000', '10000', '5000'],
                  ],
            },
          ],
          charts: [],
          citations: [
            {
              citation_id: 'cit_rec_1',
              label: `${unrecovered} non récupérés`,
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
        unrecovered > 0
          ? [
              {
                exception_id: 'exp_rec_01',
                source_engine: 'DETERMINISTIC',
                severity: 'HIGH',
                category: 'UNRECOVERED_RECALL_UNITS',
                title: `${unrecovered} unités restent non récupérées sur la distribution`,
                description: 'La clôture (Étape 2) nécessite une relance ou attestation de destruction des grossistes concernés.',
                suggested_action: 'Confirmer le suivi grossistes pour soumettre l’alerte Étape 1 ANPP.',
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
        { action: 'AI_DRAFT_GENERATED', timestamp: now, details: 'Tableau de réconciliation ANPP Gd-DVIV01/V01 calculé' },
      ],
    };
  }
}
