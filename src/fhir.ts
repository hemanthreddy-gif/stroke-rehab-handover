export const issuer = "https://launch.smarthealthit.org/v/r4/fhir";
export const clientId = "rehab-launch-check";
export const scope =
  "launch patient/Patient.r patient/Observation.rs patient/CarePlan.rs";

type Kind = "Observation" | "CarePlan";
type SearchRecord = fhir4.Observation | fhir4.CarePlan;
type ReadPage = (url: string) => Promise<fhir4.Bundle>;

export function verifyPatient(patient: fhir4.Patient, id: string) {
  if (patient.resourceType !== "Patient" || patient.id !== id)
    throw Error("Patient mismatch");
  return patient;
}

export async function search<K extends Kind>(
  kind: K,
  id: string,
  read: ReadPage,
) {
  const base = issuer + "/";
  const records = new Map<string, SearchRecord>();
  const seen = new Set<string>();
  let url = base + kind + "?patient=" + encodeURIComponent(id) + "&_count=250";
  let excluded = 0;
  let expected: number | undefined;
  while (url) {
    if (seen.has(url) || seen.size >= 50) throw Error("Incomplete search");
    seen.add(url);
    const page = await read(url);
    if (page.resourceType !== "Bundle" || page.type !== "searchset")
      throw Error("Invalid search");
    expected ??= page.total;
    for (const entry of page.entry ?? []) {
      const r = entry.resource;
      if (
        r?.resourceType === "OperationOutcome" ||
        entry.search?.mode === "outcome"
      ) {
        throw Error("Server reported a search issue");
      }
      if (
        !r ||
        (r.resourceType !== "Observation" && r.resourceType !== "CarePlan") ||
        r.resourceType !== kind ||
        !r.id ||
        entry.search?.mode === "include" ||
        !["Patient/" + id, base + "Patient/" + id].includes(
          r.subject?.reference ?? "",
        )
      ) {
        excluded++;
        continue;
      }
      records.set(r.id, r);
    }
    const next = page.link?.find((l) => l.relation === "next");
    if (!next) {
      if (expected !== undefined && records.size + excluded < expected)
        throw Error("Incomplete result");
      break;
    }
    if (!next.url) throw Error("Missing next link");
    const link = new URL(next.url, url);
    // The SMART simulator pages at /fhir?_getpages=... as well as /fhir/...
    if (
      link.username ||
      link.password ||
      link.hash ||
      (link.origin + link.pathname !== issuer && !link.href.startsWith(base))
    ) {
      throw Error("Unexpected pagination service");
    }
    url = link.href;
  }
  if (!records.size && excluded) throw Error("No verifiable matches");
  return {
    records: [...records.values()] as Extract<
      SearchRecord,
      { resourceType: K }
    >[],
    excluded,
  };
}
