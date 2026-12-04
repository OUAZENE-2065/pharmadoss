#!/usr/bin/env python3
"""
Automated downloader for verified open pharmaceutical GMP datasets,
Algerian/ANPP templates, and regulatory corpora across the 7 target documents.

Default mode downloads COMMERCIAL-SAFE and official public regulatory files only.
Flags:
  --skip-large      Skip large archives (>50 MB, e.g. IndPenSim 504 MB zip)
  --include-verify  Also download repos/datasets whose licenses need manual check
  --with-git        Clone verified GitHub repositories (requires `git`)
  --with-hf         Download verified Hugging Face datasets (requires `datasets`)
"""

import argparse
import hashlib
import subprocess
import sys
from pathlib import Path

try:
    import requests
except ImportError:
    sys.exit("Install requests first: pip install requests")

BASE_DIR = Path("gmp_datasets")
HEADERS = {"User-Agent": "GMP-Dataset-Fetcher/1.0"}

# 1. Direct HTTP downloads (Commercial-safe & official public regulatory files)
DIRECT_FILES = {
    # Shared Algerian & Global Regulatory Anchors
    "00_Regulatory_And_Algerian/Decret_Executif_22-247_JORADP_2022_046.pdf":
        "https://www.joradp.dz/FTP/jo-francais/2022/F2022046.pdf",
    "00_Regulatory_And_Algerian/CNPM_Guide_BPPV_Algerie_2025.pdf":
        "https://cnpm.org.dz/wp-content/uploads/2025/09/Guide-BPPV-24.09.2025-bis.pdf",
    "00_Regulatory_And_Algerian/ANSM_Guide_BPF_Mai_2019.pdf":
        "https://ansm.sante.fr/uploads/2020/10/20/2019-guide-bpf-mai-2019-3.pdf",
    "00_Regulatory_And_Algerian/AFMPS_BPF_Chapitre_4_Documentation_FR.pdf":
        "https://www.afmps.be/sites/default/files/content/INSP/partie_i-chapitre_4frdef.pdf",

    # Doc 1: Batch Manufacturing Record (BMR / Dossier de lot)
    "01_BMR/ASEAN_Sample_Batch_Manufacturing_Record_Annex5.pdf":
        "https://asean.org/wp-content/uploads/2021/01/Chapter-5-Annex-5-%E2%80%93-Sample-Batch-Manufacturing-Record.pdf",
    "01_BMR/ANPP_composition_dossier_liberation_de_lot.docx":
        "https://anpp.dz/download/267/telechargement/18524/composition-du-dossier-de-liberation-de-lot.docx",
    "01_BMR/ANPP_table_echantillonnage_PP_2025.pdf":
        "https://anpp.dz/download/267/telechargement/20654/table-dechantillonnage-des-pp-2.pdf",
    "01_BMR/ANPP_formulaire_reception_PP_importes_2025.docx":
        "https://anpp.dz/download/267/telechargement/20560/formulaire-de-reception-des-pp-importes-soumis-au-controle-de-liberation-de-lot.docx",
    "01_BMR/ANPP_canevas_declaration_journaliere_PP_DM_2025.xlsx":
        "https://anpp.dz/download/267/telechargement/20326/canevas-declaration-journaliere-pp-dm-revision.xlsx",
    "01_BMR/Univ_Blida_Thesis_Liberation_Des_Lots.pdf":
        "https://di.univ-blida.dz/jspui/bitstream/123456789/27687/1/LIBERATION%20DES%20LOTS.pdf",

    # Doc 2: QC Laboratory Dossier & Certificate of Analysis (CoA)
    "02_QC_Lab_CoA/ANPP_certificat_liberation_lot_PP.docx":
        "https://anpp.dz/download/267/telechargement/18522/certificat-de-liberation-de-lot-du-produit-pharmaceutique.docx",
    "02_QC_Lab_CoA/ANPP_canevas_certificat_liberation_lot.docx":
        "https://anpp.dz/download/267/telechargement/18520/canevas-de-certificat-de-liberation-de-lot.docx",
    "02_QC_Lab_CoA/ANPP_template_CA_SR_secondaire_2025.docx":
        "https://anpp.dz/download/267/telechargement/20627/template-ca-sr-secondaire.docx",
    "02_QC_Lab_CoA/EDQM_CRS_Endotoxin_BRP_Batch5_Leaflet.pdf":
        "https://crs.edqm.eu/db/4DCGI/leaflet?leaflet=E0150000_5.pdf",

    # Doc 3: Analytical Method Transfer Protocol & Report
    "03_Method_Transfer/ICH_Q2_R2_Guideline_2023.pdf":
        "https://database.ich.org/sites/default/files/ICH_Q2(R2)_Guideline_2023_1130.pdf",
    "03_Method_Transfer/WHO_TRS1044_Annex4_Tech_Transfer_2022.pdf":
        "https://cdn.who.int/media/docs/default-source/medicines/norms-and-standards/guidelines/production/trs1044-annex4-technology-transfer-in-pharmaceutical-manufacturing.pdf",
    "03_Method_Transfer/APV_Mainz_Method_Transfer_Position_Paper.pdf":
        "https://www.apv-mainz.de/fileadmin/dateiablage/apv-mainz/Publikationen/Pos.papier_027gs-1.pdf",

    # Doc 4: Deviation / OOS Investigation & CAPA Report
    "04_Deviation_CAPA/FDA_OOS_Investigation_Guidance_May2022.pdf":
        "https://www.fda.gov/media/158416/download",
    "04_Deviation_CAPA/ENSM_Thesis_Sanofi_Algerie_Complaints_CAPA.pdf":
        "https://dspace.ensmanagement.edu.dz/bitstreams/77c317c1-850d-4a31-a628-5b1490fef9e2/download",
    "04_Deviation_CAPA/Univ_Tlemcen_Thesis_CAPA_GMP.pdf":
        "https://dspace.univ-tlemcen.dz/bitstreams/2a0b6d7d-0974-4ad2-8b39-633e50619fb3/download",

    # Doc 5: Written Quality Unit SOPs
    "05_Quality_SOPs/NCI_BDP_SOP_21909_Cell_Therapy_Product_Release.pdf":
        "https://frederick.cancer.gov/sites/default/files/2022-03/Cell_Therapy_Product_Release.pdf",
    "05_Quality_SOPs/NCI_BDP_SOP_22104_ELISA_Assay.pdf":
        "https://frederick.cancer.gov/sites/default/files/2022-04/Quantitation_of_E._coli_Host_Cell_Protein_Using_the_Cygnus_Inc._ELISA_Kit.pdf",
    "05_Quality_SOPs/NCI_BDP_SOP_21404_GMP_Abbreviations.pdf":
        "https://frederick.cancer.gov/sites/default/files/2022-04/Abbreviations_Used_in_the_Biopharmaceutical_Dev_Program.pdf",
    "05_Quality_SOPs/NCI_BDP_SOP_20201_Distribution_External_Recipients.pdf":
        "https://frederick.cancer.gov/media/4315/download?ext=pdf",
    "05_Quality_SOPs/NCI_BDP_SOP_GMP_Banking.pdf":
        "https://frederick.cancer.gov/media/3092/download?ext=pdf",
    "05_Quality_SOPs/NCI_BDP_SOP_Refs_EM_Training.pdf":
        "https://frederick.cancer.gov/media/1634/download?ext=pdf",
    "05_Quality_SOPs/FDA_Pharmaceutical_Microbiology_Manual_PMM.pdf":
        "https://www.fda.gov/media/88801/download",

    # Doc 6: Annual Product Quality Review (APQR / RQP)
    "06_APQR_RQP/ICH_Q1E_Stability_Evaluation_Guideline.pdf":
        "https://database.ich.org/sites/default/files/Q1E_Guideline.pdf",
    "06_APQR_RQP/Univ_Tlemcen_Continental_LabPharm_RQP_Thesis.pdf":
        "https://dspace.univ-tlemcen.dz/bitstreams/7f25f3d0-4538-4835-b02d-0374f83a7a73/download",

    # Doc 7: Post-Release Batch Recall & Withdrawal Dossier
    "07_Recall_Withdrawal/openFDA_drug_enforcement_bulk.json.zip":
        "https://download.open.fda.gov/drug/enforcement/drug-enforcement-0001-of-0001.json.zip",
    "07_Recall_Withdrawal/HealthCanada_Recalls_FR.csv":
        "https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/SCRSAMDonneesOuvertes.csv",
    "07_Recall_Withdrawal/HealthCanada_Recalls_EN.csv":
        "https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/HCRSAMOpenData.csv",
    "07_Recall_Withdrawal/HealthCanada_Recalls_FR.json":
        "https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/SCRSAMDonneesOuvertes.json",
    "07_Recall_Withdrawal/HealthCanada_Recalls_EN.json":
        "https://recalls-rappels.canada.ca/sites/default/files/opendata-donneesouvertes/HCRSAMOpenData.json",
    "07_Recall_Withdrawal/UK_MHRA_drug_device_alerts.atom":
        "https://www.gov.uk/drug-device-alerts.atom",
    "07_Recall_Withdrawal/BDPM_FR_CIS_bdpm.txt":
        "https://base-donnees-publique.medicaments.gouv.fr/download/file/CIS_bdpm.txt",
    "07_Recall_Withdrawal/BDPM_FR_CIS_CIP_bdpm.txt":
        "https://base-donnees-publique.medicaments.gouv.fr/download/file/CIS_CIP_bdpm.txt",
    "07_Recall_Withdrawal/BDPM_FR_CIS_COMPO_bdpm.txt":
        "https://base-donnees-publique.medicaments.gouv.fr/download/file/CIS_COMPO_bdpm.txt",
    "07_Recall_Withdrawal/BDPM_FR_CIS_MITM.txt":
        "https://base-donnees-publique.medicaments.gouv.fr/download/file/CIS_MITM.txt",
    "07_Recall_Withdrawal/BDPM_FR_Schema_v5.pdf":
        "https://base-donnees-publique.medicaments.gouv.fr/download/file/Contenu_et_format_des_fichiers_telechargeables_dans_la_BDM_v5.pdf",
}

VERIFY_DIRECT_FILES = {
    "02_QC_Lab_CoA/Zenodo_HPLC_QqQ_NDMA.xlsx":
        "https://zenodo.org/records/18635800/files/HPLC-QqQ-NDMA.xlsx?download=1",
}

# 2. Mendeley Data Public API datasets (all CC BY 4.0 unless listed under VERIFY)
MENDELEY_DATASETS = [
    ("01_BMR/IndPenSim_CC_BY_4", "pdnjz7zz5x", True),       # ~504 MB (Docs 1, 4, 6)
    ("02_QC_Lab_CoA/VanLaethem_HPLC_Set1", "csm5gsmr5t", True),
    ("02_QC_Lab_CoA/VanLaethem_HPLC_Set2", "2w64h8pvkc", True),
    ("02_QC_Lab_CoA/VanLaethem_HPLC_Set3", "7v5p4gsh4z", True),
    ("07_Recall_Withdrawal/Synthetic_Pharma_Delivery_267k", "jn3xfnzfdg", False),
]

VERIFY_MENDELEY_DATASETS = [
    ("01_BMR/RxHandBD_Verify_License", "dsb5r6vskg", False),
]

# 3. Git repositories
GIT_REPOS_SAFE = {
    "01_BMR/augraphy_MIT": "https://github.com/sparkfish/augraphy.git",
    "02_QC_Lab_CoA/benchling_allotropy_MIT": "https://github.com/Benchling-Open-Source/allotropy.git",
    "02_QC_Lab_CoA/chromConverterExtraTests": "https://github.com/ethanbass/chromConverterExtraTests.git",
    "07_Recall_Withdrawal/openepcis_testdata_generator": "https://github.com/openepcis/epcis-testdata-generator.git",
}

GIT_REPOS_VERIFY = {
    "02_QC_Lab_CoA/PCoAD_Verify_License": "https://github.com/xuyimingscnu/PCoAD.git",
    "04_Deviation_CAPA/gmp_deviation_tracker_Verify": "https://github.com/judithlavric/gmp-deviation-tracker.git",
    "04_Deviation_CAPA/fda_warning_letters_pac_Verify": "https://github.com/sorakim-lab/fda-warning-letters-pac-analysis.git",
    "04_Deviation_CAPA/pharmagraph_ai_Verify": "https://github.com/AkshGoyal/pharmagraph-ai.git",
}

# 4. Hugging Face datasets
HF_DATASETS_SAFE = [
    ("05_Quality_SOPs/Jaymax_FDA_Pharmaceuticals_FAQ", "Jaymax/FDA_Pharmaceuticals_FAQ"),
    ("04_Deviation_CAPA/tim_a_wood_fda_warning_letters", "tim-a-wood/fda-warning-letters"),
    ("04_Deviation_CAPA/fda_form_483_structured", "wapplewhite4/fda-form-483-inspection-observations-structured"),
]

HF_DATASETS_VERIFY = [
    ("02_QC_Lab_CoA/ctd_commons_manifest_Verify", "tkukurin/ctd-commons-manifest"),
]


def download_file(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[SKIP] Exists: {dest}")
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"[GET ] {dest} <- {url}")
    try:
        with requests.get(url, headers=HEADERS, stream=True, timeout=120) as r:
            r.raise_for_status()
            tmp = dest.with_suffix(dest.suffix + ".part")
            with open(tmp, "wb") as f:
                for chunk in r.iter_content(chunk_size=1024 * 256):
                    if chunk:
                        f.write(chunk)
            tmp.rename(dest)
    except Exception as exc:
        print(f"[FAIL] {dest}: {exc}")


def fetch_mendeley_dataset(subdir: str, dataset_id: str, is_large: bool, skip_large: bool) -> None:
    if is_large and skip_large:
        print(f"[SKIP] Large Mendeley dataset ({dataset_id}) skipped due to --skip-large")
        return
    api_url = f"https://data.mendeley.com/public-api/datasets/{dataset_id}"
    print(f"[META] Querying Mendeley API: {api_url}")
    try:
        resp = requests.get(api_url, headers=HEADERS, timeout=120)
        resp.raise_for_status()
        meta = resp.json()
        for fobj in meta.get("files", []):
            fname = fobj["filename"]
            dl_url = fobj["content_details"]["download_url"]
            expected_sha = fobj["content_details"].get("sha256_hash")
            dest = BASE_DIR / subdir / fname
            download_file(dl_url, dest)
            if expected_sha and dest.exists():
                h = hashlib.sha256()
                with open(dest, "rb") as fh:
                    for block in iter(lambda: fh.read(1024 * 1024), b""):
                        h.update(block)
                if h.hexdigest() != expected_sha:
                    print(f"[WARN] SHA-256 mismatch on {dest}")
    except Exception as exc:
        print(f"[FAIL] Mendeley {dataset_id}: {exc}")


def clone_repo(subdir: str, repo_url: str) -> None:
    dest = BASE_DIR / subdir
    if dest.exists():
        print(f"[SKIP] Repo exists: {dest}")
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"[GIT ] Cloning {repo_url} -> {dest}")
    subprocess.run(["git", "clone", "--depth", "1", repo_url, str(dest)], check=False)


def fetch_hf_dataset(subdir: str, repo_id: str) -> None:
    try:
        from datasets import load_dataset
    except ImportError:
        print("[WARN] Install Hugging Face datasets to enable --with-hf: pip install datasets")
        return
    dest = BASE_DIR / subdir
    dest.mkdir(parents=True, exist_ok=True)
    print(f"[HF  ] Loading {repo_id} -> {dest}")
    try:
        ds = load_dataset(repo_id)
        for split_name, split_data in ds.items():
            out_csv = dest / f"{split_name}.csv"
            split_data.to_csv(str(out_csv), index=False)
            print(f"[SAVE] {out_csv} ({len(split_data)} rows)")
    except Exception as exc:
        print(f"[FAIL] HF {repo_id}: {exc}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-large", action="store_true", help="Skip large archives (>50 MB)")
    parser.add_argument("--include-verify", action="store_true", help="Include datasets needing license check")
    parser.add_argument("--with-git", action="store_true", help="Clone verified GitHub repos")
    parser.add_argument("--with-hf", action="store_true", help="Export Hugging Face datasets to CSV")
    args = parser.parse_args()

    files = dict(DIRECT_FILES)
    if args.include_verify:
        files.update(VERIFY_DIRECT_FILES)
    for rel_path, url in files.items():
        download_file(url, BASE_DIR / rel_path)

    mendeley_list = list(MENDELEY_DATASETS)
    if args.include_verify:
        mendeley_list.extend(VERIFY_MENDELEY_DATASETS)
    for subdir, dsid, is_large in mendeley_list:
        fetch_mendeley_dataset(subdir, dsid, is_large, args.skip_large)

    if args.with_git:
        repos = dict(GIT_REPOS_SAFE)
        if args.include_verify:
            repos.update(GIT_REPOS_VERIFY)
        for subdir, url in repos.items():
            clone_repo(subdir, url)

    if args.with_hf:
        hf_list = list(HF_DATASETS_SAFE)
        if args.include_verify:
            hf_list.extend(HF_DATASETS_VERIFY)
        for subdir, repo_id in hf_list:
            fetch_hf_dataset(subdir, repo_id)

    print("\nDone. All downloaded files are organized under ./gmp_datasets/")


if __name__ == "__main__":
    main()
