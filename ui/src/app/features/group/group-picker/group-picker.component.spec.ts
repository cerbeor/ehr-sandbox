import {MessageService} from 'primeng/api';
import {of, Subject, throwError} from 'rxjs';
import {
  aGroup,
  aHumanName,
  anIdentifier,
  aPatient,
  ComponentHarness,
  recordDispatches,
  renderComponent,
  resetFixtureIds,
  setSelector,
} from '../../../../testing';
import {EhrGroup, EhrPatient} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {PatientService} from '../../../core/services/patient.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {adapter as groupAdapter, initialState as groupInitial} from '../../../core/store/group/group.reducer';
import {selectAllGroups} from '../../../core/store/group/group.selectors';
import {GroupPickerComponent} from './group-picker.component';

describe('GroupPickerComponent', () => {
  const ada = aPatient({
    id: 31,
    names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})],
    identifiers: [anIdentifier({type: 'SS', value: '123'}), anIdentifier({type: 'MR', value: 'MRN-31'})],
    birthDate: undefined,
  });
  const grace = aPatient({
    id: 32,
    names: [aHumanName({nameFirst: 'Grace', nameLast: 'Hopper'})],
    identifiers: [],
    // As the API sends it: a date-only string.
    birthDate: '1990-01-01' as unknown as Date,
  });
  const group = aGroup({id: 3, name: 'Flu cohort', patientList: [grace]});

  let groupService: jasmine.SpyObj<GroupService>;
  let patients$: Subject<EhrPatient[]>;
  let h: ComponentHarness<GroupPickerComponent>;
  let toast: jasmine.Spy;

  beforeEach(async () => {
    resetFixtureIds();
    patients$ = new Subject<EhrPatient[]>();
    groupService = jasmine.createSpyObj<GroupService>('GroupService', ['addMember']);
    const patientService = jasmine.createSpyObj<PatientService>('PatientService', ['readPatients']);
    patientService.readPatients.and.returnValue(patients$);
    h = await renderComponent(GroupPickerComponent, {
      providers: [
        {provide: GroupService, useValue: groupService},
        {provide: PatientService, useValue: patientService},
      ],
      state: {route: {tenantId: 1, facilityId: 2}, group: groupAdapter.setAll([group], groupInitial)},
      inputs: {groupId: 3},
    });
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  });

  function buttons(rowName: string): string[] {
    return h
      .queryAll<HTMLButtonElement>('tbody tr')
      .filter((tr) => tr.textContent?.includes(rowName))
      .flatMap((tr) => [...tr.querySelectorAll('p-button button')] as HTMLButtonElement[])
      .map((b) => `${b.getAttribute('aria-label')}${b.disabled ? ' (off)' : ''}`);
  }

  function load(): void {
    patients$.next([ada, grace]);
    h.detectChanges();
  }

  it("lists the facility's patients once they load, marking the members", () => {
    expect(h.component.loading()).toBeTrue();
    load();
    expect(h.component.loading()).toBeFalse();
    expect(h.component.rows().map((r) => [r.mrn, r.name, r.birthDate, r.member])).toEqual([
      ['MRN-31', 'Ada Lovelace', '', false],
      // 1990-01-01 as that local day, not the day before.
      ['', 'Grace Hopper', new Date(1990, 0, 1).toLocaleDateString(), true],
    ]);
  });

  it('offers Add to a non-member, and to a member only a disabled Add plus Force add', () => {
    load();
    expect(buttons('Ada Lovelace')).toEqual(['Add Ada Lovelace']);
    expect(buttons('Grace Hopper')).toEqual(['Add Grace Hopper (off)', 'Force add Grace Hopper']);
    expect(h.text('.picker-count')).toBe('1 member');
  });

  it('stops loading when the patients cannot be read', () => {
    patients$.error(new Error('Down'));
    expect(h.component.loading()).toBeFalse();
  });

  it('adds several patients without closing, each one stored as the backend answers', () => {
    const afterAda = aGroup({id: 3, patientList: [grace, ada]});
    groupService.addMember.and.returnValue(of(afterAda));
    load();
    const dispatches = recordDispatches(h.store);
    const added: EhrGroup[] = [];
    let closed = 0;
    h.component.added.subscribe((g) => added.push(g));
    h.component.closed.subscribe(() => (closed += 1));

    h.component.add(h.component.rows()[0]);

    expect(groupService.addMember).toHaveBeenCalledWith(1, 2, 3, 31);
    expect(dispatches.actions).toEqual([GroupActions.loadGroupSuccess({group: afterAda})]);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Patient added to group', detail: 'Ada Lovelace'}));
    expect(added).toEqual([afterAda]);
    expect(closed).toBe(0);

    // The store now has Ada in the group: her Add turns off.
    setSelector(h.store, selectAllGroups, [afterAda]);
    h.detectChanges();
    expect(buttons('Ada Lovelace')).toEqual(['Add Ada Lovelace (off)', 'Force add Ada Lovelace']);
    expect(h.text('.picker-count')).toBe('2 members, 1 added here');
  });

  it('does not send a plain Add for a member', () => {
    load();
    h.component.add(h.component.rows()[1]);
    expect(groupService.addMember).not.toHaveBeenCalled();
  });

  it("force-sends a member's add request, for testing", () => {
    groupService.addMember.and.returnValue(of(group));
    load();

    h.component.add(h.component.rows()[1], true);

    expect(groupService.addMember).toHaveBeenCalledWith(1, 2, 3, 32);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Add request sent'}));
    // Nobody new: not counted as added.
    expect(h.component.addedCount()).toBe(0);
  });

  it('ignores a second click while the request is on its way', () => {
    const pending = new Subject<EhrGroup>();
    groupService.addMember.and.returnValue(pending);
    load();
    const row = h.component.rows()[0];

    h.component.add(row);
    h.component.add(row);

    expect(groupService.addMember).toHaveBeenCalledTimes(1);
    expect(h.component.isSending(31)).toBeTrue();
    pending.next(aGroup({id: 3, patientList: [grace, ada]}));
    expect(h.component.isSending(31)).toBeFalse();
  });

  it("reports a failed add with the backend's reason and stays open", () => {
    groupService.addMember.and.returnValue(throwError(() => ({error: 'Patient not in facility', message: 'Http failure 500'})));
    load();
    let added = 0;
    h.component.added.subscribe(() => (added += 1));

    h.component.add(h.component.rows()[0]);

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Add failed', detail: 'Patient not in facility'}));
    expect(added).toBe(0);
    expect(h.component.isSending(31)).toBeFalse();
  });

  describe('when the IIS does not know the patient', () => {
    const REASON = 'HTTP 400 : Patient with identifier bd1ad37d-f14a-2d7c-23bc-81c0994bbad6 is unknown';

    beforeEach(() => {
      setSelector(h.store, selectAllGroups, [{...group, immunizationRegistry: {id: 4} as never}]);
      groupService.addMember.and.returnValue(throwError(() => ({error: REASON, message: 'Http failure 500'})));
      load();
      h.component.add(h.component.rows()[0]);
      h.detectChanges();
    });

    it("offers to send the patient to the group's IIS instead of an error toast", () => {
      expect(h.component.unknown()).toEqual({tenantId: 1, facilityId: 2, patientId: 31, name: 'Ada Lovelace', reason: REASON});
      expect(h.component.registryId()).toBe(4);
      expect(toast).not.toHaveBeenCalled();
      expect(document.querySelector('app-unknown-patient')).not.toBeNull();
    });

    it('adds the patient again once asked, and closes the offer', () => {
      const afterAda = aGroup({id: 3, patientList: [grace, ada]});
      groupService.addMember.and.returnValue(of(afterAda));

      h.component.retryUnknown();

      expect(groupService.addMember).toHaveBeenCalledTimes(2);
      expect(groupService.addMember.calls.mostRecent().args).toEqual([1, 2, 3, 31]);
      expect(h.component.unknown()).toBeNull();
    });
  });

  it('closes on Done', () => {
    let closed = 0;
    h.component.closed.subscribe(() => (closed += 1));
    h.queryAll<HTMLButtonElement>('.picker-footer button').find((b) => b.textContent?.includes('Done'))!.click();
    expect(closed).toBe(1);
  });
});
