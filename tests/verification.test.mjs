import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "vite";
import { JSDOM } from "jsdom";
import axe from "axe-core";
import { issuer } from "../src/fhir.ts";

// Compile the UI in memory with an isolated synthetic SMART adapter.
// No mock client or fixture is imported by either production entry.
const output = await build({
  configFile: false,
  logLevel: "silent",
  plugins: [
    {
      name: "synthetic-smart",
      enforce: "pre",
      resolveId(id) {
        if (id === "fhirclient/browser") return "\0synthetic-smart";
      },
      load(id) {
        if (id === "\0synthetic-smart")
          return "export default window.fixtureSDK";
      },
    },
  ],
  build: {
    write: false,
    minify: false,
    lib: { entry: "src/check.ts", formats: ["iife"], name: "FixtureApp" },
  },
});
const js = output[0].output[0].code;
const patient = {
  resourceType: "Patient",
  id: "demo",
  name: [{ text: "Demo Patient" }],
};
const subject = { reference: "Patient/demo" };
const mobility = {
  resourceType: "Observation",
  id: "walk",
  status: "final",
  subject,
  code: { text: "Walking distance" },
  valueQuantity: { value: 12, unit: "m" },
};
const plan = {
  resourceType: "CarePlan",
  subject,
  id: "plan",
  status: "active",
  title: "Stroke rehabilitation",
  activity: [
    { detail: { description: "Physiotherapy review", status: "scheduled" } },
  ],
};
const bundle = (...records) => ({
  resourceType: "Bundle",
  type: "searchset",
  entry: records.map((resource) => ({ resource })),
});
const settle = () => new Promise((resolve) => setImmediate(resolve));
async function open(
  t,
  {
    url = "index.html?code=test&state=test",
    readPatient = () => patient,
    obs = () => bundle(mobility),
    plans = () => bundle(plan),
    expiresAt,
  } = {},
) {
  const { window: w } = new JSDOM(readFileSync("index.html", "utf8"), {
    runScripts: "outside-only",
    url: "https://example.org/" + url,
    pretendToBeVisual: true,
  });
  t.after(() => w.close());
  const calls = [];
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.fixtureSDK = {
    oauth2: {
      ready: async () => ({
        patient: { id: patient.id },
        state: {
          serverUrl: issuer,
          tokenResponse: { access_token: "synthetic" },
          expiresAt,
        },
        request: async ({ url }) => {
          calls.push(url);
          if (url === "Patient/demo") return readPatient();
          if (url.includes("Observation?")) return obs(url);
          if (url.includes("CarePlan?")) return plans(url);
          throw Error("unexpected request");
        },
      }),
    },
  };
  w.eval(js);
  await settle();
  return {
    w,
    calls,
    get: (s) => w.document.querySelector(s),
    text: (s) => w.document.querySelector(s)?.textContent,
  };
}
test("undated mobility, missing plan date, source focus and clean callback", async (t) => {
  const { get, text, w, calls } = await open(t);
  assert.equal(calls.length, 3);
  assert.match(text("#mobility"), /Walking distance · 12 m/);
  assert.match(text("#mobility"), /Date unavailable/);
  assert.match(text("#plans"), /No follow-up date recorded/);
  assert.equal(w.location.search, "");
  get("#review").click();
  assert.equal(w.document.activeElement, get("summary"));
  assert.ok(get("details").open);
  assert.match(text("#status"), /complete/);
});
test("forbidden plan leaves observations visible and retry restores only that section", async (t) => {
  let attempts = 0;
  const { get, text, w, calls } = await open(t, {
    plans: () => {
      if (!attempts++) throw { status: 403 };
      return bundle(plan);
    },
  });
  assert.match(text("#plans"), /Access denied/);
  assert.match(text("#mobility"), /12 m/);
  get("#plans button").focus();
  get("#plans button").click();
  await settle();
  assert.match(text("#plans"), /Physiotherapy review/);
  assert.equal(w.document.activeElement, get("#plans"));
  assert.equal(calls.filter((s) => s.includes("Observation")).length, 1);
});
test("network interruption preserves plan, retry can report a genuine empty result", async (t) => {
  let attempts = 0;
  const { get, text } = await open(t, {
    obs: () => {
      if (!attempts++) throw new TypeError("network");
      return bundle();
    },
  });
  assert.match(text("#clinical"), /could not be completed/);
  assert.match(text("#mobility"), /unavailable/);
  assert.match(text("#plans"), /Physiotherapy review/);
  get("#clinical button").click();
  await settle();
  assert.match(text("#mobility"), /No matching mobility/);
  assert.match(text("#clinical"), /No matching result/);
});
test("401 clears all clinical sections and ignores delayed results", async (t) => {
  let finish;
  const { get, text } = await open(t, {
    plans: () => {
      throw { status: 401 };
    },
    obs: () => new Promise((resolve) => (finish = resolve)),
  });
  finish(bundle(mobility));
  await settle();
  assert.match(text("#app"), /session has expired/);
  assert.doesNotMatch(text("#app"), /Demo Patient|12 m/);
  assert.equal(get("#switch").hidden, true);
  assert.match(get(".primary").href, /launch.smarthealthit.org/);
});
test("expired session prevents requests even when no 401 is issued", async (t) => {
  const { calls, text } = await open(t, { expiresAt: 1 });
  assert.equal(calls.length, 0);
  assert.match(text("#app"), /session has expired/);
});
test("a tab returning after expiry removes the previous patient's information", async (t) => {
  const { w, text } = await open(t, { expiresAt: Date.now() / 1000 + 60 });
  assert.match(text("#app"), /Demo Patient/);
  w.Date.now = () => Date.now() + 120000;
  w.document.dispatchEvent(new w.Event("visibilitychange"));
  assert.doesNotMatch(text("#app"), /Demo Patient/);
  assert.match(text("#app"), /session has expired/);
});
test("identity mismatch blocks all clinical searches", async (t) => {
  const { calls, text } = await open(t, {
    readPatient: () => ({ ...patient, id: "other" }),
  });
  assert.deepEqual(calls, ["Patient/demo"]);
  assert.match(text("#app"), /Unable to verify/);
});
test("rendered source strings are text, schedules are not invented", async (t) => {
  const { get, text } = await open(t, {
    plans: () =>
      bundle({
        ...plan,
        description: "<b>example</b>",
        activity: [
          { detail: { scheduledTiming: { repeat: { frequency: 2 } } } },
        ],
      }),
  });
  assert.equal(get("#plans b"), null);
  assert.match(text("#plans"), /Schedule recorded/);
});
test("direct, rejected and incomplete launch states have no patient data", async (t) => {
  for (const url of [
    "index.html",
    "index.html?error=denied",
    "index.html?state=test",
    "launch.html?iss=https://example.org&launch=test",
  ]) {
    const { w, calls, get } = await open(t, { url });
    assert.equal(calls.length, 0);
    assert.equal(w.location.search, "");
    assert.ok(get(".primary"));
    assert.equal(get(".patient"), null);
  }
});
test("axe structural accessibility checks on start, results and partial failure", async (t) => {
  for (const options of [
    { url: "index.html" },
    {},
    {
      plans: () => {
        throw { status: 403 };
      },
    },
  ]) {
    const { w, get } = await open(t, options);
    if (get("details")) get("details").open = true;
    w.eval(axe.source);
    const result = await w.axe.run(w.document, {
      rules: { "color-contrast": { enabled: false } },
    });
    assert.deepEqual(
      Array.from(result.violations, (v) => v.id),
      [],
    );
  }
});

test("incomplete bundle count cannot look like a complete assessment", async (t) => {
  const { text } = await open(t, {
    obs: () => ({ ...bundle(mobility), total: 3 }),
  });
  assert.match(text("#clinical"), /could not be completed/);
  assert.match(text("#mobility"), /unavailable/);
  assert.match(text("#plans"), /Physiotherapy review/);
});
test("a failed retry keeps keyboard focus and labels for both actions", async (t) => {
  const deny = () => {
    throw { status: 403 };
  };
  const { get, w } = await open(t, { obs: deny, plans: deny });
  get("#clinical button").click();
  await settle();
  assert.equal(w.document.activeElement, get("#clinical button"));
  assert.notEqual(
    get("#clinical button").getAttribute("aria-label"),
    get("#plans button").getAttribute("aria-label"),
  );
});
test("comparison uses the preceding clinical time and keeps sources visible", async (t) => {
  const hr = (id, time, value) => ({
    ...mobility,
    id,
    code: { coding: [{ system: "http://loinc.org", code: "8867-4" }] },
    effectiveDateTime: time,
    valueQuantity: { value, unit: "beats/minute" },
  });
  const { get, text } = await open(t, {
    obs: () =>
      bundle(
        hr("one", "2026-11-14T09:20:00-05:00", 88),
        hr("two", "2026-11-14T10:00:00-05:00", 84),
      ),
  });
  assert.match(text(".pulse .number"), /84/);
  assert.equal(get(".pulse .previous").hidden, true);
  get("#compare").click();
  assert.equal(get(".pulse .previous").hidden, false);
  assert.match(text(".pulse .previous"), /88/);
  assert.match(text("#obsSources"), /Observation\/two/);
  assert.match(text("#obsSources"), /Observation\/one/);
});
