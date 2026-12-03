import {Component} from '@angular/core';
import {renderComponent} from '../../../testing';
import {FormFooterComponent} from './form-footer.component';

/** Host that projects save actions, as the real forms do. */
@Component({
  standalone: true,
  imports: [FormFooterComponent],
  template: `
    <app-form-footer [allowLift]="lift">
      <ng-container actions>
        <button type="button">Save</button>
      </ng-container>
    </app-form-footer>
  `,
})
class HostComponent {
  lift = true;
}

describe('FormFooterComponent', () => {
  it('offers the form-wide options beside the projected actions', async () => {
    const h = await renderComponent(HostComponent);

    expect(h.query('p-toggleswitch')).not.toBeNull();
    // Fill random moved to the entity form's tab row.
    expect(h.queryAll<HTMLElement>('button').some((b) => b.textContent?.includes('Fill random')))
      .toBeFalse();
    expect(h.queryAll<HTMLElement>('button').some((b) => b.textContent?.includes('Save')))
      .toBeTrue();
  });

  it('hides the lift toggle when the form opts out', async () => {
    const h = await renderComponent(HostComponent, {inputs: {}});
    h.component.lift = false;
    h.detectChanges();

    expect(h.query('p-toggleswitch')).toBeNull();
  });

  it('keeps the projected actions when the option is hidden', async () => {
    const h = await renderComponent(HostComponent);
    h.component.lift = false;
    h.detectChanges();

    expect(h.queryAll<HTMLElement>('button').some((b) => b.textContent?.includes('Save')))
      .toBeTrue();
  });
});

describe('FormFooterComponent stickiness', () => {
  it('is positioned sticky so it stays visible while the form scrolls', async () => {
    const h = await renderComponent(HostComponent);

    const footer = h.query<HTMLElement>('.form-footer');
    expect(getComputedStyle(footer!).position).toBe('sticky');
    // Opaque, so scrolling content does not show through.
    expect(getComputedStyle(footer!).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
  });
});

/** Host that offers the populate option, as the facility and patient forms do. */
@Component({
  standalone: true,
  imports: [FormFooterComponent],
  template: `
    <app-form-footer [populateLabel]="label" [(populate)]="populate">
      <ng-container actions>
        <button type="submit">Create</button>
      </ng-container>
    </app-form-footer>
  `,
})
class PopulateHostComponent {
  label: string | undefined = 'Populate with random patients';
  populate = false;
}

describe('FormFooterComponent populate option', () => {
  it('shows the labelled checkbox right before the save actions', async () => {
    const h = await renderComponent(PopulateHostComponent);

    const option = h.query<HTMLElement>('p-checkbox')?.closest('.option');
    expect(option?.textContent).toContain('Populate with random patients');
    const create = h.queryAll<HTMLElement>('button').find((b) => b.textContent?.includes('Create'));
    expect(option!.compareDocumentPosition(create!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('binds the checkbox two-way to the host', async () => {
    const h = await renderComponent(PopulateHostComponent);

    h.query<HTMLInputElement>('p-checkbox input')!.click();
    h.detectChanges();

    expect(h.component.populate).toBeTrue();
  });

  it('offers no populate option without a label', async () => {
    const h = await renderComponent(PopulateHostComponent);
    h.component.label = undefined;
    h.detectChanges();

    expect(h.query('p-checkbox')).toBeNull();
  });
});
