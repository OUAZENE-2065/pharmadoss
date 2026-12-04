# Exports built-in CRAN datasets for Doc 3 (Method Transfer) and Doc 6 (APQR / Stability)
pkgs <- c("VCA", "ILS", "expirest", "bootf2", "qcc")
missing <- pkgs[!(pkgs %in% installed.packages()[, "Package"])]
if (length(missing) > 0) install.packages(missing, repos = "https://cloud.r-project.org")

dir.create("gmp_datasets/03_Method_Transfer/CRAN_CSV", recursive = TRUE, showWarnings = FALSE)
dir.create("gmp_datasets/06_APQR_RQP/CRAN_CSV", recursive = TRUE, showWarnings = FALSE)

# --- Document 3: Analytical Method Transfer & Multi-Site Reproducibility ---
library(VCA)
data(ReproData1, package = "VCA")
data(MLrepro, package = "VCA")
data(dataEP05A2_3, package = "VCA")
data(VCAdata1, package = "VCA")
write.csv(ReproData1, "gmp_datasets/03_Method_Transfer/CRAN_CSV/VCA_ReproData1_multisite.csv", row.names = FALSE)
write.csv(MLrepro, "gmp_datasets/03_Method_Transfer/CRAN_CSV/VCA_MLrepro_multilot.csv", row.names = FALSE)
write.csv(dataEP05A2_3, "gmp_datasets/03_Method_Transfer/CRAN_CSV/VCA_CLSI_EP05A2.csv", row.names = FALSE)
write.csv(VCAdata1, "gmp_datasets/03_Method_Transfer/CRAN_CSV/VCA_VCAdata1.csv", row.names = FALSE)

library(ILS)
data(Glucose, package = "ILS")
write.csv(Glucose, "gmp_datasets/03_Method_Transfer/CRAN_CSV/ILS_ASTM_E691_Glucose_120rows.csv", row.names = FALSE)

# --- Document 6: APQR Ongoing Stability (ICH Q1E) ---
library(expirest)
data(exp1, package = "expirest")
data(exp3, package = "expirest")
write.csv(exp1, "gmp_datasets/06_APQR_RQP/CRAN_CSV/expirest_exp1_potency_53obs.csv", row.names = FALSE)
write.csv(exp3, "gmp_datasets/06_APQR_RQP/CRAN_CSV/expirest_exp3_moisture_33obs.csv", row.names = FALSE)

cat("Exported all CRAN benchmark CSVs into gmp_datasets/03_Method_Transfer/CRAN_CSV and 06_APQR_RQP/CRAN_CSV\n")
