# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

EHR Sandbox (AIRA/NIST) simulates an Electronic Health Record system for testing Immunization Information Systems (IIS). It talks to registries (typically the companion IIS Sandbox) over HL7v2 (SOAP) and FHIR (R4/R5), and also exposes its own FHIR server.

The repo holds three apps:

| Directory          | What                                                                                       |
|--------------------|--------------------------------------------------------------------------------------------|
| `EHR-Sandbox-Api`  | Spring Boot 3 backend (Java, HAPI FHIR 7, JPA on H2, JWT auth). Maven module.               |
| `EHR-Sandbox-Ui`   | **Legacy** Angular 15 + Angular Material UI, built with nx. Maven module bundled into the war. |
| `ui`               | **New** Angular 19 + PrimeNG + NgRx rewrite. Not a Maven module, not in the war yet.       |

Active work (branch `ui`) is the migration from `EHR-Sandbox-Ui` to `ui`: features are recreated in `ui` using the old UI as the functional reference. Leave the legacy UI untouched unless asked. Commit messages follow `area: imperative summary` (e.g. `groups: add IIS selector to group form`).

## Commands

### Backend / full build (repo root)

Non-Maven-Central dependencies (listed in `dependencies.json`, e.g. Synthea-Immunization-Forecaster) must be installed into the local Maven repo first:

```bash
./dependencies.sh build ../temp-dependencies      # add -f to force rebuild/checkout
```

```bash
mvn clean install            # full build: legacy UI (via frontend-maven-plugin) + API → ehr.war
mvn clean install -Pdev      # API only, skips UI build and tests (faster)
mvn -Pclass-gen process-classes -pl EHR-Sandbox-Api   # generate TS interfaces → target/rest.d.ts

cp example.env .env          # then edit; application.yaml also imports .env directly
set -a; source .env; set +a; java -jar EHR-Sandbox-Api/target/ehr.war
```

Defaults: port 8080, context path `/ehr`, in-memory H2 (`ddl-auto: update`). Only H2 is supported.

Backend tests are plain JUnit 5 + Mockito unit tests (no Spring context) under `EHR-Sandbox-Api/src/test`. Both the `prod` (default) and `dev` profiles set `maven.test.skip`, so turn it back on explicitly. `EhrApiApplicationTests` is a full `@SpringBootTest`: it fails unless the `.env` variables are exported (e.g. `SPRING_DATASOURCE_URL`), so it's excluded here:

```bash
mvn -Pdev -Dmaven.test.skip=false test -pl EHR-Sandbox-Api -Dtest='!EhrApiApplicationTests' -Dsurefire.failIfNoSpecifiedTests=false
```

`docker-compose up` builds the `Dockerfile` (Tomcat + `EHR-Sandbox-Api/target/ehr.war`, so build the war first) and serves on port 9091.

### New UI (`ui/`)

Always use the Node version from `ui/.nvmrc` (v24.16.0): run `nvm use` before any `node`/`npm`/`ng` command.

```bash
cd ui && nvm use
npm start                    # ng serve on :4200, proxies /ehr → localhost:8080 (backend must be running)
npm run build
npm test                     # Karma/Jasmine, watch mode
npm run test:ci              # headless single run with coverage + junit
npx ng test --no-watch --browsers=ChromeHeadlessCI --include='src/app/core/store/facility/**/*.spec.ts'   # subset
```

Specs run in random order and a spec with no expectations fails (both deliberate). Coverage thresholds in `ui/karma.conf.js` are a ratchet — raise them, never lower them.

### Legacy UI (`EHR-Sandbox-Ui/`)

`npm start` (nx serve), `npm run build`, `npm test`. `bash compile_war.sh` builds a standalone UI war.

## Backend architecture

Package root `org.immregistries.ehr`:

- **Data model is a hierarchy owned by a user**: User → Tenant → Facility → Patient → VaccinationEvent, plus Clinicians, Groups (members are `GroupMember` entities on `group_members`, with FHIR's member period and inactive; a school class's are joined `SchoolEnrollment`s with the school fields), and ImmunizationRegistry (a remote IIS connection config, per user). Entities in `api/entities`, Spring Data repos in `api/repositories`, Envers auditing for history.
- **REST paths mirror that hierarchy** (`/tenants/{id}/facilities/{id}/patients/{id}/vaccinations/...`, `/registry/{id}/...`). Path constants live in `ControllerHelper`. Operations use FHIR-style `$` suffixes (`$random`, `$populate`, `$children`).
- **Authorization is path-based**: `api/security/AuthorizationPathFilter` parses each URL segment and verifies every id belongs to the current user (and to its parent), then stores resolved ids/tenant name as request attributes. When adding endpoints with new path segments, the filter must know about them. JWT handling is in `JwtUtils` / `AuthenticationTokenFilter`.
- **Tenant "flavors"** are encoded in the tenant name (e.g. a tenant named "SINGLENAME …"); both backend and UI key behavior off name substrings.
- **FHIR**: the app is both a FHIR **server** (HAPI `RestfulServer` servlets at `/fhir/R4/*` and `/fhir/R5/*`, registered in `FhirConfig`, providers in `fhir/server/r4|r5`, bypassing the path filter) and a FHIR **client** to registries (`fhir/client`, `EhrFhirClientFactory`). Entity ↔ FHIR conversion is in `logic/mapping/forR4|forR5` behind version-agnostic interfaces in `logic/mapping/interfaces`; most R4/R5 logic is duplicated per version, so changes usually need to be made in both.
- **HL7v2**: one printer per message on the abstract `logic/HL7printer` (shared MSH/PID/PD1/NK1 segments): `VxuPrinter`, `QbpPrinter` (converts a VXU), and `SchoolMessagePrinter` (a school class message per student: a Z22 VXU reporting no vaccination, with the grade in an OBX, after a roster prototype). `Hl7v2Controller` sends them over SOAP (Axis2) to the registry; feedback from registry responses is stored as `Feedback` with HL7 locations.
- Other logic: random data generation (`RandomGeneratorService`, javafaker), forecasting/recommendations (Synthea forecaster), bulk import (`BundleImportServiceR4/R5`), SMART Health Card links (`shlink`), subscriptions.

## New UI architecture (`ui/`)

`ui/README.md` is the detailed design doc — read it before non-trivial UI work. `ui/CLAUDE.md` also applies. Key points:

- **URL is the source of truth for context**: `/t/:tenantId/f/:facilityId/...`, read via `core/store/router.selectors.ts` (`paramsInheritanceStrategy: 'always'`). The top bar's tenant/facility dropdowns (`shared/layout/context-switcher`) only navigate; no "current selection" services.
- **NgRx** slices per entity in `core/store/<entity>/` (actions, reducer, effects, selectors) with uniform `CallState`. `Refresh` actions re-read using ids from the URL; `ContextEffects` handles cross-slice reactions. API services in `core/services` are stateless — ids are always explicit arguments.
- **Auth**: JWT from `POST /auth` kept in `localStorage`, sent by `authInterceptor`. `GET /auth/user` returns plain text (204 when not authenticated). 401s from `/registry/{id}/...` remote-IIS calls are not session expiry and are excluded from logout.
- **Forms** are config-driven (`shared/forms`): declare `FormCard[]`/`FormField`s with `FormType`, validators, `hl7Location`, and flavor overrides; `FormEngineService` builds the `FormGroup`. Reference: `features/patient/patient-form/patient-form.config.ts`. Clinician fields hold whole entities, not ids.
- **Tables** use `DataTableComponent` from `@cerbeor/sandbox-ui/ui` with flattened view rows (`DataRow`); row actions declared as data in `shared/components/record-tools/record-tools.config.ts`, rendered by the library's `RecordToolsComponent`.
- **Styling**: PrimeNG Aura preset (`styles/theme-preset.ts`), tokens in `src/styles/_theme.scss`. No `::ng-deep` — styles reaching into PrimeNG templates go in the `app` layer of `src/styles.scss`, scoped by host element.
- Date-only API values must go through `shared/util/date.ts#parseApiDate` (avoids off-by-one-day UTC parsing).
- Signals + Angular Forms pitfalls (FormControl state isn't a signal; `selectSignal` must be called in injection context) are documented in `ui/README.md` — follow the existing counter-signal pattern.
- **Testing**: harnesses in `ui/src/testing` (`fixtures.ts`, `store.harness.ts`, `effects.harness.ts`, `http.harness.ts`, `component.harness.ts`). Pattern new specs on the exemplars listed in `ui/README.md` (e.g. `core/store/facility/facility.effects.spec.ts`, `features/auth/login/login.component.spec.ts`).
