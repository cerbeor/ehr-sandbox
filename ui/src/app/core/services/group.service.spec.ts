import {firstValueFrom} from 'rxjs';
import {aGroup, aPatient, createHttpHarness, HttpHarness, resetFixtureIds} from '../../../testing';
import {GroupService, resolvePatientReferences} from './group.service';

describe('GroupService', () => {
  let h: HttpHarness<GroupService>;
  const base = '/ehr/tenants/1/facilities/2/groups';

  beforeEach(() => {
    resetFixtureIds();
    h = createHttpHarness(GroupService);
  });

  afterEach(() => h.verify());

  it("reads a facility's groups, one group, and groups by name", async () => {
    const groups = [aGroup({id: 3})];
    const all = firstValueFrom(h.service.readGroups(1, 2));
    h.expectOne('GET', base).flush(groups);
    expect(await all).toEqual(groups);

    const one = firstValueFrom(h.service.getGroup(1, 2, 3));
    h.expectOne('GET', `${base}/3`).flush(groups[0]);
    expect(await one).toEqual(groups[0]);

    const byName = firstValueFrom(h.service.getGroupFromName(1, 2, 'Flu'));
    h.expectOne('GET', `${base}?name=Flu`).flush(groups);
    expect(await byName).toEqual(groups);
  });

  it("sets a member's enrollment, and answers the group as saved", async () => {
    const saved = firstValueFrom(h.service.putEnrollment(1, 2, 3, 8, {periodStart: '2026-09-01', exitReason: '01908'}));
    const req = h.expectOne('PUT', `${base}/3/$enrollment?patientId=8`);
    expect(req.request.body).toEqual({periodStart: '2026-09-01', exitReason: '01908'});
    req.flush({id: 3, name: 'Grade 3 A'});
    expect((await saved).name).toBe('Grade 3 A');
  });

  it("reads a student's school class message as text", async () => {
    const message = firstValueFrom(h.service.getSchoolClassMessage(1, 2, 8, 3));
    const req = h.expectOne('GET', '/ehr/tenants/1/facilities/2/patients/8/school-class-message?groupId=3');
    expect(req.request.responseType).toBe('text');
    req.flush('MSH|^~\\&|EHR');
    expect(await message).toBe('MSH|^~\\&|EHR');
  });

  it("sends a student's school class message to the picked registry", async () => {
    const url = '/ehr/tenants/1/facilities/2/patients/8/school-class-message';
    const ack = firstValueFrom(h.service.postSchoolClassMessage(1, 2, 8, 3, 'MSH|message', 4));
    const req = h.expectOne('POST', `${url}?groupId=3&registryId=4`);
    expect(req.request.body).toBe('MSH|message');
    req.flush({rawResult: 'MSA|AA'});
    expect((await ack).rawResult).toBe('MSA|AA');

    void firstValueFrom(h.service.postSchoolClassMessage(1, 2, 8, 3, 'MSH|message'));
    h.expectOne('POST', `${url}?groupId=3`).flush({});
  });

  it('asks for a random group', async () => {
    const result = firstValueFrom(h.service.getRandom(1, 2));
    h.expectOne('GET', `${base}/$random`).flush(aGroup({id: 4}));
    expect((await result).id).toBe(4);
  });

  it('posts a new group and answers its id as text', async () => {
    const group = aGroup({id: undefined});
    const result = firstValueFrom(h.service.postGroup(1, 2, group));
    const req = h.expectOne('POST', base);
    expect(req.request.body).toEqual(group);
    req.flush('7');
    expect((await result).body).toBe('7');
  });

  it('puts an edited group to the collection url', async () => {
    const group = aGroup({id: 3});
    const result = firstValueFrom(h.service.putGroup(1, 2, group));
    const req = h.expectOne('PUT', base);
    expect(req.request.body).toEqual(group);
    req.flush(group);
    expect(await result).toEqual(group);
  });

  it('refreshes a group from the IIS, and adds or removes a member', async () => {
    const group = aGroup({id: 3});
    const refreshed = firstValueFrom(h.service.refreshGroup(1, 2, 3));
    h.expectOne('GET', `${base}/3/$refresh`).flush(group);
    expect(await refreshed).toEqual(group);

    const added = firstValueFrom(h.service.addMember(1, 2, 3, 9));
    h.expectOne('POST', `${base}/3/$add?patientId=9`).flush(group);
    expect(await added).toEqual(group);

    const removed = firstValueFrom(h.service.removeMember(1, 2, 3, 9));
    h.expectOne('POST', `${base}/3/$remove?patientId=9`).flush(group);
    expect(await removed).toEqual(group);
  });

  it('drives a bulk import', async () => {
    const status = {status: 'in-progress'};
    const kickoff = firstValueFrom(h.service.groupBulkImportKickoff(1, 2, 3));
    h.expectOne('GET', `${base}/3/$import`).flush(status);
    expect(await kickoff).toEqual(status);

    const read = firstValueFrom(h.service.getGroupBulkImportStatus(1, 2, 3));
    h.expectOne('GET', `${base}/3/$import-status`).flush(status);
    expect(await read).toEqual(status);

    const forced = firstValueFrom(h.service.groupBulkImportStatusForceRefresh(1, 2, 3));
    h.expectOne('GET', `${base}/3/$import-status-refresh`).flush(status);
    expect(await forced).toEqual(status);

    const cancel = firstValueFrom(h.service.groupBulkImportCancel(1, 2, 3));
    h.expectOne('POST', `${base}/3/$import-cancel`).flush({status: 'cancelled'});
    expect(await cancel).toEqual({status: 'cancelled'});

    const view = firstValueFrom(h.service.getGroupBulkViewResult(1, 2, 3, '{}'));
    const req = h.expectOne('POST', `${base}/3/$import-view-result`);
    expect(req.request.body).toBe('{}');
    req.flush([]);
    expect(await view).toEqual([]);
  });

  it('puts back the patients the backend writes as bare ids after their first time in a list', async () => {
    const grace = aPatient({id: 9});

    const read = firstValueFrom(h.service.readGroups(1, 2));
    h.expectOne('GET', base).flush([
      {id: 1, patientList: [grace]},
      {id: 2, patientList: [9, 12]},
    ]);
    const groups = await read;

    expect(groups[0].patientList).toEqual([grace]);
    expect(groups[1].patientList).toEqual([grace, jasmine.objectContaining({id: 12})]);
  });

  it('leaves lists with only whole patients as they are', () => {
    const groups = [aGroup({id: 1, patientList: [aPatient({id: 3})]}), aGroup({id: 2})];
    expect(resolvePatientReferences(groups)[0]).toBe(groups[0]);
    expect(resolvePatientReferences(groups)[1]).toBe(groups[1]);
  });
});
