/**
 * Real answers of this EHR's FHIR server, recorded on 2026-12-02 from a
 * running backend (facility 3) with the headers the FHIR page sends. Bodies
 * are verbatim except the CapabilityStatement, trimmed to its resource types.
 */

/** `GET /ehr/fhir/R4/{facility}/metadata`, trimmed. */
export const R4_CAPABILITY_STATEMENT = {
  "resourceType": "CapabilityStatement",
  "status": "active",
  "fhirVersion": "4.0.1",
  "kind": "instance",
  "rest": [
    {
      "mode": "server",
      "resource": [
        {
          "type": "Group"
        },
        {
          "type": "Immunization"
        },
        {
          "type": "ImmunizationRecommendation"
        },
        {
          "type": "OperationDefinition"
        },
        {
          "type": "OperationOutcome"
        },
        {
          "type": "Patient"
        }
      ]
    }
  ]
};

/** `POST /ehr/fhir/R4/{facility}/Patient` with the body `{ "broken": ` → 400. */
export const R4_BROKEN_BODY_OUTCOME = "{\"resourceType\":\"OperationOutcome\",\"text\":{\"status\":\"generated\",\"div\":\"<div xmlns=\\\"http://www.w3.org/1999/xhtml\\\"><h1>Operation Outcome</h1><table border=\\\"0\\\"><tr><td style=\\\"font-weight: bold;\\\">ERROR</td><td>[]</td><td>HAPI-0450: Failed to parse request body as JSON resource. Error was: HAPI-1861: Failed to parse JSON encoded FHIR content: Unexpected end-of-input within/between Object entries at [line: 1, column: 13]</td></tr></table></div>\"},\"issue\":[{\"severity\":\"error\",\"code\":\"processing\",\"diagnostics\":\"HAPI-0450: Failed to parse request body as JSON resource. Error was: HAPI-1861: Failed to parse JSON encoded FHIR content: Unexpected end-of-input within/between Object entries\\n at [line: 1, column: 13]\"}]}";

/** `GET /ehr/fhir/R4/{facility}/NotAType/1` → 404. */
export const R4_UNKNOWN_TYPE_OUTCOME = "{\"resourceType\":\"OperationOutcome\",\"text\":{\"status\":\"generated\",\"div\":\"<div xmlns=\\\"http://www.w3.org/1999/xhtml\\\"><h1>Operation Outcome</h1><table border=\\\"0\\\"><tr><td style=\\\"font-weight: bold;\\\">ERROR</td><td>[]</td><td>HAPI-0302: Unknown resource type 'NotAType' - Server knows how to handle: [Group, Immunization, ImmunizationRecommendation, OperationOutcome, Patient]</td></tr></table></div>\"},\"issue\":[{\"severity\":\"error\",\"code\":\"processing\",\"diagnostics\":\"HAPI-0302: Unknown resource type 'NotAType' - Server knows how to handle: [Group, Immunization, ImmunizationRecommendation, OperationOutcome, Patient]\"}]}";

/**
 * `GET /ehr/fhir/R5/{facility}/Patient/{id}` → 200 with this truncated body,
 * before the commons-lang3 fix: the R5 server failed while writing JSON, and
 * through the dev proxy the response then never ended. Kept as a realistic failure.
 */
export const R5_TRUNCATED_READ = "{\"resourceType\":\"Patient\"{\"resourceType\":\"OperationOutcome\"";
