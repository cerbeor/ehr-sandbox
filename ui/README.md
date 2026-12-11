# EHR Sandbox UI (modernized)

Angular 19 + PrimeNG rewrite of `EHR-Sandbox-Ui`. The old app is untouched.

## Requirements

Node `v24.16.0` (see `.nvmrc`): `nvm use`.

## Commands

| Command           | Description                                              |
|-------------------|----------------------------------------------------------|
| `npm start`       | Dev server on :4200, proxying `/ehr` to `localhost:8080` |
| `npm run build`   | Production build                                         |
| `npm test`        | Unit tests, watch mode                                   |
| `npm run test:ci` | Single headless run with coverage + junit                |

## Architecture

### State — NgRx

`RefreshService` / `CurrentSelectedService` are gone. In their place:

- **The URL is the source of truth for context.** `/t/:tenantId/f/:facilityId/...`
  Router params are read through `core/store/router.selectors.ts`, so
  `selectCurrentTenant` and `selectCurrentFacility` derive from the route — no
  separate "current selection" subject to keep in sync.
  `paramsInheritanceStrategy: 'always'` makes those params visible at any depth.
- **`Refresh` actions** replace the `doRefresh()` broadcast. Each slice's
  `refresh$` effect re-reads using the ids currently in the URL.
- **`ContextEffects`** replaces the cross-service subscriptions (e.g. changing
  facility used to reset the selected patient from inside `PatientService`).
- **`CallState`** (`core/store/call-state.ts`) gives every slice uniform
  loading/error handling.
- **Authentication is token-based.** `POST /auth` returns a JWT, which
  `TokenStorageService` keeps in `localStorage` so a login survives closing
  the browser; `authInterceptor` sends it as `Authorization: Bearer …` on
  every request. No cookies are involved, so requests are not sent
  `withCredentials`. Storing the token in `localStorage` makes it readable by
  any script on this origin — a deliberate tradeoff for persistence. Sign-out
  removes only the auth keys, since the colour scheme shares that storage.
- **`GET /auth/user` answers in plain text.** It returns a bare username
  (not JSON) and `204 No Content` when the token is not accepted. Requesting
  it as JSON makes Angular throw on the raw string, which looks exactly like
  a rejected token — so it is read with `responseType: 'text'`, and an empty
  body is treated as "not authenticated".
- **Session restore across reloads.** The stored token *is* the session:
  `restoreSession` skips the HTTP call entirely when there is no token, and
  clears a token the API rejects. On a refresh the store starts empty while
  the validating call is in flight, so `authGuard` waits for
  `selectSessionStatus().resolved` instead of reading `authenticated`
  immediately — otherwise a signed-in user is bounced to the login page. The
  guard starts a probe only when the session is **unknown**; re-probing an
  established one would undo a fresh login. `exhaustMap` in the effect drops
  the duplicate the app shell sends, so only one call runs.
- **Code maps** load once per session (on login or session restore) into the
  `codeMaps` slice. Views read them through factory selectors —
  `selectCodeSet(label)`, `selectCode(label, value)`,
  `selectCodeSetOptions(label)` — which already hide deprecated codes unless
  the tenant flavor asks for them.

### Services

API services are **stateless**: tenant/facility ids are always explicit
arguments, never read from another service. This is what made the old
`quickRead*` variants necessary; they are no longer needed.

### Theming

- PrimeNG palette: `src/app/styles/theme-preset.ts` (Aura preset).
- Project tokens: `src/styles/_theme.scss`, as CSS custom properties defined
  for `:root` and `:root.app-dark`.
- `ThemeService` toggles `.app-dark` on `<html>` and supports a `system` mode.
- Scheme-independent tokens (spacing, radius, type) live in `_variables.scss`.

## Forms

`shared/forms` is a generic, config-driven form engine reused by every entity
form (patient today; vaccination, facility and clinician next).

A form is declared as data — `FormCard[]`, each card holding `FormField`s that
name an attribute, its `FormType`, validators and its `hl7Location`. See
`features/patient/patient-form/patient-form.config.ts`.

| Piece                      | Role                                                                                       |
|----------------------------|--------------------------------------------------------------------------------------------|
| `form-config.ts`           | `FormType`, `FormField`, `FormCard`, HL7 location helpers                                  |
| `form-engine.service.ts`   | Builds a typed `FormGroup` from config; `reset()`, `toEntity()`, and required-rule lifting |
| `form-field.component.ts`  | Renders one field — the `FormType` switch                                                  |
| `form-list.component.ts`   | A repeating field, one nested card per entry                                               |
| `form-card.component.ts`   | One section                                                                                |
| `entity-form.component.ts` | Shell: cards, JSON tab, lift toggle, random fill                                           |

Carried over from the previous UI:

- **Required fields and custom validators**, declared per field.
- **Lifting required rules** — the old "Form with Requirements lifted" tab is
  now a toggle in the form header, so incomplete data can still be submitted
  to test how the registry responds. Validators are re-applied in place, so
  values already entered survive the switch and custom validators are kept.
- **Registry feedback as inline warnings** — `form-warnings.ts` matches
  `Feedback.hl7Locations` to the `hl7Location` of each field, including the
  right entry of a repeating field (HL7 repetitions are 1-based).
  `unmatchedWarnings()` returns feedback that matched nothing, so it is never
  silently dropped.
- **Comparison hints** — "Previously: x" against another record.
- **JSON tab** and **Fill random**.

### Tables

`DataTableComponent` from `@cerbeor/sandbox-ui/ui` owns the scaffolding every list shares:
toolbar, search, sorting, paginator, loading and empty states, and optional
row expansion. A page declares its columns as data and supplies a `#cell`
template only where a plain value will not do, plus `#expansion` when rows
expand:

```html
<sui-data-table [rows]="rows()" [columns]="columns" [searchFields]="['name']"
                (rowSelect)="open($event)">
  <ng-container toolbar>…</ng-container>
  <ng-template #cell let-row let-column="column">…</ng-template>
</sui-data-table>
```

Rows are **flattened view rows** extending `DataRow`, so sorting and
filtering operate on the values actually displayed. A column holding a list
(tenant flavors) sets `noSort`.

### Layout

Within a card, runs of scalar fields share a responsive grid while each
repeating field claims a **full row of its own**; its entries then run
horizontally in a scrolling track, so a patient with many identifiers does
not stretch the form downwards. Cards that contain a repeating field span the
full width of the form (`card--wide`) to give that track room.

### Code sources

A `FormType.code` field reads its options either from the codemaps
(`codeMapLabel`) or from a bundled FHIR CodeSystem (`codeSystem`). Identifier
types (HL7 table 0203) and clinician qualifications (table 0360) are
published as code systems, not codemap entries — binding them to a
`codeMapLabel` yields an empty dropdown.

### Form dialog layout

A form wraps its content in `.form-dialog-body`, which scrolls, and places
`app-form-footer` outside it so the save actions stay visible however long
the form is. The footer also carries the lift-required-rules option, which a
form opts out of with `allowLift`. "Fill random" sits at the right end of
the entity form's Form / JSON tab row. A form shows it with `allowRandom`
on `app-entity-form` (off by default) and handles `(fillRandom)`. It is drawn
over that row rather than inside PrimeNG's tab list, which may only hold
tabs. Its height is Aura's 54px tab row, measured in the app. It comes after
the tabs in the DOM, so a dialog still focuses the Form tab on open.

**No `::ng-deep`.** Styles that must reach inside a PrimeNG template, or a
class projected into one, live in the `app` layer of `src/styles.scss` and
are scoped by the host element (`app-form-field p-select { … }`). Component
stylesheets only style their own markup.

### Nested values

A card can declare `path` so all its fields read and write under one nested
object — the vaccination form uses `path: 'vaccine'`, since most of a
`VaccinationEvent`'s fields live on its `vaccine`. Individual fields can do
the same with their own `path` (next of kin). Shared sub-field groups for
addresses, phones and identifiers live in `shared/forms/common-fields.ts`,
so patient and clinician forms stay in step.

### Remote registry failures

A 401 from a `/registry/{id}/$auth`, `$connectivity`, `metadata` or
`fhir-client` call means the **remote IIS** rejected its configured
credentials — not that this app's session ended. `authInterceptor` excludes
those paths from `sessionExpired` (otherwise a failed connection check logs
the user out), and `errorInterceptor` suppresses the toast for them, since
the settings page reports the outcome inline.

Deleting a registry (`DELETE /registry/{id}`) is silent too, matched on its
method since a GET shares the path: `RegistryDeletion`
(`features/settings/registry-deletion.ts`, provided beside a component-level
`ConfirmationService`) confirms, calls the service itself and toasts the
backend's reason. The settings page and the step-by-step guides' IIS step
(`RegistryStepComponent`) both use it. A connection that groups or
subscriptions still use answers 409 with their names ("This IIS connection
is still used by group Cohort"); the registry then stays selected.

### IIS connection form

There is no stored authentication method: the backend reads it from the
saved credentials. A username means Basic auth (also the SOAP username and
password), no username but a password means that password is a Bearer
token, and neither means no `Authorization` header. `registry-summary.ts`
(`registryAuthMethod`) works the method out the same way. The form's
Username & password / Bearer token / None picker is UI only: on save,
Token clears the username and None clears both.

The IIS facility id has its own card, "IIS facility / FHIR tenant", because
it does two things. On SOAP endpoints (HL7v2 and FHIR messaging) it is sent
as the facility id, but only with Username & password, like the
credentials. On multitenant FHIR servers it is inserted as the tenant
segment after the FHIR base URL. The card shows the resulting URL as it is
typed.

`REGISTRY_FORM_CONFIG` only describes the engine-rendered cards. The
facility, Authentication and Advanced cards are written in `RegistryFormComponent`
and projected into `EntityFormComponent` as `[formCard]` elements, so they
sit in the Form tab with the others. Their controls still come from the
engine, through `REGISTRY_ACCESS_CARD`. Extra headers are saved as one
`Name: value` per line. `HeaderRowsComponent` edits them as rows through a
`ControlValueAccessor` and keeps that text format, which is also what the
JSON tab shows. The value keeps any further colon, as in the backend's
`EhrFhirClientFactory.parseHeaders`.

`RegistryListComponent` (`features/settings/registry-list`) is the side
list on both the settings page and the guides' IIS step. Each entry shows
the connection's host, protocol chips taken from the filled URLs, and its
auth tag. A search box above it matches every typed word across name, URLs
and tags.

### Entity references

A `FormType.clinician` field holds the **whole entity**, not an id. The API
returns clinicians expanded and expects one back: an `{id}`-only stub is an
unresolvable detached entity that fails to save, and the backend decides
"existing" versus "create this one" by whether `id` is set. The select
therefore compares options with `dataKey="id"`, and the engine strips the
UI-only `label` an option carries before saving.

### Tenant flavors

Tenants are shown by `core/store/tenant/tenant-label.ts#tenantLabel`: the
alias when it is not blank, else the name (top bar menu, wizards, headers,
toasts; the top bar's filter also matches the name). Flavors are read from
the name only. In the tenant form, typed or pasted spaces in the name become
underscores (the field's `inputFilter`), and the alias takes at most 30
characters (`maxLength`) with a random-alias button before it (`fillRandom`).
Those three are generic text-field options of the form engine; values set
from JSON or in code are not filtered, and an over-long one is invalid.

The backend encodes flavors in the tenant name, so a tenant called
"SINGLENAME Hospital" has the SINGLENAME flavor active. Every check goes
through `core/store/tenant/tenant-flavors.ts#flavorInName`, a copy of the
backend's rule (`ProcessingFlavor.isActiveIn`, behind `isActive()`): the key
as the whole name, or a whole word set off by spaces on both sides or
underscores on both sides, in any case. "Clinic R45" is not R4, the key of
the deprecated-codes flavor is PAINPERDU (PAIN_PERDU is the enum's name),
and "A SINGLENAME_B" has no flavor. Tenant names avoid spaces: the tenant
form's flavor picker (`nameWithFlavors`) adds or takes out the flavor's word
and joins every word with underscores, and the backend's random names use
underscores too. The form reads the name live (its value events feed a
signal). Fields declare their own adjustments, so adding a flavor is a
config change:

```ts
flavors: {SINGLENAME: {singleEntry: true, omitItemFields: ['nameType']}}
```

`form-flavors.ts` resolves the active keys from the tenant name and returns an
adapted config; an override can collapse a list to a single entry
(`singleEntry`), drop sub-fields (`omitItemFields`), hide a field (`omit`) or
change whether it is required. A single-entry list still holds an array, so
the API contract does not change.

Two details worth knowing when extending this:

- A `FormControl` is not a signal, so `computed()` over `touched` or validator
  state never recomputes. `form-field.component.ts` subscribes to
  `control.events` and bumps a counter signal the computeds depend on.
- Fields whose value is nested in the model (next of kin) declare a dotted
  `path`; the engine reads and writes through it.
- `store.selectSignal` must be called in an injection context, never inside a
  `computed` — each recomputation would otherwise open a new subscription.
- A `computed` returning a mutated-in-place array (such as
  `FormArray.controls`) needs `{equal: () => false}`, or Angular's identity
  check sees no change and the view never re-renders.
- Angular Forms objects are not signals, so anything derived from one
  (`getRawValue()`, `touched`, `controls`) must depend on a counter signal
  fed from the form's own events. `form-field`, `form-list` and the JSON tab
  in `entity-form` each do this; without it the view silently shows stale
  data.
- Repopulating a form pushes entries with `emitEvent: false` and then emits
  once, so views bound to a list update exactly one time.

Form validation is covered at three levels: `form-engine.service.spec.ts`
(validators built and lifted correctly), `form-field.component.spec.ts`
(errors, required markers and hints actually *render* — control state alone
can be right while the DOM is stale) and `patient-form.component.spec.ts`
(submission is blocked, feedback is attached, "Fill random" replaces every
section including repeating ones).

## Testing

Karma + Jasmine. Specs run in **random order** and a spec with no
expectations **fails** — both are deliberate, to catch order-dependent and
vacuous tests before CI does.

Harnesses live in `src/testing` (import from `src/testing`):

| Helper                 | Use                                                                                                                                                                     |
|------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `fixtures.ts`          | `aPatient()`, `aFacility()`, `aTenant()`, … — complete objects taking a partial override. `resetFixtureIds()` when asserting on generated ids.                          |
| `store.harness.ts`     | `appStateFactory()` builds a full typed `AppState` (override one slice, cross-slice selectors still work); `provideTestStore()`, `setSelector()`, `recordDispatches()`. |
| `effects.harness.ts`   | `createEffectsHarness(Effects, { actions, providers, state })` plus `expectEmission` / `expectEmissions` / `expectNoEmission`.                                          |
| `http.harness.ts`      | `createHttpHarness(Service)` with `expectOne(method, url)`; the API root is stubbed to `/ehr` so specs assert full urls.                                                |
| `component.harness.ts` | `renderComponent(Cmp, { state, route, inputs })` with MockStore, PrimeNG, noop animations, router stub, and `query` / `text` / `click`.                                 |

Exemplars to pattern new tests on:

- reducer — `core/store/patient/patient.reducer.spec.ts`
- selector — `core/store/code-maps/code-maps.selectors.spec.ts`
- effect — `core/store/facility/facility.effects.spec.ts`
- API service — `core/services/patient.service.spec.ts`
- component — `features/auth/login/login.component.spec.ts`

Two gotchas the harness already handles, worth knowing:

- `overrideSelector` mutates a module-level singleton, so an override leaks
  across specs. `store.harness.ts` registers a global `resetSelectors()`
  cleanup; use `setSelector()` and set a selector explicitly when a spec
  depends on its *absence*.
- Route context in specs comes from `state: { route: { tenantId, facilityId } }`,
  which builds the router slice the real router selectors read.

Coverage thresholds in `karma.conf.js` are a **ratchet** — currently at the
floor the suites reach (91/78/83/91: statements, branches, functions, lines). Raise them as suites land; the original target was
80/70/80/80. Route tables (`*.routes.ts`) are left out of the count
(`codeCoverageExclude` in angular.json): their lazy `loadComponent` functions
only run in the router, and the route spec imports them.

## Layout

`shared/layout` holds the app shell: `MainLayoutComponent` (sidebar + topbar +
outlet), a collapsible `SidebarComponent`, and a `TopbarComponent` carrying the
context switcher, refresh, theme toggle and logout.

Context lives in the url and is read back from it — so it survives reloads,
deep links and the browser's back button, and two tabs can sit in different
tenants. The topbar's `ContextSwitcherComponent` (`shared/layout/context-switcher`)
shows it as a tenant dropdown and a facility dropdown, each next to a button
opening the current one's page (tenant: its facility list; facility: its
dashboard). Each list, including the patient and group levels, ends with a
"New …" entry spanning the list (New tenant, New facility, New patient, New
group), which opens the same form as the list pages (loaded through `@defer`,
to keep the forms out of the initial bundle) and makes the created entry the
context. Picking
an entry only **navigates**; there is no "current
selection" state. `context-url.ts` decides where: the current page is kept,
reduced to its own first segment (`/t/1/f/2/patients/9` → facility 5 →
`/t/1/f/5/patients`; `/t/1/f/2/dashboard/patients/9` → `/t/1/f/5/dashboard`,
since `dashboard/patients` has no route and an unknown url ends, through the
`**` route, on the home page). `context-url.routes.spec.ts` loads the real
route table (lazy route files included) and checks that every switch, from
every page of the app, lands on a route; a new nested route is checked with
no change to the spec. A facility page switched to another tenant goes to that tenant's last
used facility (same page), else to its facility list. `LastFacilityService`
keeps one facility per tenant in localStorage: `ContextEffects` records a
facility once it loads and forgets it when it fails to load. The tenants page
also opens the last used facility.

On a patient's page (`…/patients/:patientId`, also under `dashboard/`), a
third level shows that patient (`.scope-patient`, the theme's primary colour)
with a button to the patient's page. Its dropdown lists the facility's
patients, loaded the first time it opens (again after a facility change);
picking one keeps the page, cut at the patient (`patientSwitchCommands`).

The level pages share one frame: a `.scope-<level>` page with its badge, a
chip back to the parent level, `app-scope-intro` (levels tenant, facility,
patient, group) with the level's facts, then its table or panels. Tenants
and Facilities list theirs; Patients (`…/patients`) lists the facility's
patients (groups, issues, New patient, Populate when empty) and opens a
patient's page, which has the same frame (facility chip, Dashboard and All
patients buttons). The facility page's Patients button opens that list.

An Issues count in the patient and immunization tables (dashboard, patient
page, Patients list) is `app-issues-badge`: a button, its click kept off the
row, that sets the table's `issuesTarget`. One `app-issues-dialog` per table
reads that patient's or immunization's feedback itself (not through the
feedback slice, which belongs to the page) in the url's facility. It is
appended to the body, since a card's container query holds fixed elements
inside it, and provides a null `DataTableToolbarHost`. EHR's `ShellContext.breadcrumbs` is empty, so the shared
shell's breadcrumb stays hidden.

Context-free pages (Home, Tenants) are mounted three times in `app.routes.ts`
— at the root, under `/t/:tenantId`, and under `/t/:tenantId/f/:facilityId`.
The sidebar links them with the deepest prefix currently selected, so moving
to Home from a dashboard gives `/t/1/f/5/home` and returning to the dashboard
is still one click. Items marked `tenantScopable` in `shared/layout/nav-items.ts`
opt into this.

Sidebar sections are scoped (`global` / `tenant` / `facility`) and appear as
the url provides the ids they need; not-yet-built destinations are marked
`pending` and render a "soon" tag. The library's sidebar (PrimeNG PanelMenu)
places them by `placement`: Overview (Home, All Tenants, IIS Settings) is
pinned at the top as plain links, Tutorials is pinned at the bottom, and the
rest are collapsible groups in between, whose open/closed state is kept in
localStorage. Collapsed, the sidebar is a rail of icons.

Selecting a patient on the dashboard likewise navigates to
`…/dashboard/patients/:patientId`, so a dashboard view is shareable as a link.

### Row actions

Record tools translate the old `patient-tools` / `vaccination-tools`
components. The tool sets are declared as data (`PATIENT_TOOLS`,
`VACCINATION_TOOLS` in `shared/components/record-tools/record-tools.config.ts`)
and rendered by `<sui-record-tools>` (`RecordToolsComponent` from
`@cerbeor/sandbox-ui/ui`) in a table's expanded row; it emits a
`RecordToolAction` and the host decides what to do. Actions whose dialog has not been migrated are flagged `pending`
and raise an explicit "not available yet" toast rather than doing nothing.

The patient page adds its own `CLEAR_ACKS_TOOL` (Clear acknowledgements,
the old UI's unused clean feedback) after the shared ones: once confirmed,
it calls `DELETE …/patients/:id/acks` (`FeedbackService.cleanPatientAcks`),
which deletes the patient's stored acknowledgements and all their data
quality issues, then reloads the issues. The dashboard's patient rows don't
offer it. A failure is left to the global error toast.

Both tables flatten their data into view rows (`PatientRow`,
`VaccinationRow`) before handing it to `p-table`. Every column is therefore
sortable on exactly the value it displays — `names` is an array whose
preferred ('L') entry is not necessarily first, so sorting the nested model
would disagree with the rendering.

Date-only values from the API (`YYYY-MM-DD`) go through
`shared/util/date.ts#parseApiDate`: `new Date('1985-12-09')` is UTC midnight,
which renders as the previous day anywhere west of UTC. The form engine
applies the same conversion when building or resetting a `FormType.date`
control — `p-datepicker` renders nothing for a string, so an un-coerced date
leaves the input visibly blank while the control holds a value.

Working today: create/populate toolbars, search, sorting on all columns, row
expansion, and patient selection. Populate calls the real endpoints
(`/facilities/{id}/$populate`, `/patients/{id}/$populate`) and is offered only
while the target is empty, matching the old UI.

The facility details page (`features/facility/facility-dashboard`) has the
old facility tools. Populate is only for an empty facility, as on the
dashboard. The page loads the facility's patients to count them, shows the
count among its facts, and disables the button while it has any (or while
they load). The button shows it is busy, and a toast reports the result: the
page listens for the populate effect's success or failure actions. FHIR sends the facility as an
Organization, which can then be read back by the id the IIS gave it. FHIR
bundle sends all the facility's patients and immunizations as a
`$transaction` Bundle. Both open `shared/fhir-send/facility-fhir-send-dialog`.
After a send, the page reloads the facility's issues.

The groups page (`features/group/group-dashboard`) is one dashboard, like the
old UI's: the facility's groups table (New group in its toolbar) beside the
picked group's members (Add patient in their toolbar), then that group's
details and bulk import. The picked group's row opens on its tools (Edit, Add
patient, FHIR, IIS refresh, JSON: `GROUP_TOOLS` in `record-tools.config.ts`),
as the patients table does. The picked group is in the url
(`groups/:groupId`, read with `selectRouteGroupId`), so the page stays mounted
while the pick changes and a link to a group opens the dashboard with it
picked. Clicking the picked row again un-picks it. A group created from New
group becomes the picked one.

A group also has its own page (`groups/:groupId/details`, `group-details`),
laid out like the facility details page and the old UI's group dashboard:
actions, details, members and bulk import. The groups table's Open tool and
the chips in a patient's Groups panel open it (the API gives a patient's
groups by name only, so the chips are matched to the facility's groups; one
not found stays a plain tag). Both pages extend `GroupPage` (`group-page.ts`:
the url's group, its actions and their dialogs) and share
`app-group-members` / `app-group-info` (`group-view.ts`). A member's row
opens, as the summary tables' do, on `MEMBER_TOOLS`: Open patient (the
patient's dashboard, `GroupPage.openPatient`) and Remove. The Group step by
step guide sets `[openable]="false"`, leaving Open patient out so the
tutorial isn't left mid-way.

School classes (`features/school-class`, Facility → School → Classes,
`/t/:t/f/:f/school-classes[/:groupId]`) are EHR groups whose `code` is the
reserved `SCHOOL_CLASS` (`core/models/school-class.ts`): same table and group
endpoints, no schema change. `selectPlainGroups` (Groups pages, top bar group
switcher, Bulk data) leaves them out, `selectSchoolClasses` lists only them.
Their school data (kind: homeroom or optional course, subject, school name and
id, CEDS grade code, section, teacher, school year) are group characteristics
of the system `urn:ehr-sandbox:school-class`, one per filled field, the school
year as the characteristic's period (`school-class.model.ts` converts both
ways and keeps other systems' characteristics), so the FHIR Group carries them
too. Their form (`app-school-class-form`) has no remote IIS: a class is never
created on an IIS. Its Fill random is made in the UI (`school-class.random.ts`:
mostly homerooms, some courses, a school of the grade's level, the current
school year), the backend's random group knowing nothing of schools. Its Class
card is `wide` (a `FormCard` option: the slot a card holding a list takes). The dashboard extends `GroupPage` (`listsSchoolClasses()`)
and reuses the members table and picker; for a school class the table adds
each student's enrollment (from the group's `members`: period and status),
and its rows open, as the summary tables' do, on `STUDENT_TOOLS`: Open patient (the student's patient dashboard), Message
(a dialog with the message composer on the student's school class
message, `schoolClassMessageKind`, as the Report to IIS panel's), Remove, and Edit enrollment, opening
`app-student-enrollment-form` (enrollment and grade periods,
the student's own school year, a CEDS exit or withdrawal type), saved through `PUT
…/groups/:g/$enrollment?patientId=`. A student added to a class is enrolled
for the class's school year. Its Report to IIS panel
(`app-school-class-report`) reports the class one message per student: pick
a student, and the shared message composer, with a school class
`MessageKindConfig`, shows the message the backend prints for them (`GET
…/patients/:p/school-class-message?groupId=`, `SchoolMessagePrinter`: a
Z22 VXU reporting no vaccination, with the student's grade in an OBX), printed again whenever the class changes in the store or
another student is picked; Send posts it as edited to the picked IIS (`POST
…?groupId=&registryId=`) and shows the acknowledgment, which the backend
stores on the student as a VXU's.

One class has its own dashboard too (`school-classes/:groupId/details`,
`app-school-class-details`, as a group's page): the dashboard's cards for
that class, its classes table replaced by the class's actions
(`SCHOOL_CLASS_TOOLS` without Open). It opens from Open in a class's row
tools on the dashboard, and from a student's class on School students. Both pages show the students card through
`app-school-class-students` (the students table, its enrollment and message
dialogs, Open patient); adding and removing stay the page's (`GroupPage`).

The School students page (`school-students`, `features/school-student`, Facility → School → Students)
lists the facility's patients in a school class (the patient and group
slices; All patients lists the others too), each with their classes as
tags (warn when the enrollment ended, the grade, year and status in the
tooltip). Its rows open on `SCHOOL_STUDENT_TOOLS`: Open patient, Add to
class and Message. Add to class picks a class the student is not in yet, or
makes one (New class: the class form, then back with it picked), above
`app-student-enrollment-form` with `adding` (its new membership, from the
class's school year): its Add to class button posts `$add`, then
`$enrollment`. Under the tools, the opened row lists the student's classes
with each membership (period, status), an Open (the class's dashboard), a
pencil opening the enrollment form for it, and a remove (`$remove`). A student in two classes is why
`GroupService` resolves patient references in group lists: the backend
writes a patient in full once per response (`@JsonIdentityInfo`), then as
its bare id (`resolvePatientReferences`). Message is the
message dialog on `schoolClassMessageKind` with a Class picker when the
student is in several, one message per class.

The bulk importer (`app-bulk-importer`, on both group pages, the Bulk data
page and Group Step by step) is an asynchronous client. The backend kicks the
IIS's `$export` off, then asks the IIS in a thread (up to 30 times, following
`Retry-After`) and keeps the group's status; the importer reads that status
when it shows, and every 3 s while the IIS prepares the files
(`bulk-import-state.ts`: idle, running, failed, ready). It
shows a four-step timeline (requested, preparing, files ready, review and
merge) with relative times, one main button per state (Start import, Ask the
IIS now, Review and merge; the rest in a "⋯" menu), and the manifest as a
table of files (type, count, name) with a preview of each file's first
records, the IIS's error files noted. Kickoff answers the IIS's HTTP code,
not a status, so the status is read right after. Start is off, with the
reason, for a group without IIS or without an identifier from it (the
backend finds the group on the IIS by that identifier). The backend fails an
import (status `failed`, with `error`) when the IIS refuses the export, answers
a status check with an error code (its code and answer kept), cannot be
reached, or has no files after 30 checks; a new import stops the previous
one's thread, which then records nothing. A failure marks the step it stopped
at (the request when the IIS gave no status url, else the preparing), shows the
reason, and offers Start a new import and, when there is a status url, Ask the
IIS again: the backend asks once and, the IIS still preparing, follows the
import anew from its first check. The status also carries the import's
exchanges with the IIS (`exchanges`, the last 100): the group found, the export
request, each status check (who asked: the EHR's thread or the importer's user,
the IIS's code, how long it took, a summary such as Retry-After and
X-Progress, and the start of an error answer), and the EHR's own steps (giving
up). A new import starts a new log. The importer lists them, newest first,
under "Exchanges with the IIS (n)", closed until opened. The NDJSON file reads
(previews, Review and merge) are not in it. While the IIS prepares the files, Cancel the
export sends the Bulk Data DELETE on the export's status url
(`POST …/groups/{id}/$import-cancel`): accepted (or a 404, the IIS no longer having
it), the import is `cancelled`, the EHR stops asking and later answers change
nothing; refused or unanswered, the import goes on, the importer saying so
and the refusal in the log. A cancelled import offers Start a new import.

Review and merge (once the manifest lists files) opens the old UI's Bulk
import merging menu, `features/group/bulk-import/bulk-compare-dialog`. It
reads the export's files through `POST …/groups/:g/$import-view-result` (the
file's url as the body), the Patient file before the Immunization file:
reading the patients is how the backend records which remote patient is
which local one, and it sends back only the immunizations of matched
patients, each with the local patient's id as its `patient`. A received
patient has no id. The Patients tab matches them to the facility's patients
as the SH Links page does (`patient-match.ts`: same identifier, else same
name and birth date; group members tagged), then imports or merges one
through the patient form. The Immunizations tab lists the local patients
with received immunizations and hands a patient's to the Remote history
dialog (`RemoteHistoryTarget.received`). Immunizations of a patient the
facility lacks are left out by the backend: import the patient, then read
the export again.

Every table's search matches the whole record, as the old UI's tables did
(they searched its JSON): every value, nested ones included (addresses,
phones, identifiers; a group's members), plus what the row shows that the
record does not hold (a name, the CVX name from the code maps, an HL7
location, a tenant's flavors) and dates as shown and as ISO
(`shared/util/search-text.ts`: `recordSearchText`, `dateSearchText`; one
hidden `searchText` field per row). Keys are left out, so "lot" does not match
every row. A search that hides every row says "No match for this search."
rather than the table's empty message (sandbox-ui 0.15.2).
The Subscriptions page (`features/subscription`, `…/subscription`) is the
old Subscription dashboard: a target-IIS picker, then Manage subscriptions
(subscribe to a topic: `POST …/fhir-client/subscription?topic=&registryId=`
with no body, the topic select editable; the facility's stored subscription,
`GET …/subscription`, null when none) and Write a subscription (the backend's
sample, `GET …/subscription/sample?registryId=&topic=`, in `app-fhir-post`
with a custom sender, Create = POST or Update or create = PUT). Every send
needs a `registryId`; the old service in this UI sent none and subscribed
with a GET, so it was rewritten.

The SH Links page (`features/sh-links`, `…/sh-links`) is the old SMART
Health Links import page: a link, its passcode and the issuer's public JWK,
then Read the link (`POST /tenants/:t/$read-sh-link`, one JSON string per
file or card, shown per document by `shl-contents.ts#readShlDocument` with
its resource counts and any IPS narrative, set with `innerHTML` so Angular
sanitizes it; the old page bypassed sanitizing) or Show the patient history
(`POST …/$import-sh-link`, a `ReceivedHistoryDTO`; nothing is saved). The
link is the request body, passcode and key are parameters; the service in
this UI used GETs with the link as a parameter, so it was rewritten. The
backend fetches the link from wherever it points, and answers failures as
a 500 with the reason as text: these calls are in `SILENT_ERROR_PATTERNS`,
the page shows the reason.

A document with no narrative gets a summary of its clinical entries instead
(`readShlDocument`'s `summary`: allergies, medications, problems,
immunizations, procedures, results, each entry's code display or code, CVX
codes named from the code maps): an IIS Sandbox sends its IPS in summary
mode, its narratives stripped. The patient history is the old IPS display:
the received patient beside the facility's patients (loaded by the page),
`patient-match.ts` tagging the look-alikes (same identifier value, and
system when both name one; else same first name, last name and birth day)
and listing them first; the single identifier match is selected until the
user picks. Import as a new patient opens the patient form on the received
values, Merge into the selected patient on them with the local id and the
local values as "Previously:" hints; a saved patient becomes the selected
one. Merge the immunizations opens the Remote history dialog on the
selected patient with the received immunizations (`RemoteHistoryTarget.received`:
no source to fetch from, the same compare, import and merge). A link to an
IIS Sandbox's stored manifest needs its public key (its `kid` is in the
card) to read.

Scan a QR code (`shl-qr-dialog.component.ts`, helpers in `qr-reading.ts`)
decodes in the browser with jsQR (CommonJS, listed in
`allowedCommonJsDependencies`; on the lazy SH Links chunk only), from an
image (chosen, dropped or pasted) or the camera (`getUserMedia`: localhost
or HTTPS only; the video is muted in code, as the attribute does not set
the property and autoplay refuses an unmuted one). A link's code fills the
link and reads it. A card's codes (`shc:/…`, split ones `shc:/2/3/…`
collected until all are read) are joined and sent to
`POST …/facilities/:f/$qrCodeRead`, which checks the signature against the
user's own key, so only this EHR's cards pass; on failure the page offers
to read the card in the browser without the check (`readCardUnverified`:
digits to JWS, `DecompressionStream('deflate-raw')`), marked as unchecked
with the issuer it names. Specs draw real codes with `qrcode` (hoisted from
the library's angularx-qrcode) and film them through a canvas stream
(`src/testing/qr-samples.ts`). `shlErrorText` rewords the two backend
answers that read as noise: a card it can't check ("Failed to Read Qr Code"
and the whole card) and a link whose server answered an error ("Invalid
Manifest: Unrecognized field \"code\"").

The Remote history tool (a patient's record tool, on the patient page and
the facility dashboard) is the old fetch-and-load dialog:
`features/patient/remote-history`. It fetches the patient's immunizations
from an IIS (`GET …/patients/:p/fhir-client/$fetchAndLoad?registryId=`,
Patient/$match then $everything; the backend stores the recommendations,
no immunization) or a SMART Health Link (`POST …/patients/:p/$import-sh-link`,
the link form shared with the SH Links page), beside the local history it
reads itself. `vaccination-compare.ts` compares field by field as the
immunization form shows them (dates by day, clinicians by name, empty =
missing; ids, record nature, action code, update dates and information
source left out): a
received row is "In local history" when some local one says the same,
"Same as selected" against the picked one, else "New", and expands to its
differences. Import opens the form on a new record, Merge on the picked one
(its id), both with the received values as historical, and Merge passes the
local values as form `notes` ("Local record: …"), as the old form
highlighted them. `$fetchAndLoad` failures ("NO MATCH FOUND") show in the
dialog (`SILENT_ERROR_PATTERNS`). Record nature options are boolean codes:
the string codes matched no boolean, so an edited immunization showed none.

The Local facility tool (a patient's and an immunization's record tool, on
the patient page and the facility dashboard) is the old local copy dialog:
`features/patient/local-copy`. It lists every facility of the user but the
current one (`GET /facilities`, any tenant, with its parent) and copies into
the one picked: `POST …/patients` without the patient's id, with the audit
parameters `copied_facility_id` / `copied_entity_id`. The backend keeps one
copy of a patient per facility (found through those audit records, also
when copying back to the original's facility) and then answers 202 with the
existing id: the row says "Already there". An immunization is copied with
its patient, onto the patient the backend answered with, historical unless
unticked, and again each time (no deduplication). Clinicians belong to a
tenant: within the same tenant the copy names the same ones, in another
they go without their ids and the backend creates them there (the old UI
dropped them). The old UI sent the patient's id as the immunization's
`copied_entity_id` (an `HttpParams.set` result it discarded); this sends
the immunization's.

The JSON record tool (patients, immunizations and groups) opens the
library's `sui-json-viewer-dialog` (`JsonViewerDialogComponent`, the IIS
Sandbox's JSON viewer: a collapsible tree), placed once per page and opened
with `open(text)` through a `viewChild`; the group pages also show a
group's FHIR resource in it. Its "Copy to clipboard" button (library
0.16.0, as in the old UI's JSON dialog) copies the text as opened. With it, every record
tool is converted: `notImplemented` only remains for a request no tool list
offers.

The Quality pages (`features/quality`) are the old UI's `/feedback` and `/ack`:
Data Quality Issues lists the facility's feedback with `app-feedback-table`
`[references]` (patient, immunization, IIS columns) and `[details]` (a row
opens the issue and its raw form), and an issues-by-severity bar;
Acknowledgments reads a pasted ACK through `$extract-ack` (parsed only, not
sent or stored; newlines become HL7 segment ends) above the stored list.
Severities come as ERR-4 letters (E, W, N, I) or FHIR words:
`feedback-severity.ts` reads both. Stored HL7 locations carry an empty
padding entry and zero positions: `hl7LocationDisplay` shows the registry's
`abbreviated` form. The bars are `shared/components/summary-bars`
(`summaryBar`, `issuesBar`), fed by `ackSummary` or a page's own counts.

The dashboard's Data quality card is the old UI's acknowledgements card: the
facility's stored HL7v2 ACKs (`ack` store slice, `GET …/facilities/:id/acks`,
reloaded after a send) in `shared/components/ack-table`, a row opening the
ACK display in a dialog, and above the table two segmented bars in the fixed
status colours (messages by status, their issues by severity; `ack-summary`)
in place of the old pie charts. The API sends an ACK's patient and
immunizations as ids: patients are named from the facility's list, ids-only
immunizations are counted. `AckDisplayComponent` provides a null
`DataTableToolbarHost`, so its issue tables keep their toolbar when it opens
in a dialog declared inside a card.
A data table inside a dashboard card (`app-dashboard-panel`) shows its
toolbar buttons and search box in the card's header, at the right, before the
card's own actions: the card is the table's `DataTableToolbarHost`
(sandbox-ui 0.15.0), so the pages need nothing. The toolbar takes the room
left in the header (the spacer hides, `styles.scss`) and its search box grows
into it, up to 32rem (0.15.1). The dashboard's cards have no refresh buttons:
the top bar's refresh reloads. In a card narrower than 46rem
the header buttons show only their icon (container query in `styles.scss`;
their tooltips name them).

The patient HL7v2 dialog (`shared/messaging/patient-hl7.component.ts`) is the
old UI's: a Send QBP tab and a Send VXU tab, whose VXU carries all the
patient's immunizations (`GET/POST …/patients/:id/vxu`); each message is
generated when its tab opens. An immunization's HL7v2 tool shows only its own
VXU. Every send reloads the patient's feedback (`sent` on the composer).
The HL7v2 dialogs (`messaging-dialog`) have a set width, min(1200px, 96vw):
sized to their content, they followed the widest line CodeMirror had drawn,
and it draws only the lines in view, so scrolling resized the dialog.

The HL7v2 page (`features/messaging`, route `…/f/:facilityId/hl7v2`, Messaging
in the side nav, before FHIR) has the same VXU and QBP composers. You can pick
one of the facility's patients to generate them from; its sends then go to the
patient's endpoints, and their acknowledgements are stored. With no patient
picked, the editor starts empty, and whatever is typed is sent through
`Hl7Service.postTenantMessage` to `POST /tenants/{id}/vxu|qbp`. The IIS's
answer is shown but not stored. `hl7-kinds.ts` makes that choice from the
context's patient id. The composer rewrites MSH-6 to the receiving facility
only when the target IIS changes. It reads the message untracked, so an MSH-6
typed on purpose is sent as written.

Sending components share one action-row layout, as in a form footer. The
request and any hint ("No IIS connection…", "Pick a target IIS first.") sit
on the left. Reset, then the send button, sit at the right edge, so the send
button comes last. This applies to the HL7v2 composer, FHIR post (its Reset
is a text button there, and the editor toolbar keeps only Copy) and FHIR get.
The library's `sui-fhir-rest-client` on the FHIR page does the same with
Clear response and Send.

The Add patient dialog (`group-picker`) adds several patients in one go and
stays open until Done; each add updates the group in the store, which turns
that patient's Add off. A member's row also has Force add, which sends the add
request anyway, to test how the backend and the IIS answer a duplicate.
When the IIS refuses an add because it does not know the patient
(`Patient with identifier … is unknown`, `isUnknownPatientError`), the dialog
offers to send the patient first (`unknown-patient`): Send FHIR Patient and
Send VXU open the usual send dialogs, starting on the group's IIS, then Add to
group again retries. A note warns that the IIS may take a while after
accepting the patient before they can be added. Add failures are reported by the dialog itself, so
`$add` is in `SILENT_ERROR_PATTERNS` (no global error toast).

On the groups pages the top bar has a Groups level after the facility (amber,
`.scope-group`, apart from the patient level's primary colour): the facility's
groups, loaded when the list first opens, and an open button once a group is
picked. With three levels the context selects shrink (down to 7rem) while the
top bar's right side keeps its width (sandbox-ui 0.14.1's topbar).
On the tutorials (routes with `data: {tutorial: true}`, read by
`selectIsTutorialPage`) the top bar shows a note instead of its tenant and
facility selects: the tutorial's own steps choose them.
Group Step by step (`/group-steps`, `features/group-steps`) ports the old
UI's group tutorial on the same `wizard/` primitives as VXU Step by step:
environment, facility, IIS, patients, sending them to the IIS (the facility's
transaction Bundle, `app-facility-fhir-send-dialog`), group, members, bulk
import. The group form, picker and bulk importer take optional `tenantId` and
`facilityId` inputs, falling back to the url's (the tutorial's url has none),
and the group form a `defaultRegistryId` (the old tutorial started a new group
on the current IIS).

The group form picks the remote IIS in its footer, between Cancel and Create
group, as the old UI did, with no default (but in Group Step by step). Only a new group gets the selector:
the backend's update cannot move a group to another IIS (the EHR's copy stays
on the old one, or a duplicate is created), so an edited group shows its IIS
and always sends it back. The backend creates or updates the group on that IIS
using the registry from the request body, so the form sends the whole registry
from the store, not its id: with an id alone the backend posts to a bare
`/Group` and the save fails. A failed IIS call comes back as plain text, which
the form shows as is.

## Status

Models, services, stores, routing, theming and auth are in place, along with
the layout shell, login page, home page and facility dashboard (patients +
immunizations live with their full action toolbars; data-quality and
recommendation panels are framed placeholders). Tenant, facility and patient
list pages are still placeholders, and the dialogs behind the row tools
(forms, HL7v2/FHIR messaging, local copy, remote history, JSON viewer) are
not built yet.
