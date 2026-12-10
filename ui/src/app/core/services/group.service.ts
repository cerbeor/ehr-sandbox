import {HttpClient, HttpParams, HttpResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {map, Observable} from 'rxjs';
import {AcknowledgementObject, BulkImportStatus, EhrGroup, EhrPatient, Feedback, GroupMember, VaccinationEvent} from '../models';
import {ApiBase, JSON_HEADERS, TEXT_OPTIONS} from './api.base';

/**
 * The backend writes a patient in full once per response (EhrPatient's
 * @JsonIdentityInfo), then as its bare id: in a list of groups, a patient
 * in two groups is an object in the first one's patientList and a number in
 * the next. Puts the object back in place of each id it was seen with.
 */
export function resolvePatientReferences(groups: EhrGroup[]): EhrGroup[] {
  // As sent: a patient, or the id of one written earlier in the response.
  const listOf = (group: EhrGroup) => (group.patientList ?? []) as (EhrPatient | number)[];
  const seen = new Map<number, EhrPatient>();
  for (const group of groups) {
    for (const patient of listOf(group)) {
      if (typeof patient === 'object' && patient?.id !== undefined) seen.set(patient.id, patient);
    }
  }
  return groups.map((group) =>
    listOf(group).some((patient) => typeof patient === 'number')
      ? {
          ...group,
          patientList: listOf(group).map((patient) =>
            typeof patient === 'number' ? (seen.get(patient) ?? ({id: patient} as unknown as EhrPatient)) : patient,
          ),
        }
      : group,
  );
}

@Injectable({providedIn: 'root'})
export class GroupService extends ApiBase {
  private readonly http = inject(HttpClient);

  private groupsUrl(tenantId: number, facilityId: number, path = ''): string {
    return this.facilityUrl(tenantId, facilityId, `/groups${path}`);
  }

  readGroups(tenantId: number, facilityId: number): Observable<EhrGroup[]> {
    return this.http.get<EhrGroup[]>(this.groupsUrl(tenantId, facilityId), JSON_HEADERS).pipe(map(resolvePatientReferences));
  }

  getGroup(tenantId: number, facilityId: number, groupId: number): Observable<EhrGroup> {
    return this.http.get<EhrGroup>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}`),
      JSON_HEADERS,
    );
  }

  getGroupFromName(tenantId: number, facilityId: number, name: string): Observable<EhrGroup[]> {
    return this.http.get<EhrGroup[]>(this.groupsUrl(tenantId, facilityId), {
      ...JSON_HEADERS,
      params: new HttpParams().set('name', name),
    }).pipe(map(resolvePatientReferences));
  }

  getRandom(tenantId: number, facilityId: number): Observable<EhrGroup> {
    return this.http.get<EhrGroup>(this.groupsUrl(tenantId, facilityId, '/$random'), JSON_HEADERS);
  }

  postGroup(
    tenantId: number,
    facilityId: number,
    group: EhrGroup,
  ): Observable<HttpResponse<string>> {
    return this.http.post(this.groupsUrl(tenantId, facilityId), group, {
      ...TEXT_OPTIONS,
      observe: 'response',
    });
  }

  putGroup(tenantId: number, facilityId: number, group: EhrGroup): Observable<EhrGroup> {
    return this.http.put<EhrGroup>(this.groupsUrl(tenantId, facilityId), group, JSON_HEADERS);
  }

  refreshGroup(tenantId: number, facilityId: number, groupId: number): Observable<EhrGroup> {
    return this.http.get<EhrGroup>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$refresh`),
      JSON_HEADERS,
    );
  }

  addMember(
    tenantId: number,
    facilityId: number,
    groupId: number,
    patientId: string | number,
  ): Observable<EhrGroup> {
    return this.http.post<EhrGroup>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$add`),
      null,
      {...JSON_HEADERS, params: new HttpParams().set('patientId', patientId)},
    );
  }

  /**
   * Sets a member's membership fields (`…/groups/:g/$enrollment?patientId=`):
   * the period and, for a school class's student, the enrollment's; an empty
   * field is cleared. The group as saved.
   */
  putEnrollment(
    tenantId: number,
    facilityId: number,
    groupId: number,
    patientId: number,
    member: GroupMember,
  ): Observable<EhrGroup> {
    return this.http.put<EhrGroup>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$enrollment`),
      member,
      {...JSON_HEADERS, params: new HttpParams().set('patientId', patientId)},
    );
  }

  removeMember(
    tenantId: number,
    facilityId: number,
    groupId: number,
    patientId: number,
  ): Observable<EhrGroup> {
    return this.http.post<EhrGroup>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$remove`),
      null,
      {...JSON_HEADERS, params: new HttpParams().set('patientId', patientId)},
    );
  }

  getGroupBulkImportStatus(
    tenantId: number,
    facilityId: number,
    groupId: number,
  ): Observable<BulkImportStatus> {
    return this.http.get<BulkImportStatus>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$import-status`),
      JSON_HEADERS,
    );
  }

  groupBulkImportStatusForceRefresh(
    tenantId: number,
    facilityId: number,
    groupId: number,
  ): Observable<BulkImportStatus> {
    return this.http.get<BulkImportStatus>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$import-status-refresh`),
      JSON_HEADERS,
    );
  }

  groupBulkImportKickoff(
    tenantId: number,
    facilityId: number,
    groupId: number,
  ): Observable<BulkImportStatus> {
    return this.http.get<BulkImportStatus>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$import`),
      JSON_HEADERS,
    );
  }

  /**
   * Cancels the group's import while the IIS prepares the files (the backend
   * sends the export's DELETE): the status after, cancelled or, the IIS refusing, still going.
   */
  groupBulkImportCancel(
    tenantId: number,
    facilityId: number,
    groupId: number,
  ): Observable<BulkImportStatus> {
    return this.http.post<BulkImportStatus>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$import-cancel`),
      null,
      JSON_HEADERS,
    );
  }

  /**
   * The records in one file of a finished bulk import (the url its manifest
   * lists), read by the backend without saving them: patients, and the
   * immunizations of patients it matched to local ones, each with that local
   * patient's id as its patient. Read the Patient file first: reading it is
   * how the backend learns which remote patient is which local one.
   */
  getGroupBulkViewResult(
    tenantId: number,
    facilityId: number,
    groupId: number,
    url: string,
  ): Observable<(EhrPatient | VaccinationEvent)[]> {
    return this.http.post<(EhrPatient | VaccinationEvent)[]>(
      this.groupsUrl(tenantId, facilityId, `/${groupId}/$import-view-result`),
      url,
      JSON_HEADERS,
    );
  }

  /**
   * A student's school class message (`…/patients/:p/school-class-message?groupId=`):
   * the HL7v2 message the backend prints to report the student's class, as
   * text. One message per student.
   */
  getSchoolClassMessage(tenantId: number, facilityId: number, patientId: number, groupId: number): Observable<string> {
    return this.http.get(this.patientUrl(tenantId, facilityId, patientId, '/school-class-message'), {
      ...TEXT_OPTIONS,
      params: new HttpParams().set('groupId', groupId),
    });
  }

  /**
   * Sends a student's school class message, as typed, to the registry over
   * SOAP (`POST …/patients/:p/school-class-message?groupId=&registryId=`):
   * the IIS's acknowledgment, parsed and stored on the student as a VXU's.
   */
  postSchoolClassMessage(
    tenantId: number,
    facilityId: number,
    patientId: number,
    groupId: number,
    message: string,
    registryId?: number,
  ): Observable<AcknowledgementObject<Feedback>> {
    let params = new HttpParams().set('groupId', groupId);
    if (registryId && registryId > 0) params = params.set('registryId', registryId);
    return this.http.post<AcknowledgementObject<Feedback>>(
      this.patientUrl(tenantId, facilityId, patientId, '/school-class-message'),
      message,
      {...JSON_HEADERS, params},
    );
  }
}
