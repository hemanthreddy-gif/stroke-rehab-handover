# Stroke Rehabilitation Readiness & Handover

[Open the deployed app](https://stroke-rehab-handover.vercel.app/) · [Verification report](PHASE3.md) · [SMART Health IT launcher](https://launch.smarthealthit.org/)

A receiving physiotherapist can check the latest documented stroke score, compare vital signs and see which rehabilitation details still need confirmation before a first visit. This read-only educational prototype uses synthetic FHIR R4 records.

## Reviewer launch

1. Start at **https://stroke-rehab-handover.vercel.app/**. Copy the synthetic demo patient ID **`5141700`**.
2. Select **Open SMART launcher**. Keep **Provider EHR Launch**, **R4**, simulated error **None** and iframe off. Leave **Provider(s)** blank. Keep the most recent encounter if available.
3. Enter `5141700` in **Patient(s)**. Confirm **App's Launch URL** is `https://stroke-rehab-handover.vercel.app/launch.html`. Choose **Launch**. Allow the new tab and follow any simulated provider prompts. If asked to select a patient, choose Casey Rivera.
4. Verify **Casey Rivera** and **5141700** in the patient header. Select **Compare readings** to reveal previous vital signs. Open **Record details** to check source IDs, dates, statuses, counts and requested versus returned scopes.

If a session expires, refreshes or fails, start again from the app link. A direct visit to the callback shows launch guidance. Only a fresh SMART launch supplies the selected patient. If the launcher opens without the app URL, copy it from step 3.

### What a successful launch showed

On 20 December 2026, the deployed app retrieved 13 Observations and zero CarePlans for Casey. The final NIH Stroke Scale total was **8** at 10:25 on 14 November 2026. The paired measurements below were recorded that day in UTC−05:00. The shared sandbox can change.

| Vital sign | Latest at 10:00 | Previous at 09:20 |
| --- | ---: | ---: |
| Blood pressure (mmHg) | 178/98 | 186/102 |
| Heart rate (beats/minute) | 84 | 88 |
| Oxygen saturation (%) | 97 | 96 |
| Respiratory rate (breaths/minute) | 16 | 18 |

Casey’s record returned no matching mobility assessment and no CarePlan. These are gaps in the available data. The app cannot determine walking ability, confirm that follow-up is absent or decide whether rehabilitation is safe.

## Requirement 1 — Working app and clear purpose

The [course starter](https://github.com/samoanGuy7/Smart-App) uses patient standalone sign-in and creates a shareable patient summary. This independently built clinician app uses provider EHR launch. It pairs current and previous readings by measurement, separates missing data from unavailable searches and lets the physiotherapist check source records without leaving the handover.

### System architecture

Vercel serves the static app. The browser runs the SMART client and requests records directly from the sandbox. Patient data does not pass through an application backend.

```mermaid
flowchart TD
    Host["Vercel · Static hosting"] -->|"HTML, CSS and JavaScript"| App
    Clinician["Receiving physiotherapist"] -->|"Selects a synthetic patient"| EHR
    subgraph Browser["Clinician's browser"]
        App["Handover app · TypeScript and fhirclient"]
        App -->|"Verified patient and matching records"| View["Stroke score, vital signs and rehab follow-up"]
    end
    subgraph Sandbox["SMART Health IT sandbox"]
        EHR["EHR simulator"]
        Auth["SMART authorization server"]
        API["FHIR R4 server"]
    end
    EHR -->|"Launches app with iss and launch"| App
    App <-->|"Authorization and token exchange"| Auth
    App <-->|"Discovery and authorized FHIR reads"| API
```

## Requirement 2 — FHIR retrieval and use

| Authorized request | How the app uses the response |
| --- | --- |
| `GET Patient/{id}` | The SDK supplies the patient ID from the launch. Verify the returned type and ID before showing the name, birth date or clinical data. |
| `GET Observation?patient={id}&_count=250` | Identify the stroke score, vital signs and supported mobility assessments. Compare each vital sign with its own preceding dated result. |
| `GET CarePlan?patient={id}&_count=250` | Look for explicit stroke rehabilitation wording. Show status and recorded timing separately for plans and their activities. |

[Request and rendering code](src/check.ts#L253-L343) uses the authorized SDK client. [Bundle processing](src/fhir.ts#L10-L84) accepts the requested resource type and exact patient references, either relative or absolute on the same service. It excludes unrelated records, deduplicates IDs and follows pagination only on that FHIR service. A loop, failed page, shortfall against the reported total or more than 50 pages makes that search unavailable.

[Observation mapping](src/handover.ts#L1-L80) matches LOINC codes with system `http://loinc.org`. NIHSS uses `72089-6`, heart rate `8867-4`, respiratory rate `9279-1` and oxygen saturation `59408-5` or `2708-6`. Blood pressure uses panel `85354-9` or `55284-4`, pairing systolic `8480-6` and diastolic `8462-4` from the same panel with matching units.

Eligible Observations have final, amended or corrected status. Ordering uses effectiveDateTime, effectiveInstant or the start of effectivePeriod. Resource ID breaks ties. Undated results come after dated results. The previous reading must have a strictly earlier clinical time. A missing value stays unavailable. The ≈ symbol marks rounded blood pressure readings. Record details retains source precision.

## Requirement 3 — SMART workflow and settings

See the [public settings](src/fhir.ts#L1-L4) and [launch, callback and first read](src/check.ts#L345-L409).

| Component | Implementation |
| --- | --- |
| Launch type | Provider EHR. The simulator opens `launch.html` with `iss` and a temporary `launch` value. The demo ID is only a selection hint. |
| FHIR base and discovery | The app accepts only `https://launch.smarthealthit.org/v/r4/fhir`. The SDK discovers the authorization and token endpoints through the server's [SMART configuration](https://launch.smarthealthit.org/v/r4/fhir/.well-known/smart-configuration). |
| Client ID | `rehab-launch-check` identifies this public browser app. The simulator accepts it without a client secret. A client ID alone grants no access. |
| Scopes | `launch` requests EHR launch context. `patient/Patient.r` permits reading the patient. `patient/Observation.rs` and `patient/CarePlan.rs` permit reading and searching each resource type for that patient. No write or offline scopes are requested. |
| Redirect URI | The current origin plus `/index.html` gives `https://stroke-rehab-handover.vercel.app/index.html`. A server requiring registration must allow that exact callback so a code cannot be redirected to an arbitrary address. |
| Start | `FHIR.oauth2.authorize()` starts authorization with required PKCE. The SDK redirects the browser with the launch context, public settings, state and code challenge. |
| Complete | `FHIR.oauth2.ready()` uses saved state to resume the launch and exchanges the returned authorization code using the PKCE verifier. The SDK attaches the access token to subsequent FHIR requests. The app checks token presence, server and patient context before reading the patient. |

The simulator returned all four requested scopes in the verified Casey session. The server can grant less. Record details displays the actual returned scope string when available. A denied search shows an access error. A 401 or SDK-reported expiry clears patient information and prompts a fresh launch.

### SMART authorization sequence

The browser starts authorization on `launch.html` and resumes it on `index.html`. The two clinical searches run in parallel only after the Patient response matches the SMART patient ID.

```mermaid
sequenceDiagram
    participant EHR as EHR simulator
    participant App as Browser app and SDK
    participant Auth as SMART authorization server
    participant API as FHIR R4 server

    EHR->>App: Open launch.html with iss and launch
    App->>App: Validate issuer and call FHIR.oauth2.authorize()
    App->>API: GET .well-known/smart-configuration at iss
    API-->>App: Authorization and token endpoints
    App->>Auth: Redirect with client ID, scopes, launch, redirect URI, state and PKCE challenge
    Auth-->>App: Redirect to index.html with code and state
    App->>App: FHIR.oauth2.ready() resumes the saved session
    App->>Auth: Exchange code with PKCE verifier
    Auth-->>App: Access token, patient context and granted scopes
    App->>API: Authorized GET Patient/{id}
    API-->>App: Patient resource
    alt Patient type and ID match
        par Authorized Observation search
            App->>API: GET Observation?patient={id}
            API-->>App: Observation search Bundle
        and Authorized CarePlan search
            App->>API: GET CarePlan?patient={id}
            API-->>App: CarePlan search Bundle
        end
        App->>App: Verify subjects and display the handover
    else Identity cannot be verified
        App->>App: Hide clinical data and request a fresh launch
    end
```

## Requirement 4 — Accuracy and limitations

The [NIH Stroke Scale](https://www.ninds.nih.gov/health-information/stroke/assess-and-treat/nih-stroke-scale) describes stroke severity. It cannot establish how far someone can walk. The demo patient was selected in the simulator. The app does not independently confirm a stroke diagnosis.

Mobility matching uses limited assessment labels. [CarePlan matching](src/handover.ts#L82-L103) looks for stroke rehabilitation wording in the title, description or category. Other coding, free text and external references can be missed. A scheduled review is a plan. A plan period is never substituted for an appointment date.

An empty search, unrelated plans and a failed request have different messages. A failed section can be retried while successful sections remain visible. A patient identity mismatch blocks all clinical results.

## Requirement 5 — Responsible development

Use synthetic sandbox records only. The SDK manages session authorization in the browser. The app removes callback parameters after processing, requests data without caching and has no application database or analytics. No real credentials or live patient payloads are required in source control. Synthetic fixtures are confined to tests.

Keep browser storage, authorization redirects, request headers, passwords and tokens out of recordings and repositories. Close the session tab when finished. This prototype provides no diagnosis, treatment recommendations or rehabilitation clearance.

## Requirement 6: Not applicable

This clinician-facing workflow has no patient sharing or Kill the Clipboard feature.

## Run and verify locally

Use Node 24 and npm. From the repository root run

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview -- --host 127.0.0.1
```

Start at http://127.0.0.1:4173/ and repeat the reviewer steps with `http://127.0.0.1:4173/launch.html` and callback `http://127.0.0.1:4173/index.html`. Both HTML pages and their compiled assets are built into `dist/`. Vercel serves those static files. A source change requires a new deployment.

The [verification report](PHASE3.md) separates live launches from the 21 automated tests. The tests simulate controlled failures, including expiry, independently of the live demonstration.
