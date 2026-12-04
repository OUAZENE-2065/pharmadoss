(() => {
  "use strict";

  /* --------------------------------------------------------------------------
   * 1. Polite Screen-Reader Live Announcer & Form Validation Sync (Modern Web Guidance)
   * -------------------------------------------------------------------------- */
  const announcer = document.createElement("div");
  announcer.setAttribute("aria-live", "polite");
  announcer.classList.add("visually-hidden");
  document.body.append(announcer);

  let announceTimer = null;
  let announcedField = null;

  const announcePolite = (msg) => {
    clearTimeout(announceTimer);
    announcer.textContent = "";
    announceTimer = setTimeout(() => {
      announcer.textContent = msg;
    }, 120);
  };

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute("aria-describedby") || "")
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
    else el.removeAttribute("aria-describedby");
  };

  const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const syncFieldAria = (el, announce = false) => {
    if (!el.matches?.("input, select, textarea") || el.readOnly) return;
    const isInvalid = supportsUserInvalid
      ? el.matches(":user-invalid")
      : (dirtyState.get(el)?.hasBlurred && !el.validity.valid);

    if (!supportsUserInvalid && dirtyState.get(el)?.hasBlurred) {
      el.classList.toggle("user-invalid-fallback", !el.validity.valid);
      el.classList.toggle("user-valid-fallback", el.validity.valid);
    }

    if (isInvalid) {
      el.setAttribute("aria-invalid", "true");
      linkError(el, true);
      flagged.add(el);
      if (announce && !announced.has(el)) {
        const errNode = document.getElementById(el.dataset.error);
        const label = el.labels?.[0]?.textContent?.replace("*", "").trim() || "";
        if (errNode) {
          announcedField = el;
          announcePolite(`${label ? label + ": " : ""}${errNode.textContent.trim()}`);
          announced.add(el);
        }
      }
    } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
      el.setAttribute("aria-invalid", "false");
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = "";
      }
    }
  };

  document.querySelectorAll("input, select, textarea").forEach((el) => {
    if (!el.readOnly) el.setAttribute("aria-invalid", "false");
  });

  document.addEventListener("blur", (e) => {
    const el = e.target;
    if (!el.matches?.("input, select, textarea")) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasBlurred = true;
    dirtyState.set(el, state);
    syncFieldAria(el, true);
  }, true);

  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el.matches?.("input, select, textarea")) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasInteracted = true;
    dirtyState.set(el, state);
    if (el.hasAttribute("aria-invalid")) syncFieldAria(el, false);
  });

  document.addEventListener("change", (e) => {
    const el = e.target;
    if (!el.matches?.("input[type='checkbox'], input[type='radio'], select")) return;
    const state = dirtyState.get(el) || { hasInteracted: true, hasBlurred: true };
    state.hasBlurred = true;
    dirtyState.set(el, state);
    syncFieldAria(el, true);
  }, true);

  const resetFormValidation = (form) => {
    form.reset();
    for (const ctrl of form.elements) {
      dirtyState.delete(ctrl);
      flagged.delete(ctrl);
      announced.delete(ctrl);
      ctrl.classList.remove("user-invalid-fallback", "user-valid-fallback");
      if (ctrl.matches("input, select, textarea") && !ctrl.readOnly) {
        ctrl.setAttribute("aria-invalid", "false");
        linkError(ctrl, false);
      }
    }
  };

  /* --------------------------------------------------------------------------
   * 2. Native <dialog> Progressive Enhancement
   * -------------------------------------------------------------------------- */
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dlg.addEventListener("pointerdown", (e) => { pressedOutside = isOutside(e, dlg); });
      dlg.addEventListener("pointerup", (e) => { if (pressedOutside && isOutside(e, dlg)) dlg.close(""); });
    }
  }

  document.querySelectorAll("dialog").forEach((dlg) => {
    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
    });
  });

  const dlgControlled = document.getElementById("dialog-controlled-action");
  const dlgControlledMsg = document.getElementById("dlg-ctrl-message");
  const showControlledDialog = (msg) => {
    dlgControlledMsg.textContent = msg;
    dlgControlled.showModal();
  };
  document.getElementById("dlg-ctrl-close-x").addEventListener("click", () => dlgControlled.close("close"));

  /* --------------------------------------------------------------------------
   * 3. Primary View Routing (Overview, Master Data, Modules 01–07)
   * -------------------------------------------------------------------------- */
  const viewMeta = {
    overview: { crumb: "Quality workspace", title: "Quality Workspace | SÉRA Pharmaceutical GMP Workbench", frCrumb: "Espace qualité BPF" },
    "master-data": { crumb: "Shared master data", title: "Shared Master Data | SÉRA GMP Workbench", frCrumb: "Données de référence" },
    bmr: { crumb: "BMR audit", title: "BMR-26-0142 Audit | SÉRA GMP Workbench", frCrumb: "Revue dossier de lot (BPF)" },
    qc: { crumb: "QC dossier & CoA", title: "QC-26-0321 & CoA | SÉRA GMP Workbench", frCrumb: "Dossier CQ & Certificat d'Analyse" },
    transfer: { crumb: "Method transfer", title: "AMT-26-0018 Method Transfer | SÉRA GMP Workbench", frCrumb: "Transfert analytique" },
    deviation: { crumb: "Deviation / OOS / CAPA", title: "DEV-26-0087 Investigation | SÉRA GMP Workbench", frCrumb: "Déviation / OOS / CAPA" },
    sop: { crumb: "Quality SOPs", title: "SOP-QA-014 Review | SÉRA GMP Workbench", frCrumb: "Procédures Qualité (SOP)" },
    apqr: { crumb: "APQR / RQP", title: "APQR-26-PCT Review | SÉRA GMP Workbench", frCrumb: "Revue Annuelle Qualité (RQP)" },
    recall: { crumb: "Recall / Withdrawal", title: "REC-26-0003 Recall | SÉRA GMP Workbench", frCrumb: "Rappel / Retrait ANPP" }
  };

  let currentView = "overview";
  let currentLang = "en";
  const breadcrumbEl = document.getElementById("breadcrumb-text");

  const updateBreadcrumb = () => {
    const meta = viewMeta[currentView] || viewMeta.overview;
    const prefix = currentLang === "fr" ? "Qualité pharmaceutique / " : "Manufacturing quality / ";
    const label = currentLang === "fr" ? meta.frCrumb : meta.crumb;
    breadcrumbEl.textContent = prefix + label;
  };

  const navigateToView = (viewName, focusMain = false) => {
    if (!viewMeta[viewName]) return;
    currentView = viewName;

    document.querySelectorAll(".view-panel").forEach((panel) => {
      panel.hidden = panel.id !== `view-${viewName}`;
    });

    document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
      if (btn.dataset.view === viewName) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    document.title = viewMeta[viewName].title;
    updateBreadcrumb();

    if (focusMain) {
      document.getElementById("main-workspace").focus();
    }
  };

  document.querySelectorAll("[data-view], [data-open-view]").forEach((el) => {
    el.addEventListener("click", () => {
      const target = el.dataset.view || el.dataset.openView;
      navigateToView(target, true);
      if (el.dataset.bmrTab) {
        const tabBtn = document.getElementById(el.dataset.bmrTab);
        if (tabBtn) activateTab(tabBtn);
      }
    });
  });

  document.querySelectorAll("[data-controlled-action]").forEach((btn) => {
    btn.addEventListener("click", () => showControlledDialog(btn.dataset.controlledAction));
  });

  /* --------------------------------------------------------------------------
   * 4. EN | FR Language Switch
   * -------------------------------------------------------------------------- */
  const btnEn = document.getElementById("lang-en");
  const btnFr = document.getElementById("lang-fr");

  const setLang = (lang) => {
    currentLang = lang;
    document.documentElement.lang = lang;
    btnEn.setAttribute("aria-pressed", String(lang === "en"));
    btnFr.setAttribute("aria-pressed", String(lang === "fr"));
    document.querySelectorAll("[data-i18n-en]").forEach((el) => {
      el.textContent = lang === "fr" ? el.dataset.i18nFr : el.dataset.i18nEn;
    });
    updateBreadcrumb();
    announcePolite(lang === "fr" ? "Affichage réglementaire français activé." : "English primary interface enabled.");
  };

  btnEn.addEventListener("click", () => setLang("en"));
  btnFr.addEventListener("click", () => setLang("fr"));

  /* --------------------------------------------------------------------------
   * 5. Accessible Tabs on Module 01 (BMR Audit)
   * -------------------------------------------------------------------------- */
  const bmrTablist = document.getElementById("bmr-tablist");
  const bmrTabs = [...bmrTablist.querySelectorAll('[role="tab"]')];
  const bmrPanels = [...document.querySelectorAll('#view-bmr [role="tabpanel"]')];

  const activateTab = (selectedTab) => {
    bmrTabs.forEach((tab) => {
      const isSelected = tab === selectedTab;
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
    });

    bmrPanels.forEach((panel) => {
      const isMatch = panel.getAttribute("aria-labelledby") === selectedTab.id;
      if (isMatch) {
        panel.removeAttribute("hidden");
        panel.tabIndex = 0;
      } else {
        panel.setAttribute("hidden", "until-found");
        panel.removeAttribute("tabindex");
      }
    });
  };

  bmrTabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab));
  });

  bmrTablist.addEventListener("keydown", (e) => {
    const idx = bmrTabs.indexOf(document.activeElement);
    if (idx === -1) return;
    let nextIdx = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % bmrTabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + bmrTabs.length) % bmrTabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = bmrTabs.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      bmrTabs[nextIdx].focus();
      activateTab(bmrTabs[nextIdx]);
    }
  });

  bmrPanels.forEach((panel) => {
    panel.addEventListener("beforematch", () => {
      const tab = document.getElementById(panel.getAttribute("aria-labelledby"));
      if (tab) activateTab(tab);
    });
  });

  /* --------------------------------------------------------------------------
   * 6. Overview Review Queue Filters & Row Clicks
   * -------------------------------------------------------------------------- */
  const filterPills = document.querySelectorAll("[data-queue-filter]");
  const queueBody = document.querySelector("#review-queue-table tbody");

  filterPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      const filter = pill.dataset.queueFilter;
      filterPills.forEach((p) => p.setAttribute("aria-pressed", String(p === pill)));
      let visibleCount = 0;
      queueBody.querySelectorAll("tr").forEach((row) => {
        const matches = filter === "all" || row.dataset.queueState === filter;
        row.hidden = !matches;
        if (matches) visibleCount++;
      });
      announcePolite(`Showing ${visibleCount} queue dossiers for filter ${pill.textContent.trim()}.`);
    });
  });

  /* --------------------------------------------------------------------------
   * 7. Shared Master Data Interactive Row Inspector
   * -------------------------------------------------------------------------- */
  const mdRecords = {
    "PCT-500": {
      code: "PCT-500 · Paracetamol 500 mg",
      name: "Paracetamol 500 mg Tablet · DE ANPP/2024/118-A",
      status: "Active · Specification SP-PCT-500 v5.0",
      modules: "BMR Audit, QC CoA, APQR / RQP",
      notes: "Registered Algerian marketing authorization DE ANPP/2024/118-A. Read-only in workflow modules."
    },
    "MBR-PCT-500": {
      code: "MBR-PCT-500 · Master BMR",
      name: "Master Batch Record · Yield target 98.0–101.0%",
      status: "Approved v4.2 · Verified",
      modules: "BMR Audit, APQR / RQP",
      notes: "Defines deterministic reconciliation formulas for packaging labels and tablet bulk yield."
    },
    "EQ-BL-014": {
      code: "EQ-BL-014 · Blister Line B2",
      name: "Blister Packaging Line B2 · Counter Sensor",
      status: "Calibrated · Valid through 01 Nov 2027",
      modules: "BMR Audit",
      notes: "Certificate CAL-BL014-26.pdf linked to Batch PCT-26-114 verification."
    },
    "EQ-M-04": {
      code: "EQ-M-04 · Granulator Mixer",
      name: "Granulator Mixer GM-200 · Line A",
      status: "Renewal due 18 Dec 2026",
      modules: "BMR Audit · APQR / RQP",
      notes: "Authors cannot approve their own master changes. Qualified Person electronic signature required under Law No. 26-02."
    },
    "DIST-DZ-19": {
      code: "DIST-DZ-19 · Distributor Registry",
      name: "Central Pharmacy & Wilaya Distributors (14)",
      status: "Active · ANPP Note 09-2026",
      modules: "Recall / Withdrawal (Gd-DVIV01/V01)",
      notes: "Synchronized ERP distribution master list for dispatch trail and quarantine reconciliation."
    }
  };

  document.querySelectorAll("#md-registry-table tbody tr").forEach((row) => {
    row.addEventListener("click", () => {
      const rec = mdRecords[row.dataset.mdCode];
      if (!rec) return;
      document.getElementById("md-inspector-code").textContent = rec.code;
      document.getElementById("md-inspector-name").textContent = rec.name;
      document.getElementById("md-inspector-status").textContent = rec.status;
      document.getElementById("md-inspector-modules").textContent = rec.modules;
      document.getElementById("md-inspector-notes").textContent = rec.notes;
      announcePolite(`Inspecting master record ${rec.code}.`);
    });
  });

  /* --------------------------------------------------------------------------
   * 8. Synchronized Source Anchor Highlight & Correction Modal Engine
   * -------------------------------------------------------------------------- */
  const pulseElement = (el) => {
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    el.classList.add("is-pulsing");
    setTimeout(() => el.classList.remove("is-pulsing"), 1400);
  };

  document.getElementById("btn-sync-bmr-anchor").addEventListener("click", () => {
    pulseElement(document.getElementById("bmr-source-paper"));
    announcePolite("Source viewer synchronized to Signed BMR-0142.pdf page 18 row 07: 180,800 labels issued.");
  });

  document.getElementById("btn-sync-qc-lims").addEventListener("click", () => {
    pulseElement(document.getElementById("qc-lims-pane"));
    announcePolite("Synchronized to Validated LIMS result RES-26-4218: 96% dissolution at 30 minutes.");
  });

  const dlgCorr = document.getElementById("dialog-correction");
  const formCorr = document.getElementById("form-correction");
  let activeCorrectionMode = "bmr";

  const openCorrectionModal = (mode, config) => {
    activeCorrectionMode = mode;
    resetFormValidation(formCorr);
    document.getElementById("dlg-corr-kicker").textContent = config.kicker;
    document.getElementById("dlg-corr-title").textContent = config.title;
    document.getElementById("corr-source-anchor").value = config.anchor;
    document.getElementById("corr-original-val").value = config.original;
    document.getElementById("corr-new-val").value = config.suggested || "";
    document.getElementById("dlg-corr-submit").textContent = config.submitLabel;
    dlgCorr.showModal();
  };

  document.getElementById("dlg-corr-close-x").addEventListener("click", () => dlgCorr.close("cancel"));
  document.getElementById("dlg-corr-cancel").addEventListener("click", () => dlgCorr.close("cancel"));

  document.getElementById("btn-correct-bmr").addEventListener("click", () => {
    openCorrectionModal("bmr", {
      kicker: "BMR EX-01 · HUMAN OCR VERIFICATION",
      title: "Correct extracted label count",
      anchor: "MES · Signed BMR-0142.pdf · p.18 / row 07",
      original: "180,000 (OCR 82%)",
      suggested: "180,800",
      submitLabel: "Confirm & log correction"
    });
  });

  document.getElementById("btn-reject-bmr").addEventListener("click", () => {
    openCorrectionModal("bmr-reject", {
      kicker: "BMR EX-01 · FINDING REJECTION",
      title: "Reject EX-01 discrepancy finding",
      anchor: "MES · Signed BMR-0142.pdf · p.18 / row 07",
      original: "180,000 (OCR 82%)",
      suggested: "Retain 180,000 · Rejected",
      submitLabel: "Record rejection & reason"
    });
  });

  document.getElementById("btn-correct-qc").addEventListener("click", () => {
    openCorrectionModal("qc", {
      kicker: "QC-26-0321 · DRAFT COA CORRECTION",
      title: "Reconcile CoA draft to LIMS",
      anchor: "LIMS · RES-26-4218 · Dissolution 30 min",
      original: "86% (Draft CoA)",
      suggested: "96%",
      submitLabel: "Update CoA draft & log"
    });
  });

  document.getElementById("btn-propose-md-edit").addEventListener("click", () => {
    openCorrectionModal("master-data", {
      kicker: "MASTER REGISTRY CHANGE REQUEST",
      title: "Propose governed master edit",
      anchor: document.getElementById("md-inspector-code").textContent,
      original: document.getElementById("md-inspector-status").textContent,
      suggested: "",
      submitLabel: "Submit change proposal"
    });
  });

  document.getElementById("btn-inspect-md-history").addEventListener("click", () => {
    showControlledDialog("Master Registry v4.2 history displayed: EQ-M-04 calibration due 18 Dec 2026 verified against QMS Metrology Log.");
  });

  document.getElementById("btn-add-capa").addEventListener("click", () => {
    openCorrectionModal("capa", {
      kicker: "DEV-26-0087 · NEW CAPA ITEM",
      title: "Propose CAPA action",
      anchor: "QMS · DEV-26-0087 · PCT-26-109",
      original: "Open phase I investigation",
      suggested: "Perform Press P-03 force sensor recalibration",
      submitLabel: "Add proposed CAPA"
    });
  });

  document.getElementById("btn-record-dev-assessment").addEventListener("click", () => {
    openCorrectionModal("dev-assess", {
      kicker: "DEV-26-0087 · PHARMACIST ASSESSMENT",
      title: "Record pharmacist investigation rationale",
      anchor: "LIMS · RES-26-4181 (71% / Q ≥ 80%)",
      original: "Root cause unconfirmed",
      suggested: "Phase I confirmed valid lab test; escalate to Phase II compression study",
      submitLabel: "Save controlled assessment"
    });
  });

  const auditBody = document.getElementById("audit-history-body");
  const auditCountEl = document.getElementById("audit-count");

  const appendAuditRow = (eventText, reasonText) => {
    const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + " CET";
    const tr = document.createElement("tr");
    tr.className = "row-highlight-mint";
    tr.innerHTML = `<th scope="row"></th><td>Dr. Leïla Benali</td><td></td><td></td>`;
    tr.children[0].textContent = now;
    tr.children[2].textContent = eventText;
    tr.children[3].textContent = reasonText;
    auditBody.prepend(tr);
    auditCountEl.textContent = String(auditBody.children.length);
  };

  formCorr.addEventListener("submit", (e) => {
    e.preventDefault();
    const controls = [...formCorr.elements].filter((el) => el.matches("input, textarea") && !el.readOnly);
    let firstInvalid = null;
    for (const ctrl of controls) {
      const state = dirtyState.get(ctrl) || { hasInteracted: true, hasBlurred: true };
      state.hasInteracted = true;
      state.hasBlurred = true;
      dirtyState.set(ctrl, state);
      if (!ctrl.checkValidity()) {
        syncFieldAria(ctrl, false);
        if (!firstInvalid) firstInvalid = ctrl;
      }
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const verifiedVal = document.getElementById("corr-new-val").value.trim();
    const reason = document.getElementById("corr-reason").value.trim();

    if (activeCorrectionMode === "bmr") {
      const numeric = parseInt(verifiedVal.replace(/[^\d]/g, ""), 10);
      const diff = Number.isFinite(numeric) ? numeric - 180800 : 0;
      const diffLabel = diff === 0 ? "0 labels (Balanced)" : `${diff} labels`;

      document.getElementById("ex01-issued-cell").innerHTML = `<strong>${verifiedVal}</strong>`;
      document.getElementById("ex01-diff-cell").innerHTML = `<strong>${diffLabel}</strong>`;
      document.getElementById("compiled-issued").textContent = verifiedVal;
      document.getElementById("compiled-diff").textContent = diffLabel;

      const pill = document.getElementById("ex01-pill");
      pill.textContent = diff === 0 ? "Verified & balanced" : "Corrected with reason";
      pill.className = "status-pill status-success";
      document.getElementById("ex01-headline").textContent = diff === 0
        ? `Issued labels reconciled with source (${verifiedVal})`
        : `Corrected label count (${verifiedVal}; variance ${diffLabel})`;

      document.getElementById("ex01-ocr-note").textContent = `Verified by Dr. Leïla Benali (${verifiedVal}; original 180,000 preserved in audit trail).`;
      document.getElementById("ex01-ocr-note").style.color = "var(--ink-teal)";
      document.getElementById("bmr-open-count").textContent = "0";
      document.getElementById("bmr-version-label").textContent = "Draft v0.4 · Ready";

      const banner = document.getElementById("bmr-status-banner");
      banner.className = "banner banner-success";
      document.getElementById("bmr-banner-tag").textContent = "All Exceptions Resolved";
      document.getElementById("bmr-banner-copy").textContent = "Ready for Qualified Person review (Dr. Yacine Meziane · Law No. 26-02).";

      document.getElementById("ev-bmr-status").textContent = "Verified (18/18)";
      document.getElementById("ev-bmr-status").className = "status-pill status-success";

      document.getElementById("btn-request-qa-approval").disabled = false;
      document.getElementById("kpi-open-bmr").textContent = "00";
      document.getElementById("kpi-open-bmr-sub").textContent = "Resolved · ready";
      document.getElementById("queue-bmr-state").textContent = "Ready for QP approval";
      document.getElementById("count-exc").textContent = "0";
      document.getElementById("count-ready").textContent = "3";
      document.getElementById("overview-banner-text").textContent = "All BMR exceptions resolved. BMR-26-0142 is ready for Qualified Person signature.";

      appendAuditRow(`EX-01 · Issued labels corrected (180,000 → ${verifiedVal})`, reason);
    } else if (activeCorrectionMode === "qc") {
      document.getElementById("qc-diss-draft").innerHTML = `<strong>${verifiedVal}</strong>`;
      document.getElementById("qc-diss-check").textContent = "Match (Reconciled)";
      document.getElementById("qc-diss-check").className = "status-pill status-success";
      document.getElementById("qc-diss-row").classList.remove("row-highlight-amber");
      document.getElementById("qc-banner").className = "banner banner-success";
      document.getElementById("qc-banner-tag").textContent = "Reconciled";
      document.getElementById("qc-banner-copy").textContent = "CoA draft updated with recorded justification; original LIMS source unchanged.";
      appendAuditRow(`QC-26-0321 · CoA Dissolution draft corrected (86% → ${verifiedVal})`, reason);
    } else if (activeCorrectionMode === "capa") {
      const tr = document.createElement("tr");
      tr.className = "row-highlight-mint";
      tr.innerHTML = `<th scope="row"></th><td>QA / Production</td><td>10 Dec 2026</td><td>Proposed</td>`;
      tr.children[0].textContent = verifiedVal;
      document.getElementById("capa-table-body").append(tr);
      appendAuditRow(`DEV-26-0087 · Proposed CAPA added: ${verifiedVal}`, reason);
    } else if (activeCorrectionMode === "master-data") {
      appendAuditRow(`Master Registry edit proposed (${verifiedVal})`, reason);
    } else {
      appendAuditRow(`${activeCorrectionMode} logged: ${verifiedVal}`, reason);
    }

    dlgCorr.close("submitted");
    showControlledDialog(`Recorded "${verifiedVal}" in immutable audit history with mandatory reason: "${reason}".`);
    announcePolite("Controlled correction saved and logged in audit history.");
  });

  document.getElementById("btn-request-qa-approval").addEventListener("click", () => {
    document.getElementById("bmr-approval-kpi").textContent = "Requested · Law 26-02";
    appendAuditRow("BMR-26-0142 · Submitted to Pharmacien Responsable (Dr. Yacine Meziane)", "All 18 sources verified · Decree 22-247 / Law 26-02");
    showControlledDialog("Approval request transmitted to Dr. Yacine Meziane (Pharmacien Responsable) for qualified electronic signature under Law No. 26-02.");
  });

  /* --------------------------------------------------------------------------
   * 9. New Dossier Modal Form
   * -------------------------------------------------------------------------- */
  const dlgNew = document.getElementById("dialog-new-dossier");
  const formNew = document.getElementById("form-new-dossier");

  document.getElementById("btn-open-new-dossier").addEventListener("click", () => {
    resetFormValidation(formNew);
    dlgNew.showModal();
  });
  document.getElementById("dlg-new-close-x").addEventListener("click", () => dlgNew.close("cancel"));
  document.getElementById("dlg-new-cancel").addEventListener("click", () => dlgNew.close("cancel"));

  formNew.addEventListener("submit", (e) => {
    e.preventDefault();
    const controls = [...formNew.elements].filter((el) => el.matches("input, select"));
    let firstInvalid = null;
    for (const ctrl of controls) {
      const state = dirtyState.get(ctrl) || { hasInteracted: true, hasBlurred: true };
      state.hasInteracted = true;
      state.hasBlurred = true;
      dirtyState.set(ctrl, state);
      if (!ctrl.checkValidity()) {
        syncFieldAria(ctrl, false);
        if (!firstInvalid) firstInvalid = ctrl;
      }
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const modVal = document.getElementById("new-module").value;
    const modText = document.getElementById("new-module").selectedOptions[0].textContent.replace(/^\d+\s*·\s*/, "");
    const prod = document.getElementById("new-product").value;
    const batch = document.getElementById("new-batch").value.trim().toUpperCase();
    const code = `${modVal.toUpperCase()}-26-${batch.slice(-3)}`;

    const tr = document.createElement("tr");
    tr.dataset.queueState = "ready";
    tr.innerHTML = `<th scope="row"></th><td></td><td></td><td>08 Dec 2026</td><td>Draft assembled</td><td><button type="button" class="table-action-btn">Open →</button></td>`;
    tr.children[0].textContent = code;
    tr.children[1].textContent = `${prod} (${batch})`;
    tr.children[2].textContent = modText;
    tr.querySelector("button").addEventListener("click", () => navigateToView(modVal, true));
    queueBody.prepend(tr);

    const kpiCount = document.getElementById("kpi-active-dossiers");
    kpiCount.textContent = String(parseInt(kpiCount.textContent, 10) + 1);
    document.getElementById("count-all").textContent = String(queueBody.children.length);
    const readyCountEl = document.getElementById("count-ready");
    readyCountEl.textContent = String(queueBody.querySelectorAll('tr[data-queue-state="ready"]').length);

    dlgNew.close("created");
    announcePolite(`Assembled draft dossier ${code} for ${prod}.`);
  });

  /* --------------------------------------------------------------------------
   * 10. Quality SOPs: Redline Jump Links & Broken Reference Replacement
   * -------------------------------------------------------------------------- */
  document.querySelectorAll("[data-jump-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.jumpTarget);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  const dlgSop = document.getElementById("dialog-sop-replace");
  const formSop = document.getElementById("form-sop-replace");

  document.getElementById("btn-replace-sop-ref").addEventListener("click", () => dlgSop.showModal());
  document.getElementById("dlg-sop-close-x").addEventListener("click", () => dlgSop.close("cancel"));
  document.getElementById("dlg-sop-cancel").addEventListener("click", () => dlgSop.close("cancel"));

  formSop.addEventListener("submit", (e) => {
    e.preventDefault();
    const selected = formSop.querySelector("input[name='replacement_form']:checked")?.value;
    if (!selected) return;
    document.getElementById("sop-ref-status").textContent = `${selected} · Active & Verified`;
    document.getElementById("sop-ref-status").style.color = "var(--ink-teal)";
    document.getElementById("sop-blocker-banner").className = "banner banner-success";
    document.getElementById("sop-banner-tag").textContent = "All References Valid";
    document.getElementById("sop-banner-copy").textContent = `Section 4.3 updated to ${selected}. Ready to route for Regulatory Affairs & Qualified Person review.`;
    document.getElementById("btn-send-sop-review").disabled = false;
    dlgSop.close("bound");
    announcePolite(`Replaced retired SOP reference with ${selected}.`);
  });

  document.getElementById("btn-send-sop-review").addEventListener("click", () => {
    showControlledDialog("SOP-QA-014 Draft v3.2 routed to Regulatory Affairs and Qualified Person for controlled effective date approval.");
  });

  /* --------------------------------------------------------------------------
   * 11. APQR Data Completeness Gate Simulation
   * -------------------------------------------------------------------------- */
  let apqrComplete = false;
  const toggleApqrGate = () => {
    apqrComplete = !apqrComplete;
    const banner = document.getElementById("apqr-gate-banner");
    const genBtn = document.getElementById("btn-generate-apqr");
    const toggleBtn = document.getElementById("btn-toggle-apqr-demo");

    if (apqrComplete) {
      banner.className = "banner banner-success";
      document.getElementById("apqr-gate-tag").textContent = "Completeness Passed · 8 / 8";
      document.getElementById("apqr-gate-copy").textContent = "Revalidated by Dr. Leïla Benali. Final approval pending; low sample-size limitation (n = 8) retained.";
      document.getElementById("apqr-kpi-batches").textContent = "8 / 8";
      document.getElementById("apqr-kpi-batches-sub").textContent = "All MES dossiers verified";
      document.getElementById("apqr-stat-114").textContent = "Verified · 04 Dec 2026";
      document.getElementById("apqr-stat-118").textContent = "Verified · 04 Dec 2026";
      document.getElementById("apqr-row-114").classList.remove("row-highlight-amber");
      document.getElementById("apqr-row-118").classList.remove("row-highlight-amber");
      document.getElementById("queue-apqr-state").textContent = "Ready · 8 / 8 verified";
      genBtn.disabled = false;
      toggleBtn.textContent = "Reset gate to Blocked (6/8)";
      announcePolite("APQR data completeness gate passed: 8 of 8 batch dossiers verified.");
    } else {
      banner.className = "banner banner-amber";
      document.getElementById("apqr-gate-tag").textContent = "Completeness Gate / Blocked";
      document.getElementById("apqr-gate-copy").textContent = "2 required source records are missing (PCT-26-114, PCT-26-118). Final APQR generation cannot be bypassed when records are incomplete.";
      document.getElementById("apqr-kpi-batches").textContent = "6 / 8";
      document.getElementById("apqr-kpi-batches-sub").textContent = "2 missing from MES";
      document.getElementById("apqr-stat-114").innerHTML = "<strong>Missing</strong>";
      document.getElementById("apqr-stat-118").innerHTML = "<strong>Missing</strong>";
      document.getElementById("apqr-row-114").classList.add("row-highlight-amber");
      document.getElementById("apqr-row-118").classList.add("row-highlight-amber");
      document.getElementById("queue-apqr-state").textContent = "Data incomplete";
      genBtn.disabled = true;
      toggleBtn.textContent = "Simulate missing evidence resolved (8/8)";
      announcePolite("APQR data completeness gate reset to blocked: 2 records missing.");
    }
  };

  document.getElementById("btn-toggle-apqr-demo").addEventListener("click", toggleApqrGate);
  document.getElementById("btn-request-apqr-evidence").addEventListener("click", () => {
    if (!apqrComplete) toggleApqrGate();
    showControlledDialog("Attached MES batch dossiers PCT-26-114 and PCT-26-118. APQR completeness gate now passes (8 / 8).");
  });
  document.getElementById("btn-generate-apqr").addEventListener("click", () => {
    showControlledDialog("APQR-26-PCT final review package compiled with Shewhart SPC limits and exploratory Cpk/Ppk caveat (n = 8). Pending Pharmacien Responsable signature.");
  });
})();
