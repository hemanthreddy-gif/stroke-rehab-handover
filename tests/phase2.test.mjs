import test from "node:test";
import assert from "node:assert/strict";
import { search, issuer, verifyPatient } from "../src/fhir.ts";
import {
  observations,
  reading,
  rehabPlans,
  formatDate,
} from "../src/handover.ts";

const concept = (code) => ({ coding: [{ system: "http://loinc.org", code }] });
const obs = (id, day, extra = {}) => ({
  resourceType: "Observation",
  id,
  subject: { reference: "Patient/demo" },
  status: "final",
  effectiveDateTime: day,
  code: concept("72089-6"),
  valueInteger: 8,
  ...extra,
});
const page = (entries, next) => ({
  resourceType: "Bundle",
  type: "searchset",
  entry: entries.map((resource) => ({ resource })),
  link: next ? [{ relation: "next", url: next }] : [],
});
test("patient verification rejects other IDs and resource types", () => {
  assert.throws(() =>
    verifyPatient({ resourceType: "Patient", id: "x" }, "demo"),
  );
  assert.throws(() =>
    verifyPatient({ resourceType: "Person", id: "demo" }, "demo"),
  );
});
test("patient scoped search accepts exact absolute and relative references, excludes other subjects and types", async () => {
  const pages = [
    page(
      [obs("a"), obs("wrong", null, { subject: { reference: "Patient/x" } })],
      issuer + "?_getpages=2",
    ),
    page([
      obs("b", null, { subject: { reference: issuer + "/Patient/demo" } }),
      obs("a"),
      obs("c", null, { resourceType: "CarePlan" }),
    ]),
  ];
  const urls = [];
  const result = await search("Observation", "demo", async (url) => {
    urls.push(url);
    return pages.shift();
  });
  assert.equal(urls[0], issuer + "/Observation?patient=demo&_count=250");
  assert.deepEqual(
    result.records.map((x) => x.id),
    ["a", "b"],
  );
  assert.equal(result.excluded, 2);
});
test("rejects untrusted pagination and loops", async () => {
  for (const url of [
    "https://other.example/fhir",
    issuer + "2/Observation",
    issuer + "/Observation?patient=demo&_count=250",
  ]) {
    let calls = 0;
    await assert.rejects(
      search("Observation", "demo", async () => {
        calls++;
        return page([], url);
      }),
    );
    assert.equal(calls, 1);
  }
});
test("empty, forbidden, partial, outcome and invalid responses stay distinct", async () => {
  assert.equal(
    (await search("CarePlan", "demo", async () => page([]))).records.length,
    0,
  );
  for (const status of [401, 403])
    await assert.rejects(
      search("CarePlan", "demo", async () => {
        throw Object.assign(Error(), { status });
      }),
      { status },
    );
  let count = 0;
  await assert.rejects(
    search("Observation", "demo", async () => {
      if (count++) throw Error("interrupted");
      return page([obs("1")], issuer + "?page=2");
    }),
    /interrupted/,
  );
  for (const result of [
    {},
    page([{ resourceType: "OperationOutcome" }]),
    page([obs("1", null, { subject: { reference: "Patient/another" } })]),
  ])
    await assert.rejects(search("Observation", "demo", async () => result));
});
test("ranks dated eligible scores, preserves zero, ignores wrong code system and resolves ties", () => {
  const sorted = observations([
    obs("b", "2026-01-02"),
    obs("a", "2026-01-02", { valueInteger: 0 }),
    obs("x", "2026-01-03", { status: "cancelled" }),
    obs("z"),
    obs("bad", "2026-02-01", { code: { coding: [{ code: "72089-6" }] } }),
  ]).byMetric("score");
  assert.deepEqual(
    sorted.map((o) => o.id),
    ["a", "b", "z"],
  );
  assert.equal(reading(sorted[0], "score").value, "0");
  assert.equal(formatDate(undefined), "Date unavailable");
  assert.equal(
    formatDate("2026-11-14T10:25:00-05:00"),
    "14 Nov 2026 · 10:25 -05:00",
  );
});
test("keeps missing values absent, pairs systolic and diastolic in one panel", () => {
  const component = (code, value) => ({
    code: concept(code),
    valueQuantity: { value, unit: "mmHg" },
  });
  const bp = { component: [component("8462-4", 98), component("8480-6", 178)] };
  assert.deepEqual(reading(bp, "bp"), { value: "178/98", unit: "mmHg" });
  bp.component.pop();
  assert.equal(reading(bp, "bp"), undefined);
  assert.equal(reading({}, "pulse"), undefined);
});
test("no mobility inference from stroke severity or generic exercise therapy", () => {
  assert.equal(observations([obs("score")]).mobility, undefined);
  const plan = { title: "Stroke rehabilitation follow-up", status: "active" };
  assert.deepEqual(
    rehabPlans([
      plan,
      { title: "Pulmonary rehabilitation", status: "active" },
      { title: "Diabetes management", status: "active" },
      { ...plan, status: "revoked" },
    ]),
    [plan],
  );
  assert.equal(plan.period, undefined);
});

import { displayValue } from "../src/handover.ts";
test("marks rounded blood pressure and keeps exact and comparator values", () => {
  assert.equal(displayValue("bp", "171.046/105.741"), "≈ 171/105.7");
  assert.equal(displayValue("bp", "178/98"), "178/98");
  assert.equal(displayValue("bp", ">150/90"), ">150/90");
});
