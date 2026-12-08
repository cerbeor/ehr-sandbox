import {HttpClient, HttpParams, HttpResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Observable} from 'rxjs';
import {AcknowledgementObject, BulkImportStatus, EhrGroup, EhrPatient, Feedback, GroupMember, VaccinationEvent} from '../models';
import {ApiBase, JSON_HEADERS, TEXT_OPTIONS} from './api.base';

@Injectable({providedIn: 'root'})
export class GroupService extends ApiBase {
  private readonly http = inject(HttpClient);

  private groupsUrl(tenantId: number, facilityId: number, path = ''): string {
    return this.facilityUrl(tenantId, facilityId, `/groups${path}`);
  }

  readGroups(tenantId: number, facilityId: number): Observable<EhrGroup[]> {
    return this.http.get<EhrGroup[]>(this.groupsUrl(tenantId, facilityId), JSON_HEADERS);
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
    });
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
