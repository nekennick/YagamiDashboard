function normalizeUnit(unit: string | null | undefined): string {
  const normalized = (unit ?? "").normalize("NFD").replace(/\p{M}/gu, "")
    .trim().toLowerCase().replace(/\s+/gu, " ");
  if (normalized === "th") return "thung";
  if (normalized === "c") return "cai";
  return normalized;
}

export function canApplyZaloQuantity(reportedUnit: string | null | undefined, productUnit: string | null | undefined) {
  const reported = normalizeUnit(reportedUnit);
  return Boolean(reported) && reported !== "chua ro" && reported === normalizeUnit(productUnit);
}

