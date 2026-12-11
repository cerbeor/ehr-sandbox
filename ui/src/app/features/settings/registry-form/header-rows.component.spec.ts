import {Component} from '@angular/core';
import {FormControl, ReactiveFormsModule} from '@angular/forms';
import {ComponentHarness, renderComponent} from '../../../../testing';
import {HeaderRowsComponent} from './header-rows.component';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, HeaderRowsComponent],
  template: `<app-header-rows [formControl]="control" />`,
})
class HostComponent {
  readonly control = new FormControl<string>('X-Api-Key: abc\nReferer: http://ehr:8080/x', {nonNullable: true});
}

describe('HeaderRowsComponent', () => {
  let h: ComponentHarness<HostComponent>;

  beforeEach(async () => {
    h = await renderComponent(HostComponent);
  });

  function names(): string[] {
    return h.queryAll<HTMLInputElement>('.header-name').map((input) => input.value);
  }

  function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    h.detectChanges();
  }

  it('shows each saved header as a row', () => {
    expect(names()).toEqual(['X-Api-Key', 'Referer']);
    expect(h.queryAll<HTMLInputElement>('.header-value')[1].value).toBe('http://ehr:8080/x');
  });

  it('writes an edited value back as text', () => {
    type(h.queryAll<HTMLInputElement>('.header-value')[0], 'xyz');

    expect(h.component.control.value).toBe('X-Api-Key: xyz\nReferer: http://ehr:8080/x');
  });

  it('keeps a new row on screen until it has a name, then saves it', () => {
    h.click('.add button');

    expect(names()).toEqual(['X-Api-Key', 'Referer', '']);
    expect(h.component.control.value).toBe('X-Api-Key: abc\nReferer: http://ehr:8080/x');

    type(h.queryAll<HTMLInputElement>('.header-name')[2], 'X-Trace');

    expect(h.component.control.value).toBe('X-Api-Key: abc\nReferer: http://ehr:8080/x\nX-Trace: ');
  });

  it('removes a row', () => {
    h.queryAll<HTMLElement>('.header-row p-button button')[0].click();
    h.detectChanges();

    expect(names()).toEqual(['Referer']);
    expect(h.component.control.value).toBe('Referer: http://ehr:8080/x');
  });

  it('follows a value set from outside', () => {
    h.component.control.setValue('');
    h.detectChanges();

    expect(names()).toEqual([]);
    expect(h.text('.empty')).toBe('No extra headers.');
  });

  it('disables its inputs with the control', () => {
    h.component.control.disable();
    h.detectChanges();

    expect(h.queryAll<HTMLInputElement>('.header-name').every((input) => input.disabled)).toBeTrue();
  });
});
