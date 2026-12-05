export interface SyntheticPersona {
  id: string;
  name: string;
  role: 'QA_PHARMACIST' | 'QC_PHARMACIST' | 'PHARMACIST_TECHNICAL_DIRECTOR';
  titleFr: string;
  titleEn: string;
}

export const SYNTHETIC_PERSONAS: SyntheticPersona[] = [
  {
    id: 'usr_qa_01',
    name: 'Dr. Amine B.',
    role: 'QA_PHARMACIST',
    titleFr: 'Pharmacien Assurance Qualité',
    titleEn: 'QA Pharmacist',
  },
  {
    id: 'usr_qc_01',
    name: 'Dr. Lina K.',
    role: 'QC_PHARMACIST',
    titleFr: 'Pharmacien Contrôle Qualité',
    titleEn: 'QC Pharmacist',
  },
  {
    id: 'usr_pdt_01',
    name: 'Dr. Karim M.',
    role: 'PHARMACIST_TECHNICAL_DIRECTOR',
    titleFr: 'Pharmacien Directeur Technique',
    titleEn: 'Pharmacist Technical Director',
  },
];

export const ALLOWED_RUN_STATUSES = [
  'Draft Ready for QA Review',
  'Exceptions Detected',
  'Pending Pharmacist Sign-Off',
] as const;

export type RunStatus = (typeof ALLOWED_RUN_STATUSES)[number];

export const APP_CONFIG = {
  name: 'PharmaDoss',
  taglineFr: 'Copilote de Documentation Qualité BPF · Données Synthétiques',
  taglineEn: 'GMP Quality Documentation Copilot · Synthetic Demo',
  defaultLocale: 'fr' as const,
  regulatoryAnchors: [
    'Décret exécutif n° 22-247',
    'Guide ANPP Gd-DVIV01/V01',
    'Loi n° 26-02 (Cadre signature)',
  ],
};

export function getAiConfig() {
  const mode = process.env.AI_MODE === 'live' ? 'live' : 'mock';
  const baseUrl = (process.env.AI_BASE_URL || 'https://kodikos-kukm.onrender.com').replace(/\/+$/, '');
  return { mode, baseUrl };
}
