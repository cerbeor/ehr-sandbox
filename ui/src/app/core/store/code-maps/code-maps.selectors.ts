import {codeSystemOptions, visibleCodeBaseMap} from '@cerbeor/sandbox-ui/fhir';
import {createFeatureSelector, createSelector} from '@ngrx/store';
import {getError, isLoading} from '../call-state';
import {flavorInName} from '../tenant/tenant-flavors';
import {selectCurrentTenant} from '../tenant/tenant.selectors';
import {codeMapsFeatureKey, CodeMapsState} from './code-maps.reducer';

export const selectCodeMapsState = createFeatureSelector<CodeMapsState>(codeMapsFeatureKey);

export const selectCodeBaseMap = createSelector(selectCodeMapsState, (s) => s.codeBaseMap);
export const selectIdentifierTypeCodeSystem = createSelector(
  selectCodeMapsState,
  (s) => s.identifierTypeCodeSystem,
);
export const selectQualificationCodeSystem = createSelector(
  selectCodeMapsState,
  (s) => s.qualificationCodeSystem,
);
export const selectCodeMapsLoading = createSelector(selectCodeMapsState, (s) =>
  isLoading(s.callState),
);
export const selectCodeMapsError = createSelector(selectCodeMapsState, (s) =>
  getError(s.callState),
);
export const selectCodeMapsLoaded = createSelector(
  selectCodeMapsState,
  (s) => s.callState === 'loaded',
);

/**
 * Deprecated codes stay visible only for the PAINPERDU flavor (its key; the
 * backend's enum is named PAIN_PERDU, which the old UI matched by mistake).
 */
export const selectIncludeDeprecatedCodes = createSelector(selectCurrentTenant, (tenant) =>
  flavorInName(tenant?.nameDisplay, 'PAINPERDU'),
);

/** The codemaps as the current tenant should see them. */
export const selectVisibleCodeBaseMap = createSelector(
  selectCodeBaseMap,
  selectIncludeDeprecatedCodes,
  visibleCodeBaseMap,
);

/** Factory selector for a single code set, e.g. 'VACCINATION_CVX_CODE'. */
export const selectCodeSet = (label: string | undefined) =>
  createSelector(selectVisibleCodeBaseMap, (codeBaseMap) =>
    label ? codeBaseMap[label] : undefined,
  );

/** Factory selector resolving one code within a set. */
export const selectCode = (label: string | undefined, value: string | undefined) =>
  createSelector(selectCodeSet(label), (codeSet) =>
    value ? codeSet?.[value] : undefined,
  );

/** Identifier types (HL7 table 0203), used by identifier forms. */
export const selectIdentifierTypeOptions = createSelector(
  selectIdentifierTypeCodeSystem,
  codeSystemOptions,
);

/** Clinician qualifications (HL7 table 0360). */
export const selectQualificationOptions = createSelector(
  selectQualificationCodeSystem,
  codeSystemOptions,
);

/** A code set as an array, ready for p-select / p-autocomplete options. */
export const selectCodeSetOptions = (label: string | undefined) =>
  createSelector(selectCodeSet(label), (codeSet) => Object.values(codeSet ?? {}));
