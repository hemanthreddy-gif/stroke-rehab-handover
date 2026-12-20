# Phase 3 verification · 20 December 2026 IST

**Production app** — https://stroke-rehab-handover.vercel.app/

Vercel deployment `dpl_9yV2AMx6wQbdxjyHqBg9KbsFmjy2` was ready. Both HTML paths and the production JS and CSS returned HTTP 200 anonymously. All four files matched the clean build byte for byte. Only those four files went to the static host.

## Live checks against the credential rubric

| Rubric area | Observed evidence |
| --- | --- |
| 1. Working app and purpose | A receiving physiotherapist can review the recorded stroke score, compare vital signs, see gaps and inspect source records. Provider EHR launch, comparison and rehabilitation review differ from the patient-facing course starter. |
| 2. FHIR data retrieval and use | Casey Rivera (5141700) returned 13 Observations and zero CarePlans. Source rows matched the displayed latest and previous readings. Change patient launched Lakendra Roberts with 1,073 Observations from multiple pages and seven CarePlans. Her view contained neither Casey's name nor ID. Unrelated plans were not presented as stroke follow-up. |
| 3. SMART workflow and settings | Launched from the public guide in the in-app browser and Chrome. SMART Health IT, Provider EHR Launch, R4, default encounter and no simulated error. The SDK completed the code exchange and the app verified token presence and patient identity before displaying data. The callback ended at /index.html without a query. Returned scopes matched the four requested scopes in README.md. The simulator's invalid-scope option showed an authorization error with no clinical data. Relaunch from that screen succeeded. |
| 4. Accurate information | Casey's final NIHSS total was 8 at 10:25 on 14 November 2026 (UTC−05:00). Missing mobility data and empty CarePlan results were separately labelled. Lakendra's seven unrelated plans produced a different message. No ability to walk or clinical clearance was inferred. |
| 5. Responsible development | Synthetic labels were visible. Client uses session-managed SMART authorization, a public ID, no client secret, read-only scopes, no-store requests and no app database. Test fixtures and synthetic import draft were excluded from the build. No recording or external repository was reviewed. |
| 6. Optional patient sharing | Not applicable to this clinician app. |

### Casey's displayed comparisons

Both sets are dated 14 November 2026, UTC−05:00. The source view showed final status for all nine displayed observations, including the score.

| Measure | 10:00 | 09:20 |
| --- | --- | --- |
| Blood pressure (mmHg) | 178/98 | 186/102 |
| Heart rate (beats/minute) | 84 | 88 |
| Oxygen saturation (%) | 97 | 96 |
| Respiratory rate (breaths/minute) | 16 | 18 |

### Accessibility and fixes

- The Record details link previously dropped keyboard focus to the body. It now opens the section and focuses the summary. Verified Tab, Enter and Shift+Tab navigation and comparison expansion. Retry actions now identify the failed section and preserve focus through retries.
- A concise status region replaces announcements of the full page. Busy states and alerts are exposed separately. The accessibility tree and DOM were checked. Screen-reader speech was not tested.
- Expanded comparison and details fit at 320, 390, 640 and 1280 CSS pixels without horizontal page scrolling. In Chrome at actual 200% zoom, the guide, launcher flow and keyboard comparison were usable with a visible focus ring. Zoom was restored.
- Increased the light heading's contrast against the brightest teal gradient endpoint from 4.31 to 5.21 to 1. Darkened the focus outline. These are palette calculations, not a full WCAG audit.
- Added proactive expiry checks on initial authorization, elapsed time and tab visibility. A delayed response cannot repopulate an expired view. Searches with fewer returned records than the stated total now report an incomplete result. Mobility labels now identify the measurement. A recorded schedule without a supported start date is distinguished from absent timing.

## Controlled tests and limitations

Node 24 clean install, type check, 21 tests and production build passed. Run `npm ci`, `npm run typecheck`, `npm test`, then `npm run build`. The test adapter is confined to the in-memory test build. The deployed app always uses the SMART client.

- Synthetic tests covered missing values, undated mobility, a matching rehabilitation plan with no follow-up date, missing schedule start, mismatched subjects, wrong identity, pagination, failed or truncated results, duplicate resources, date ordering, comparison and retry focus.
- The live simulator's expired access token setting still returned clinical results. HTTP 401, elapsed expiry, HTTP 403, interrupted searches, delayed responses and retry behavior were therefore verified with controlled tests. Do not claim a live expiry pass.
- axe structural checks reported no violations on the tested start, result and partial-error DOMs. jsdom lacks canvas rendering and automated color contrast was disabled. Browser and palette checks supplemented these tests.
- Casey still has no matched mobility assessment or returned CarePlan. A positive stroke rehabilitation follow-up has only been exercised with synthetic fixtures. Matching is deliberately limited and may miss free text or unsupported coding. Counts can change in the shared sandbox.
