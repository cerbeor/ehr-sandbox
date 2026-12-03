import {MessageService} from 'primeng/api';
import {of, Subject, throwError} from 'rxjs';
import {aGroup, aHumanName, anIdentifier, aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds} from '../../../../testing';
import {EhrPatient} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {PatientService} from '../../../core/services/patient.service';
import {GroupActions} from '../../../core/store/group/group.actions';
import {GroupPickerComponent} from './group-picker.component';

describe('GroupPickerComponent', () => {
  const ada = aPatient({
    id: 31,
    names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})],
    identifiers: [anIdentifier({value: 'MRN-31'})],
    birthDate: undefined,
  });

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
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {groupId: 3},
    });
    toast = spyOn(h.fixture.debugElement.injector.get(MessageService), 'add');
  });

  it("lists the facility's patients once they load", () => {
    expect(h.component.loading()).toBeTrue();
    patients$.next([ada]);
    expect(h.component.loading()).toBeFalse();
    expect(h.component.rows().map((r) => [r.mrn, r.name, r.birthDate])).toEqual([['MRN-31', 'Ada Lovelace', '']]);
  });

  it('stops loading when the patients cannot be read', () => {
    patients$.error(new Error('Down'));
    expect(h.component.loading()).toBeFalse();
  });

  it('adds a picked patient to the group, from the button or the row', () => {
    const updated = aGroup({id: 3, patientList: [ada]});
    groupService.addMember.and.returnValue(of(updated));
    patients$.next([ada]);
    const dispatches = recordDispatches(h.store);
    let added = 0;
    h.component.added.subscribe(() => (added += 1));

    h.component.select(h.component.rows()[0]);

    expect(groupService.addMember).toHaveBeenCalledWith(1, 2, 3, 31);
    expect(dispatches.actions).toEqual([GroupActions.loadGroupSuccess({group: updated})]);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Patient added to group'}));
    expect(added).toBe(1);
  });

  it('reports a failed add and stays open', () => {
    groupService.addMember.and.returnValue(throwError(() => new Error('Already a member')));
    patients$.next([ada]);
    let added = 0;
    h.component.added.subscribe(() => (added += 1));

    h.component.add(h.component.rows()[0]);

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({summary: 'Add failed', detail: 'Already a member'}));
    expect(added).toBe(0);
  });
});
