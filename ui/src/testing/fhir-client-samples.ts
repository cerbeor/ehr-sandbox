/**
 * Real answers of this EHR backend's FHIR send endpoints, recorded on
 * 2026-12-02 from a running backend (tenant 3, facility 3, patient 7, a
 * registry whose IIS was not running). Verbatim.
 */

/** `GET …/patients/7/resource` → 200, text/plain. */
export const PATIENT_RESOURCE = "{\n  \"resourceType\": \"Patient\",\n  \"meta\": {\n    \"tag\": [ {\n      \"system\": \"http://terminology.hl7.org/CodeSystem/v3-ObservationValue\",\n      \"code\": \"SUBSETTED\",\n      \"display\": \"Resource encoded in summary mode\"\n    } ]\n  },\n  \"name\": [ {\n    \"family\": \"Check\",\n    \"given\": [ \"Claude\" ]\n  } ],\n  \"telecom\": [ {\n    \"system\": \"email\"\n  } ],\n  \"gender\": \"female\",\n  \"birthDate\": \"2020-01-01\",\n  \"managingOrganization\": {\n    \"identifier\": {\n      \"system\": \"ehr-sandbox/facility\",\n      \"value\": \"3\"\n    }\n  }\n}";

/** `GET …/patients/7/ips` → 500 text/plain, for a patient without an MRN, before the backend fix. Kept as a realistic failure. */
export const IPS_WITHOUT_MRN_ERROR = "Cannot invoke \"org.immregistries.ehr.api.entities.embedabbles.EhrIdentifier.toR5()\" because the return value of \"org.immregistries.ehr.api.entities.EhrPatient.getMrnEhrIdentifier()\" is null";

/**
 * `PUT …/patients/7/fhir-client?registryId=3` with the resource above, IIS down → 500 text/plain,
 * before the commons-lang3 fix (the real error now comes through, as in READ_IIS_DOWN_ERROR).
 */
export const SEND_IIS_DOWN_ERROR = "HAPI-2330: null";

/** `POST …/patients/7/fhir-client?registryId=3` with `{ "broken": ` → 500 text/plain. */
export const SEND_BROKEN_BODY_ERROR = "HAPI-1861: Failed to parse JSON encoded FHIR content: Unexpected end-of-input within/between Object entries\n at [line: 1, column: 13]";

/** `GET /tenants/3/fhir-client/Patient/1?registryId=3`, IIS down → 500 text/plain. */
export const READ_IIS_DOWN_ERROR = "HAPI-1361: Failed to parse response from server when performing GET to URL http://localhost:8080/iis/fhir/claude-check/Patient/1 - org.apache.http.conn.HttpHostConnectException: Connect to localhost:8080 [localhost/127.0.0.1, localhost/0:0:0:0:0:0:0:1] failed: Connection refused";

/** `GET …/patients/7/qbp` → 200 text/plain: the HL7v2 QBP, segments separated by carriage returns. */
export const QBP_MESSAGE = "MSH|^~\\&|EHR Sandbox v1.2.3-SNAPSHOT-7|3|||20261202044648-0500||QBP^Q11^QBP_Q11|1796248008267.9|P|2.5.1|||ER|AL|||||Z34^CDCPHINVS|\nQPD|Z34^Request Immunization History^CDCPHINVS|1796248008267.9|7^^^EHR^MR|Check^Claude^^^^^|^^^^^^M|20200101|F||^NET^X.400^|||||\nRCP|I|20^RD&Records&HL70126|\n";

/** `GET …/patients/7/bundle` (and `…/vaccinations/607/bundle`) → 500 text/plain, before the commons-lang3 fix. */
export const EXPORT_BUNDLE_ERROR = "HAPI-2330: null";

/** `POST …/patients/7/qbp/fhir?registryId=3`, IIS down → 500 text/plain. */
export const FHIR_MESSAGING_SOAP_ERROR = "SOAP Error: Connect to localhost:8080 [localhost/127.0.0.1, localhost/0:0:0:0:0:0:0:1] failed: Connection refused";

/**
 * `POST …/facilities/3/$qrCode` with any resource → 500 text/plain, before the
 * backend's raw-DEFLATE fix (jjwt could not inflate the card it had just made).
 * Kept as a realistic failure.
 */
export const QR_CODE_DECOMPRESSION_ERROR = "Decompression failed. Cause: incorrect header check";

/** `POST …/facilities/3/$qrCode` with `{ "broken": ` → 500 text/plain. */
export const QR_CODE_BROKEN_BODY_ERROR = "java.io.EOFException: End of input at line 1 column 13 path $.broken";
