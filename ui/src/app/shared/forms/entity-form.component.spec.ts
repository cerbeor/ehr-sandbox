import {Component, signal} from '@angular/core';
import {FormArray, FormControl, FormGroup} from '@angular/forms';
import {renderComponent} from '../../../testing';
import {FormConfig, FormType} from './form-config';
import {EntityFormComponent} from './entity-form.component';

const CONFIG = [
  {title: 'Identity', fields: [{type: FormType.text, title: 'Name', attributeName: 'name'}]},
] as unknown as FormConfig<never>;

@Component({
  standalone: true,
  imports: [EntityFormComponent],
  template: `
    <div style="width: 900px">
      <app-entity-form [config]="config" [form]="form" [allowRandom]="random()" (fillRandom)="filled = filled + 1" />
    </div>
  `,
})
class HostComponent {
  readonly config = CONFIG;
  readonly form = new FormGroup({name: new FormControl('')});
  readonly random = signal(true);
  filled = 0;
}

describe('EntityFormComponent fill random', () => {
  // Exact vertical centring depends on PrimeNG's theme, which unit tests do not load:
  // it was checked in the running app. Here: right end of the tab row, on that row.
  it('sits at the right end of the Form / JSON tab row', async () => {
    const h = await renderComponent(HostComponent);
    await h.fixture.whenStable();
    h.detectChanges();

    const button = h.query<HTMLElement>('.fill-random button')!.getBoundingClientRect();
    const tab = h.query<HTMLElement>('p-tab')!.getBoundingClientRect();
    const tabList = h.query<HTMLElement>('p-tablist')!.getBoundingClientRect();

    expect(Math.abs(button.right - tabList.right)).withContext('right edges').toBeLessThan(1);
    expect(button.top).withContext('on the tab row').toBeLessThan(tab.bottom);
    expect(button.bottom).withContext('on the tab row').toBeGreaterThan(tab.top);
    expect(button.left).withContext('clear of the tabs').toBeGreaterThan(tab.right);
  });

  it('emits fillRandom when clicked', async () => {
    const h = await renderComponent(HostComponent);

    h.query<HTMLButtonElement>('.fill-random button')!.click();

    expect(h.component.filled).toBe(1);
  });

  it('is not offered unless the host asks for it', async () => {
    const h = await renderComponent(HostComponent);
    h.component.random.set(false);
    h.detectChanges();

    expect(h.query('.fill-random')).toBeNull();
  });
});

describe('EntityFormComponent card widths', () => {
  @Component({
    standalone: true,
    imports: [EntityFormComponent],
    template: `<app-entity-form [config]="config" [form]="form" />`,
  })
  class WideHostComponent {
    readonly config = [
      {title: 'Class', wide: true, fields: [{type: FormType.text, title: 'Name', attributeName: 'name'}]},
      {title: 'School', fields: [{type: FormType.text, title: 'School', attributeName: 'school'}]},
      {title: 'Tags', fields: [{type: FormType.list, title: 'Tag', attributeName: 'tags', itemFields: []}]},
    ] as unknown as FormConfig<never>;
    readonly form = new FormGroup({name: new FormControl(''), school: new FormControl(''), tags: new FormArray([])});
  }

  it('widens a card asked to be wide, as a card holding a list', async () => {
    const h = await renderComponent(WideHostComponent);

    expect(h.queryAll<HTMLElement>('app-form-card').map((card) => card.classList.contains('card--wide'))).toEqual([true, false, true]);
  });
});
