from __future__ import annotations

import math
import uuid
from typing import Any


def _run_id() -> str:
    return f"tool_{uuid.uuid4().hex[:10]}"


def alcoa_check(fields: dict[str, Any]) -> dict[str, Any]:
    """Check for blank fields and basic ALCOA+ completeness."""
    missing = [k for k, v in fields.items() if v is None or str(v).strip() == ""]
    return {
        "tool_run_id": _run_id(),
        "tool": "alcoa_check",
        "passed": len(missing) == 0,
        "missing_fields": missing,
    }


def mass_balance_yield(input_qty: float, output_qty: float, waste_qty: float = 0.0) -> dict[str, Any]:
    """Deterministic mass-balance and yield percentage."""
    if input_qty <= 0:
        return {"tool_run_id": _run_id(), "tool": "mass_balance_yield", "error": "input_qty must be > 0"}
    yield_pct = round((output_qty / input_qty) * 100.0, 2)
    unaccounted = round(input_qty - (output_qty + waste_qty), 4)
    return {
        "tool_run_id": _run_id(),
        "tool": "mass_balance_yield",
        "input_qty": input_qty,
        "output_qty": output_qty,
        "waste_qty": waste_qty,
        "yield_pct": yield_pct,
        "unaccounted_qty": unaccounted,
    }


def assay_potency_oos(
    measured: float | None,
    spec_min: float | None,
    spec_max: float | None,
) -> dict[str, Any]:
    """Deterministic OOS specification comparator (P1: no hardcoded default limits)."""
    if spec_min is None or spec_max is None:
        return {
            "tool_run_id": _run_id(),
            "tool": "assay_potency_oos",
            "measured": measured,
            "spec_min": spec_min,
            "spec_max": spec_max,
            "status": "NOT_EVALUATED",
            "reason": "NO_LIMIT_DEFINED",
        }
    if measured is None:
        return {
            "tool_run_id": _run_id(),
            "tool": "assay_potency_oos",
            "measured": None,
            "spec_min": spec_min,
            "spec_max": spec_max,
            "status": "NOT_EVALUATED",
            "reason": "MEASURED_VALUE_MISSING",
        }
    is_oos = measured < spec_min or measured > spec_max
    return {
        "tool_run_id": _run_id(),
        "tool": "assay_potency_oos",
        "measured": measured,
        "spec_min": spec_min,
        "spec_max": spec_max,
        "status": "OOS" if is_oos else "PASS",
    }


def calibration_check(equipment: list[dict[str, Any]], batch_date: str | None = None) -> dict[str, Any]:
    """Deterministic equipment calibration check (VALID / EXPIRED / MISSING)."""
    results = []
    for eq in equipment:
        eq_id = eq.get("id_no") or eq.get("equipment_id") or "UNKNOWN"
        due = eq.get("calibration_due_date") or eq.get("due_date")
        if not due:
            status = "MISSING"
        elif batch_date and due < batch_date:
            status = "EXPIRED"
        else:
            status = "VALID"
        results.append({"equipment_id": eq_id, "due_date": due, "batch_date": batch_date, "status": status})
    return {
        "tool_run_id": _run_id(),
        "tool": "calibration_check",
        "results": results,
    }


def method_transfer_stats(
    originating_vals: list[float],
    receiving_vals: list[float],
    max_diff_pct: float = 2.0,
) -> dict[str, Any]:
    """Deterministic mean, SD, %RSD, and mean difference check."""
    if not originating_vals or not receiving_vals:
        return {"tool_run_id": _run_id(), "tool": "method_transfer_stats", "error": "Empty dataset"}

    def _stats(vals: list[float]) -> tuple[float, float, float]:
        n = len(vals)
        mean = sum(vals) / n
        var = sum((x - mean) ** 2 for x in vals) / max(n - 1, 1)
        sd = math.sqrt(var)
        rsd = (sd / mean * 100.0) if mean != 0 else 0.0
        return round(mean, 4), round(sd, 4), round(rsd, 4)

    m1, sd1, rsd1 = _stats(originating_vals)
    m2, sd2, rsd2 = _stats(receiving_vals)
    diff_pct = round(abs(m1 - m2) / m1 * 100.0, 4) if m1 != 0 else 0.0
    return {
        "tool_run_id": _run_id(),
        "tool": "method_transfer_stats",
        "originating": {"mean": m1, "sd": sd1, "rsd_pct": rsd1},
        "receiving": {"mean": m2, "sd": sd2, "rsd_pct": rsd2},
        "mean_diff_pct": diff_pct,
        "max_diff_pct": max_diff_pct,
        "passed": diff_pct <= max_diff_pct,
    }


def spc_capability(values: list[float], lsl: float, usl: float) -> dict[str, Any]:
    """Deterministic SPC Cpk calculation."""
    if len(values) < 2:
        return {"tool_run_id": _run_id(), "tool": "spc_capability", "error": "Need >= 2 values"}
    n = len(values)
    mean = sum(values) / n
    sd = math.sqrt(sum((x - mean) ** 2 for x in values) / (n - 1))
    if sd == 0:
        return {"tool_run_id": _run_id(), "tool": "spc_capability", "mean": round(mean, 4), "sd": 0.0, "cpk": None}
    cpu = (usl - mean) / (3.0 * sd)
    cpl = (mean - lsl) / (3.0 * sd)
    cpk = round(min(cpu, cpl), 4)
    return {
        "tool_run_id": _run_id(),
        "tool": "spc_capability",
        "mean": round(mean, 4),
        "sd": round(sd, 4),
        "cpk": cpk,
    }


def recall_reconciliation(
    produced: float,
    in_house: float,
    returned: float,
    quarantined: float,
    destroyed: float,
) -> dict[str, Any]:
    """Deterministic recall stock reconciliation."""
    distributed = max(produced - in_house, 0.0)
    accounted = returned + quarantined + destroyed
    unrecovered = round(distributed - accounted, 4)
    recovery_pct = round((accounted / distributed) * 100.0, 2) if distributed > 0 else 100.0
    return {
        "tool_run_id": _run_id(),
        "tool": "recall_reconciliation",
        "produced": produced,
        "distributed": distributed,
        "accounted": accounted,
        "unrecovered": unrecovered,
        "recovery_pct": recovery_pct,
    }
