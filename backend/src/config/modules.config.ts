export type ModuleFieldType = 'text' | 'textarea' | 'select' | 'date';

export interface ModuleFieldOption {
  value: string;
  labelFr: string;
  labelEn: string;
}

export interface ModuleFieldSchema {
  name: string;
  type: ModuleFieldType;
  required: boolean;
  labelFr: string;
  labelEn: string;
  placeholderFr?: string;
  placeholderEn?: string;
  lockedWhen?: { field: string; value: string };
  options?: ModuleFieldOption[];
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

export const GMP_MODULES: GmpModuleDefinition[] = [
  {
    module_id: 'module_1',
    code: '01',
    titleFr: 'Dossier de Lot (BMR)',
    titleEn: 'Batch Manufacturing Record (BMR)',
    descriptionFr:
      'Compilation du dossier de lot, calcul bilan matière/étiquettes et rapport d’exceptions ALCOA+.',
    descriptionEn:
      'Compiled batch packet, mass/label reconciliation and ALCOA+ exception summary.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_bmr_lot089.csv'],
    defaultInputs: {
      product_code: 'AMX-500-CAP',
      batch_id: 'LOT-2026-089',
      production_line_id: 'LIGNE-COMP-02',
      packaging_line_id: 'LIGNE-COND-01',
      mbr_version: 'MBR-AMX500-v2.1',
    },
    fields: [
      { name: 'product_code', type: 'text', required: true, labelFr: 'Code produit', labelEn: 'Product code', placeholderEn: 'AMX-500-CAP', placeholderFr: 'AMX-500-CAP' },
      { name: 'batch_id', type: 'text', required: true, labelFr: 'Numéro de lot', labelEn: 'Batch ID', placeholderEn: 'LOT-2026-089', placeholderFr: 'LOT-2026-089' },
      { name: 'production_line_id', type: 'text', required: true, labelFr: 'Ligne de production', labelEn: 'Production line ID' },
      { name: 'packaging_line_id', type: 'text', required: true, labelFr: 'Ligne de conditionnement', labelEn: 'Packaging line ID' },
      { name: 'mbr_version', type: 'text', required: true, labelFr: 'Version MBR maître', labelEn: 'Master MBR version' },
    ],
  },
  {
    module_id: 'module_2',
    code: '02',
    titleFr: 'Dossier CQ & Certificat d’Analyse',
    titleEn: 'QC Laboratory Dossier & CoA',
    descriptionFr:
      'Comparaison aux spécifications Ph. Eur./USP/AMM, contrôles LIMS immuables et préparation du CoA.',
    descriptionEn:
      'Specification comparator, read-only LIMS cross-checking and controlled CoA draft.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_qc_assay_lot089.csv'],
    defaultInputs: {
      batch_id: 'LOT-2026-089',
      material_type: 'FINISHED_PRODUCT',
      specification_version: 'SPEC-AMX500-v3.0',
      pharmacopeia_standard: 'EP',
    },
    fields: [
      { name: 'batch_id', type: 'text', required: true, labelFr: 'Numéro de lot', labelEn: 'Batch ID' },
      {
        name: 'material_type',
        type: 'select',
        required: true,
        labelFr: 'Type de matière',
        labelEn: 'Material type',
        options: [
          { value: 'RAW_MATERIAL', labelFr: 'Matière première', labelEn: 'Raw Material' },
          { value: 'FINISHED_PRODUCT', labelFr: 'Produit fini', labelEn: 'Finished Product' },
        ],
      },
      { name: 'specification_version', type: 'text', required: true, labelFr: 'Version spécification', labelEn: 'Specification version' },
      {
        name: 'pharmacopeia_standard',
        type: 'select',
        required: true,
        labelFr: 'Référentiel pharmacopée',
        labelEn: 'Pharmacopeia standard',
        options: [
          { value: 'EP', labelFr: 'Pharmacopée Européenne (EP)', labelEn: 'European Pharmacopoeia (EP)' },
          { value: 'USP', labelFr: 'USP', labelEn: 'USP' },
          { value: 'INTERNAL_AMM', labelFr: 'Spécification AMM interne', labelEn: 'Internal AMM Specification' },
        ],
      },
    ],
  },
  {
    module_id: 'module_3',
    code: '03',
    titleFr: 'Transfert de Méthode Analytique',
    titleEn: 'Analytical Method Transfer',
    descriptionFr:
      'Critères d’acceptation pré-verrouillés, protocole étape 1 et rapport statistique comparatif étape 2.',
    descriptionEn:
      'Pre-locked acceptance criteria, Stage 1 protocol and Stage 2 paired laboratory report.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_method_transfer_lot089.csv'],
    defaultInputs: {
      product_code: 'AMX-500-CAP',
      test_name: 'Dosage HPLC & Dissolution 30 min',
      transfer_type: 'COMPARATIVE',
      originating_lab: 'Labo QC Site Alger DZ-01',
      receiving_lab: 'Labo QC Site Constantine DZ-02',
      stage: 'STAGE_2_REPORT',
      acceptance_criteria: 'Différence moyenne <= 2.0 pp ; RSD <= 2.0% par unité',
    },
    fields: [
      { name: 'product_code', type: 'text', required: true, labelFr: 'Code produit', labelEn: 'Product code' },
      { name: 'test_name', type: 'text', required: true, labelFr: 'Paramètre analytique', labelEn: 'Test name' },
      {
        name: 'transfer_type',
        type: 'select',
        required: true,
        labelFr: 'Type de transfert',
        labelEn: 'Transfer type',
        options: [
          { value: 'COMPARATIVE', labelFr: 'Tests comparatifs', labelEn: 'Comparative Testing' },
          { value: 'CO_VALIDATION', labelFr: 'Co-validation', labelEn: 'Co-Validation' },
          { value: 'FULL_REVALIDATION', labelFr: 'Revalidation complète', labelEn: 'Full Revalidation' },
        ],
      },
      { name: 'originating_lab', type: 'text', required: true, labelFr: 'Laboratoire émetteur', labelEn: 'Originating lab' },
      { name: 'receiving_lab', type: 'text', required: true, labelFr: 'Laboratoire receveur', labelEn: 'Receiving lab' },
      {
        name: 'stage',
        type: 'select',
        required: true,
        labelFr: 'Étape du dossier',
        labelEn: 'Transfer stage',
        options: [
          { value: 'STAGE_1_PROTOCOL', labelFr: 'Étape 1 — Protocole', labelEn: 'Stage 1 — Protocol' },
          { value: 'STAGE_2_REPORT', labelFr: 'Étape 2 — Rapport final (critères verrouillés)', labelEn: 'Stage 2 — Final Report (locked criteria)' },
        ],
      },
      {
        name: 'acceptance_criteria',
        type: 'textarea',
        required: true,
        labelFr: 'Critères d’acceptation pré-verrouillés',
        labelEn: 'Pre-locked acceptance criteria',
        lockedWhen: { field: 'stage', value: 'STAGE_2_REPORT' },
      },
    ],
  },
  {
    module_id: 'module_4',
    code: '04',
    titleFr: 'Déviation / OOS / CAPA',
    titleEn: 'Deviation / OOS / CAPA',
    descriptionFr:
      'Chronologie déterministe, généalogie des lots, hypothèses pour revue pharmacien et plan CAPA.',
    descriptionEn:
      'Deterministic chronology, lot genealogy, Hypotheses for Pharmacist Review and CAPA table.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_deviation_dev087.csv'],
    defaultInputs: {
      event_category: 'LAB_OOS',
      affected_batch_ids: 'LOT-2026-089, LOT-2026-090',
      discovery_timestamp: '2026-12-03T09:15',
      incident_summary:
        'Résultat dissolution hors spécification (74% à 30 min, critère Q >= 80%) sur lot LOT-2026-089 suite à un réajustement presse non journalisé.',
    },
    fields: [
      {
        name: 'event_category',
        type: 'select',
        required: true,
        labelFr: 'Catégorie d’événement',
        labelEn: 'Event category',
        options: [
          { value: 'LAB_OOS', labelFr: 'Résultat OOS Laboratoire', labelEn: 'Lab OOS' },
          { value: 'MANUFACTURING_DEVIATION', labelFr: 'Déviation Fabrication', labelEn: 'Manufacturing Deviation' },
          { value: 'EQUIPMENT_FAILURE', labelFr: 'Défaillance Équipement', labelEn: 'Equipment Failure' },
          { value: 'RAW_MATERIAL', labelFr: 'Non-conformité Matière Première', labelEn: 'Raw Material Issue' },
        ],
      },
      { name: 'affected_batch_ids', type: 'text', required: true, labelFr: 'Lots impactés', labelEn: 'Affected batch IDs' },
      { name: 'discovery_timestamp', type: 'text', required: true, labelFr: 'Date/heure de détection', labelEn: 'Discovery timestamp' },
      { name: 'incident_summary', type: 'textarea', required: true, labelFr: 'Résumé factuel initial', labelEn: 'Incident summary' },
    ],
  },
  {
    module_id: 'module_5',
    code: '05',
    titleFr: 'Procédures Qualité (SOP)',
    titleEn: 'Written Quality Unit SOPs',
    descriptionFr:
      'Rédaction contrôlée, tableau comparatif (Redline), contrôle de références croisées et ancrage réglementaire.',
    descriptionEn:
      'Controlled SOP drafting, redline diff, broken reference check and Decree/ANPP anchors.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_sop_qa014.csv'],
    defaultInputs: {
      sop_title: 'SOP-QA-014 · Revue par exception des dossiers de lot',
      department: 'QA',
      trigger: 'REGULATORY_UPDATE',
      role_matrix: 'Rédacteur: QA Systèmes | Vérificateur: Pharmacien QA | Approbateur: Pharmacien Directeur Technique',
    },
    fields: [
      { name: 'sop_title', type: 'text', required: true, labelFr: 'Titre de la SOP', labelEn: 'SOP title' },
      {
        name: 'department',
        type: 'select',
        required: true,
        labelFr: 'Département concerné',
        labelEn: 'Department',
        options: [
          { value: 'QA', labelFr: 'Assurance Qualité (QA)', labelEn: 'QA' },
          { value: 'QC', labelFr: 'Contrôle Qualité (QC)', labelEn: 'QC' },
          { value: 'PRODUCTION', labelFr: 'Production', labelEn: 'Production' },
          { value: 'WAREHOUSE', labelFr: 'Magasin / Entrepôt', labelEn: 'Warehouse' },
        ],
      },
      {
        name: 'trigger',
        type: 'select',
        required: true,
        labelFr: 'Déclencheur',
        labelEn: 'Trigger',
        options: [
          { value: 'NEW', labelFr: 'Nouvelle procédure', labelEn: 'New SOP' },
          { value: 'PERIODIC_REVISION', labelFr: 'Révision périodique', labelEn: 'Periodic Revision' },
          { value: 'REGULATORY_UPDATE', labelFr: 'Mise à jour réglementaire', labelEn: 'Regulatory Update' },
        ],
      },
      { name: 'role_matrix', type: 'textarea', required: true, labelFr: 'Matrice des responsabilités', labelEn: 'Role responsibility matrix' },
    ],
  },
  {
    module_id: 'module_6',
    code: '06',
    titleFr: 'Revue Annuelle Qualité (APQR / RQP)',
    titleEn: 'Annual Product Quality Review (APQR)',
    descriptionFr:
      'Porte de complétude des données, cartes SPC Shewhart, indicateurs Cpk/Ppk et avertissements faible échantillon.',
    descriptionEn:
      'Data Completeness Gate, Shewhart SPC charts, Cpk/Ppk indicators and low-sample warnings.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_apqr_pct2026.csv'],
    defaultInputs: {
      product_code: 'AMX-500-CAP',
      amm_reference: 'DE-ANPP-2024-118-A',
      review_period_start: '2026-01-01',
      review_period_end: '2026-11-30',
      site_id: 'SITE-DZ-01-ALGER',
    },
    fields: [
      { name: 'product_code', type: 'text', required: true, labelFr: 'Code produit', labelEn: 'Product code' },
      { name: 'amm_reference', type: 'text', required: true, labelFr: 'Référence AMM / DE', labelEn: 'AMM reference' },
      { name: 'review_period_start', type: 'date', required: true, labelFr: 'Début de période', labelEn: 'Review period start' },
      { name: 'review_period_end', type: 'date', required: true, labelFr: 'Fin de période', labelEn: 'Review period end' },
      { name: 'site_id', type: 'text', required: true, labelFr: 'Identifiant du site', labelEn: 'Site ID' },
    ],
  },
  {
    module_id: 'module_7',
    code: '07',
    titleFr: 'Rappel & Retrait de Lot (ANPP)',
    titleEn: 'Batch Recall & Withdrawal Dossier',
    descriptionFr:
      'Note ANPP 09-2026 (Guide Gd-DVIV01/V01), suivi grossistes et réconciliation Fabriqué = Quarantaine + Retourné + Non récupéré.',
    descriptionEn:
      'ANPP Guide Gd-DVIV01/V01, distributor ledger and Manufactured = Quarantined + Returned + Unrecovered balance.',
    acceptedFileTypes: ['.csv', '.xlsx', '.pdf', '.docx'],
    hasSample: true,
    sampleFiles: ['synthetic_recall_wholesalers.csv'],
    defaultInputs: {
      batch_ids: 'LOT-2026-071',
      quarantined_units: '20000',
      anpp_severity_level: 'ANPP_TARGETED_WHOLESALER_RECALL',
      defect_description: 'Discordance notice / blister détectée sur inspection post-libération.',
      linked_event_id: 'DEV-2026-0074',
      stage: 'STAGE_1_ALERT',
    },
    fields: [
      { name: 'batch_ids', type: 'text', required: true, labelFr: 'Lots concernés', labelEn: 'Batch IDs' },
      { name: 'quarantined_units', type: 'text', required: true, labelFr: 'Unités en quarantaine entrepôt', labelEn: 'Warehouse quarantined units' },
      {
        name: 'anpp_severity_level',
        type: 'select',
        required: true,
        labelFr: 'Niveau selon Guide ANPP Gd-DVIV01/V01',
        labelEn: 'ANPP Guide Gd-DVIV01/V01 level',
        options: [
          { value: 'ANPP_URGENT_PUBLIC_ALERT', labelFr: 'Alerte urgente ANPP — Rappel tous circuits', labelEn: 'ANPP Urgent Alert — All distribution channels' },
          { value: 'ANPP_TARGETED_WHOLESALER_RECALL', labelFr: 'Retrait ciblé distribution grossistes (Note 09-2026)', labelEn: 'Targeted wholesaler withdrawal (Note 09-2026)' },
          { value: 'ANPP_PREVENTIVE_QUARANTINE', labelFr: 'Quarantaine préventive entrepôt & blocs grossistes', labelEn: 'Preventive warehouse & wholesaler quarantine' },
        ],
      },
      { name: 'defect_description', type: 'textarea', required: true, labelFr: 'Description du défaut qualité', labelEn: 'Defect description' },
      { name: 'linked_event_id', type: 'text', required: true, labelFr: 'Référence déviation / réclamation', labelEn: 'Linked event ID' },
      {
        name: 'stage',
        type: 'select',
        required: true,
        labelFr: 'Étape du rappel',
        labelEn: 'Recall stage',
        options: [
          { value: 'STAGE_1_ALERT', labelFr: 'Étape 1 — Notification urgence ANPP', labelEn: 'Stage 1 — Emergency Alert Draft' },
          { value: 'STAGE_2_CLOSURE', labelFr: 'Étape 2 — Rapport de clôture', labelEn: 'Stage 2 — Closure Report' },
        ],
      },
    ],
  },
];
