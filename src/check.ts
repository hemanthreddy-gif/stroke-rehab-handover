import FHIR from "fhirclient/browser";
import { issuer, clientId, scope, search, verifyPatient } from "./fhir";
import {
  observations,
  metrics,
  reading,
  formatDate,
  dateOf,
  rehabPlans,
  titles,
  type Metric,
  displayValue,
} from "./handover";
import { brain, icon } from "./icons";

const app = document.querySelector<HTMLElement>("#app")!;
function announce(message: string) {
  document.getElementById("status")!.textContent = message;
}
const change = document.querySelector<HTMLAnchorElement>("#switch")!;
const launch = location.origin + "/launch.html";
const launcher =
  "https://launch.smarthealthit.org/?launch_url=" + encodeURIComponent(launch);
const params = new URLSearchParams(location.search);
const clean = () => history.replaceState(null, "", location.pathname);
const esc = (s: unknown) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const date = (s?: string) => esc(formatDate(s));
const button =
  '<a class="primary" href="' +
  launcher +
  '">Open SMART launcher ' +
  icon("arrow") +
  "</a>";
change.href = launcher;

function start(message = "") {
  clean();
  announce("");
  change.hidden = true;
  app.innerHTML = `
    <section class="intro">
      <div class="hero">
        <div class="eyebrow">Physiotherapy · Clinician view</div>
        <h1>Stroke Rehabilitation<br>Readiness &amp; Handover</h1>
        <p>Review the latest stroke score, vital signs and rehabilitation records before a patient’s first visit.</p>
        ${brain}
      </div>
      <div class="guide">
        <h2>Open a synthetic patient</h2>
        ${message ? `<p role="alert" class="notice">${esc(message)}</p>` : ""}
        <ol>
          <li>Open the SMART launcher with <b>Provider EHR Launch</b> and <b>R4</b> selected.</li>
          <li>Enter Casey Rivera’s demo ID in <b>Patient(s)</b> or select another synthetic patient.
          <div class="copy"><code>5141700</code><button data-copy="5141700">Copy ID</button></div></li>
          <li>Check the app launch URL, then select <b>Launch</b>.
          <div class="copy"><code>${esc(launch)}</code><button data-copy="${esc(launch)}">Copy URL</button></div></li>
        </ol>
        ${button}
      </div>
    </section>`;
  app.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await navigator.clipboard.writeText(b.dataset.copy!);
          b.textContent = "Copied";
          announce("Copied to clipboard.");
        } catch {
          b.textContent = "Copy manually";
          announce("Copy unavailable. Select the text and copy manually.");
        }
      }),
  );
}

function patientHeader(p: fhir4.Patient) {
  const n = p.name?.find((n) => n.use === "official") || p.name?.[0];
  const full =
    n?.text ||
    [...(n?.given ?? []), n?.family].filter(Boolean).join(" ") ||
    "Name unavailable";
  change.hidden = false;
  app.innerHTML = `
    <div class="pageTitle"><div class="eyebrow">Physiotherapy · Clinician view</div>
    <h1>Stroke Rehabilitation Readiness &amp; Handover</h1></div>
    <section class="patient card">
      <span class="avatar">${icon("person")}</span>
      <h2>${esc(full)}</h2>
      <div><small>Date of birth</small>${p.birthDate ? esc(formatDate(p.birthDate, false)) : "Unavailable"}</div>
      <div><small>Patient ID</small>${esc(p.id)}</div>
      <a href="#sources" id="review">Record details ${icon("down")}</a>
    </section>
    <div id="clinical" tabindex="-1" role="region" aria-label="Clinical observations"><p>Loading observations…</p></div>
    <h2 class="sectionTitle">Rehabilitation records</h2>
    <div class="pair"><section class="card rehab" id="mobility">Checking mobility…</section>
    <section class="card rehab" id="plans" tabindex="-1" aria-label="Rehabilitation follow-up">Checking care plans…</section></div>
    <details class="card" id="sources"><summary>Record details</summary>
      <div class="body"><p>Source · SMART Health IT R4 · Patient/${esc(p.id)}</p>
      <p>Times use the recorded offset. ≈ marks rounded blood pressure values. The original readings appear below. Each measure shows the most recent dated final, amended or corrected result. Undated results are used only when no dated result is available.</p>
      <div id="obsSources"></div><div id="planSources"></div>
      <p>Requested scopes · ${esc(scope)}</p><p id="granted"></p></div>
    </details>`;
  document.getElementById("review")!.onclick = (event) => {
    event.preventDefault();
    const details = document.querySelector("details")!;
    details.open = true;
    details.querySelector("summary")!.focus();
    details.scrollIntoView({ block: "start" });
  };
}
const section = (id: string, html: string) => {
  document.getElementById(id)!.innerHTML = html;
};
const source = (
  r: fhir4.Observation | fhir4.CarePlan,
  label: string,
  value: string,
  when?: string,
) =>
  `<div class="row"><strong>${esc(label)}</strong><span>${esc(value)}</span><span>${date(when)}</span><span>${esc(r.status)}</span><code>${r.resourceType}/${esc(r.id)}</code></div>`;
function showObservations(records: fhir4.Observation[], excluded: number) {
  const { byMetric, mobility, value } = observations(records);
  const earlier = (key: Metric) => {
    const [latest, ...older] = byMetric(key);
    if (!latest) return;
    const latestTime = Date.parse(dateOf(latest) ?? "");
    return older.find((o) => Date.parse(dateOf(o) ?? "") < latestTime);
  };
  function measure(key: Metric) {
    const o = byMetric(key)[0],
      q = o && reading(o, key);
    const unit = q?.unit || (key === "score" ? "" : "Unit unavailable");
    const prior = key !== "score" && earlier(key);
    const previous = prior && reading(prior, key);
    return `<div class="metric ${key}">
      <div class="label">${icon(key)}${titles[key]}</div>
      ${
        q
          ? `<div class="number">${esc(displayValue(key, q.value))} <span>${key === "score" && unit === "score" ? "" : esc(unit)}</span></div>`
          : `<div class="missing">${o ? "Value unavailable" : "No matching result"}</div>`
      }
      ${o ? `<small>${date(dateOf(o))}</small>` : ""}
      ${
        key !== "score"
          ? `<div class="previous" hidden>${
              prior
                ? `Previous · <b>${previous ? esc(displayValue(key, previous.value) + " " + (previous.unit || "Unit unavailable")) : "Value unavailable"}</b><br>${date(dateOf(prior))}`
                : "No earlier dated result found"
            }</div>`
          : ""
      }
      ${key === "score" ? `${brain}<p>This scale measures stroke severity. It cannot establish walking ability.</p>` : ""}
    </div>`;
  }
  section(
    "clinical",
    `<div class="clinical">${measure("score")}
    <section class="card vitals"><div class="vitalHead"><h2>Latest vital signs</h2>
    ${metrics.slice(1).some(earlier) ? '<button id="compare" aria-expanded="false">Compare readings</button>' : ""}</div>
    <div class="grid">${metrics.slice(1).map(measure).join("")}</div></section></div>`,
  );
  const compare = document.getElementById("compare");
  if (compare)
    compare.onclick = () => {
      const open = compare.getAttribute("aria-expanded") !== "true";
      compare.setAttribute("aria-expanded", String(open));
      compare.textContent = open ? "Hide comparison" : "Compare readings";
      app
        .querySelectorAll<HTMLElement>(".previous")
        .forEach((el) => (el.hidden = !open));
    };
  section(
    "mobility",
    `<h3>${icon("walk")}Mobility assessment</h3>` +
      (mobility
        ? `<p>${esc(mobility.code.text || mobility.code.coding?.find((c) => c.display)?.display)} · ${esc(value || "Value unavailable")}</p><small>${date(dateOf(mobility))} · ${esc(mobility.status)}</small>`
        : '<p class="empty">No matching mobility assessment found</p><small>Walking distance, assistance and device use are unconfirmed.</small>'),
  );
  const rows = metrics.flatMap((key) =>
    byMetric(key).map((o) => {
      const q = reading(o, key);
      return source(
        o,
        titles[key],
        q ? [q.value, q.unit].join(" ") : "Value unavailable",
        dateOf(o),
      );
    }),
  );
  if (mobility)
    rows.push(
      source(
        mobility,
        "Mobility",
        value || "Value unavailable",
        dateOf(mobility),
      ),
    );
  section(
    "obsSources",
    `<h3>Observations · ${records.length} retrieved, ${excluded} excluded</h3>${rows.join("") || "No supported assessments or vital signs found."}`,
  );
}
function showPlans(records: fhir4.CarePlan[], excluded: number) {
  const plans = rehabPlans(records);
  const items = plans
    .map(
      (
        p,
      ) => `<p><strong>${esc(p.title || "Stroke rehabilitation plan")}</strong> · ${esc(p.status)}</p>
    ${p.description ? `<p>${esc(p.description)}</p>` : ""}
    ${p.period ? `<small>Plan period · ${date(p.period.start)} – ${date(p.period.end)}</small>` : ""}
    ${
      p.activity?.length
        ? p.activity
            .map((a) => {
              const d = a.detail;
              return `<p>${esc(d?.description || d?.code?.text || a.reference?.display || "Activity details unavailable")} · ${esc(d?.status || "Status unavailable")}</p>
      <small>${d?.scheduledPeriod?.start ? "Scheduled start · " + date(d.scheduledPeriod.start) : d?.scheduledTiming || d?.scheduledPeriod ? "Schedule recorded · start date unavailable" : esc(d?.scheduledString || "No follow-up date recorded")}</small>`;
            })
            .join("")
        : "<small>No follow-up date recorded</small>"
    }`,
    )
    .join("");
  section(
    "plans",
    `<h3>${icon("calendar")}Rehabilitation follow-up</h3>` +
      (items ||
        `<p class="empty">${records.length ? "No matching stroke rehabilitation plan found" : "No CarePlan returned"}</p><small>Follow-up may be documented elsewhere.</small>`),
  );
  section(
    "planSources",
    `<h3>CarePlans · ${records.length} retrieved, ${excluded} excluded</h3>` +
      plans
        .map((p) =>
          source(
            p,
            "Plan start",
            p.title || "Stroke rehabilitation",
            p.period?.start,
          ),
        )
        .join(""),
  );
}

type Client = Awaited<ReturnType<typeof FHIR.oauth2.ready>>;
function request<T extends fhir4.FhirResource>(client: Client, url: string) {
  return client.request<T>({
    url,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
}
const statusOf = (error: unknown) => (error as { status?: number })?.status;
let expired = false;
function expire() {
  if (expired) return;
  expired = true;
  start(
    "Your SMART session has expired. Launch again to refresh patient access.",
  );
  app.querySelector<HTMLAnchorElement>(".primary")?.focus();
}

function watchExpiry(client: Client) {
  const until = Number(client.state.expiresAt) * 1000;
  if (!Number.isFinite(until)) return;
  const check = () => {
    if (!expired && Date.now() >= until) expire();
  };
  check();
  if (expired) return;
  document.addEventListener("visibilitychange", check);
  const timer = () => {
    check();
    if (!expired)
      window.setTimeout(
        timer,
        Math.min(2147483647, Math.max(1, until - Date.now())),
      );
  };
  timer();
}
async function load(
  client: Client,
  id: string,
  kind: "Observation" | "CarePlan",
) {
  const obs = kind === "Observation";
  const target = obs ? "clinical" : "plans";
  const region = document.getElementById(target)!;
  region.setAttribute("aria-busy", "true");
  const read = (url: string) => request<fhir4.Bundle>(client, url);
  try {
    if (obs) {
      const data = await search("Observation", id, read);
      if (!expired) showObservations(data.records, data.excluded);
    } else {
      const data = await search("CarePlan", id, read);
      if (!expired) showPlans(data.records, data.excluded);
    }
    if (!expired)
      announce(
        obs
          ? "Observations and mobility review complete."
          : "Care plan search complete.",
      );
  } catch (error) {
    if (expired) return;
    if (statusOf(error) === 401) return expire();
    const reason =
      statusOf(error) === 403
        ? "Access denied."
        : "The search could not be completed.";
    section(
      target,
      `<div role="alert" class="notice">${obs ? "Observations" : "Care plans"} unavailable. ${reason} <button aria-label="Retry ${obs ? "observations" : "care plans"}">Retry</button></div>`,
    );
    if (obs) section("mobility", "Mobility assessment unavailable");
    section(obs ? "obsSources" : "planSources", kind + " search unavailable");
    document.querySelector<HTMLButtonElement>(
      "#" + target + " button",
    )!.onclick = () => {
      section(target, "Retrying…");
      region.focus();
      announce("Retrying " + kind + " search.");
      void load(client, id, kind).then(() => {
        if (!expired && document.activeElement === region)
          region.querySelector("button")?.focus();
      });
    };
  } finally {
    region.removeAttribute("aria-busy");
  }
}

async function run() {
  if (location.pathname.endsWith("/launch.html")) {
    const iss = params.get("iss"),
      launch = params.get("launch");
    clean();
    if (
      iss !== issuer ||
      !launch ||
      params.getAll("iss").length !== 1 ||
      params.getAll("launch").length !== 1
    )
      return start("Start a fresh launch from the SMART Health IT R4 sandbox.");
    await FHIR.oauth2.authorize({
      iss,
      launch,
      clientId,
      scope,
      pkceMode: "required",
      redirectUri: location.origin + "/index.html",
    });
    return;
  }
  if (params.has("error"))
    return start("Authorization was not completed. Please relaunch.");
  if (!params.get("code") || !params.get("state"))
    return start(
      params.has("code") || params.has("state")
        ? "Incomplete SMART callback. Please relaunch."
        : "",
    );
  const client = await FHIR.oauth2.ready();
  clean();
  const token = client.state.tokenResponse,
    id = client.patient.id;
  if (
    !token?.access_token ||
    client.state.serverUrl !== issuer ||
    !id ||
    !/^[A-Za-z0-9.-]{1,64}$/.test(id) ||
    id === "." ||
    id === ".."
  )
    return start("Patient context unavailable. Please relaunch.");
  watchExpiry(client);
  if (expired) return;
  announce("Verifying selected patient.");
  try {
    const patient = verifyPatient(
      await request<fhir4.Patient>(client, "Patient/" + id),
      id,
    );
    if (expired) return;
    patientHeader(patient);
    announce("Loading observations and rehabilitation records.");
    document.getElementById("granted")!.textContent =
      "Returned scopes · " + (token.scope || "Not reported");
    await Promise.all([
      load(client, id, "Observation"),
      load(client, id, "CarePlan"),
    ]);
  } catch (error) {
    if (expired) return;
    if (statusOf(error) === 401) return expire();
    start("Unable to verify patient identity. Launch again to continue.");
  }
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
run().catch(() =>
  start("SMART authorization failed. Start a new session to continue."),
);
