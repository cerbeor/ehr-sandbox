import {of, throwError} from 'rxjs';
import {aFeedback, renderComponent} from '../../../../testing';
import {FeedbackService} from '../../../core/services';
import {IssuesBadgeComponent} from './issues-badge.component';
import {IssuesDialogComponent} from './issues-dialog.component';

describe('IssuesBadgeComponent', () => {
  it('is a button that asks for the issues without selecting the row under it', async () => {
    const h = await renderComponent(IssuesBadgeComponent, {inputs: {count: 2}});
    let opened = 0;
    h.component.open.subscribe(() => opened++);
    const rowClick = jasmine.createSpy('row click');
    h.fixture.nativeElement.addEventListener('click', rowClick);

    h.click('button.issues-badge');

    expect(opened).toBe(1);
    expect(rowClick).not.toHaveBeenCalled();
    expect(h.query('button.issues-badge')?.getAttribute('aria-label')).toBe('Show the 2 issues');
  });

  it('is a dash without issues', async () => {
    const h = await renderComponent(IssuesBadgeComponent, {inputs: {count: 0}});

    expect(h.query('button')).toBeNull();
    expect(h.text('.muted')).toBe('—');
  });
});

describe('IssuesDialogComponent', () => {
  let feedbackService: jasmine.SpyObj<FeedbackService>;

  beforeEach(() => {
    feedbackService = jasmine.createSpyObj<FeedbackService>('FeedbackService', [
      'readPatientFeedback',
      'readVaccinationFeedback',
    ]);
  });

  async function render(target: object | null) {
    return renderComponent(IssuesDialogComponent, {
      inputs: {target},
      state: {route: {tenantId: 2, facilityId: 4}},
      providers: [{provide: FeedbackService, useValue: feedbackService}],
    });
  }

  it("reads a patient's issues in the facility of the url", async () => {
    const issues = [aFeedback({id: 1, content: 'Birth date is required'})];
    feedbackService.readPatientFeedback.and.returnValue(of(issues));

    const h = await render({label: 'Ada Lovelace', patientId: 7});

    expect(feedbackService.readPatientFeedback).toHaveBeenCalledWith(2, 4, 7);
    expect(h.component.feedbacks()).toEqual(issues);
    expect(document.body.textContent).toContain('Issues — Ada Lovelace');
    expect(document.body.textContent).toContain('Birth date is required');
  });

  it("reads an immunization's issues", async () => {
    feedbackService.readVaccinationFeedback.and.returnValue(of([]));

    await render({label: 'Immunization CVX 140', vaccinationId: 11});

    expect(feedbackService.readVaccinationFeedback).toHaveBeenCalledWith(2, 4, 11);
    expect(feedbackService.readPatientFeedback).not.toHaveBeenCalled();
  });

  it('says so when they cannot be loaded', async () => {
    feedbackService.readPatientFeedback.and.returnValue(throwError(() => new Error('offline')));

    const h = await render({label: 'Ada', patientId: 7});

    expect(h.component.error()).toBe('The issues could not be loaded: offline');
  });

  it('reads nothing while closed', async () => {
    await render(null);

    expect(feedbackService.readPatientFeedback).not.toHaveBeenCalled();
  });
});
