type Obs = fhir4.Observation;
const codes = {
  score: ["72089-6"],
  bp: ["85354-9", "55284-4"],
  pulse: ["8867-4"],
  oxygen: ["59408-5", "2708-6"],
  respiration: ["9279-1"],
};
export type Metric = keyof typeof codes;
export const metrics = Object.keys(codes) as Metric[];
export const titles = {
  score: "NIH Stroke Scale",
  bp: "Blood pressure",
  pulse: "Heart rate",
  oxygen: "Oxygen saturation",
  respiration: "Respiratory rate",
};

function loinc(code: fhir4.CodeableConcept, ids: string[]) {
  return code.coding?.some(
    (c) => c.system === "http://loinc.org" && ids.includes(c.code ?? ""),
  );
}

export function dateOf(o: Obs) {
  return o.effectiveDateTime || o.effectiveInstant || o.effectivePeriod?.start;
}

function time(o: Obs) {
  const ms = Date.parse(dateOf(o) ?? "");
  return Number.isFinite(ms) ? ms : -Infinity;
}

function quantity(q?: fhir4.Quantity) {
  return q && Number.isFinite(q.value)
    ? { value: (q.comparator ?? "") + q.value, unit: q.unit || q.code || "" }
    : undefined;
}

export function reading(o: Obs, key: Metric) {
  if (key === "bp") {
    const part = (id: string) =>
      quantity(o.component?.find((c) => loinc(c.code, [id]))?.valueQuantity);
    const sys = part("8480-6"),
      dia = part("8462-4");
    if (!sys || !dia || sys.unit !== dia.unit) return;
    return { value: sys.value + "/" + dia.value, unit: sys.unit };
  }
  if (key === "score" && typeof o.valueInteger === "number")
    return { value: String(o.valueInteger), unit: "" };
  return quantity(o.valueQuantity);
}

function label(code?: fhir4.CodeableConcept) {
  return code?.text || code?.coding?.find((c) => c.display)?.display;
}

export function observations(records: Obs[]) {
  const sorted = records
    .filter((o) => ["final", "amended", "corrected"].includes(o.status))
    .sort(
      (a, b) => time(b) - time(a) || (a.id ?? "").localeCompare(b.id ?? ""),
    );
  const byMetric = (key: Metric) =>
    sorted.filter((o) => loinc(o.code, codes[key]));
  // Restrict the mobility section to explicitly labelled assessments.
  const mobility = sorted.find((o) =>
    /^(observed walking after stroke|walking distance|gait speed|timed up and go|barthel index|mobility assessment)$/i.test(
      label(o.code)?.trim() ?? "",
    ),
  );
  const q = quantity(mobility?.valueQuantity);
  const value =
    mobility?.valueString ||
    label(mobility?.valueCodeableConcept) ||
    (q
      ? [q.value, q.unit].filter(Boolean).join(" ")
      : mobility?.valueInteger?.toString());
  return { byMetric, mobility, value };
}

export function rehabPlans(records: fhir4.CarePlan[]) {
  return records
    .filter(
      (p) =>
        !["entered-in-error", "revoked", "draft", "unknown"].includes(
          p.status,
        ) &&
        [p.title, p.description, ...(p.category ?? []).map(label)].some(
          (s) =>
            s &&
            /\b(?:post[- ]?)?stroke\s+rehabilitation\b|\brehabilitation (?:following|after) (?:a )?stroke\b/i.test(
              s,
            ) &&
            !/\b(no|not|without|declined|cancelled)\b/i.test(s),
        ),
    )
    .sort((a, b) =>
      (b.period?.start ?? b.created ?? "").localeCompare(
        a.period?.start ?? a.created ?? "",
      ),
    );
}

export function formatDate(raw?: string, withTime = true) {
  if (!raw || !Number.isFinite(Date.parse(raw))) return "Date unavailable";
  if (raw.length < 10) return raw;
  // Preserve the recorded local clock and offset, including for users in other zones.
  const day = new Date(raw.slice(0, 10) + "T00:00:00Z").toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
  if (!withTime || !raw.includes("T")) return day;
  const offset = raw.match(/(Z|[+-]\d\d:\d\d)$/)?.[0];
  return (
    day +
    " · " +
    raw.slice(11, 16) +
    (offset === "Z" ? " UTC" : offset ? " " + offset : "")
  );
}

// Only shorten numeric blood pressure pairs. Preserve comparator expressions verbatim.
export function displayValue(key: Metric, raw: string) {
  if (key !== "bp" || !/^\d+(?:\.\d+)?\/\d+(?:\.\d+)?$/.test(raw)) return raw;
  const short = raw.split("/").map(n => String(Number(Number(n).toFixed(1)))).join("/");
  return short === raw ? raw : "≈ " + short;
}
