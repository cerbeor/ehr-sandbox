import {ChangeDetectionStrategy, Component, forwardRef, signal} from '@angular/core';
import {ControlValueAccessor, NG_VALUE_ACCESSOR} from '@angular/forms';
import {ButtonModule} from 'primeng/button';
import {InputTextModule} from 'primeng/inputtext';
import {TooltipModule} from 'primeng/tooltip';
import {formatHeaders, HeaderRow, parseHeaders} from '../registry-summary';

/**
 * A connection's extra http headers as name / value rows, bound to the saved
 * text ("Name: value" per line) so the model, its JSON view and the backend
 * keep that format. A row being typed stays on screen while its name is empty.
 */
@Component({
  selector: 'app-header-rows',
  standalone: true,
  imports: [ButtonModule, InputTextModule, TooltipModule],
  providers: [{provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => HeaderRowsComponent), multi: true}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="header-rows" role="group" aria-label="Extra headers">
      @for (row of rows(); track $index; let i = $index) {
        <div class="header-row">
          <input
            pInputText
            class="header-name"
            placeholder="Header name"
            [attr.aria-label]="'Name of header ' + (i + 1)"
            [value]="row.name"
            [disabled]="disabled()"
            (input)="edit(i, 'name', $event)"
            (blur)="touched()"
          />
          <input
            pInputText
            class="header-value"
            placeholder="Value"
            [attr.aria-label]="'Value of header ' + (i + 1)"
            [value]="row.value"
            [disabled]="disabled()"
            (input)="edit(i, 'value', $event)"
            (blur)="touched()"
          />
          <p-button
            icon="pi pi-times"
            severity="secondary"
            [text]="true"
            size="small"
            pTooltip="Remove this header"
            tooltipPosition="left"
            [ariaLabel]="'Remove header ' + (row.name || i + 1)"
            [disabled]="disabled()"
            (onClick)="remove(i)"
          />
        </div>
      } @empty {
        <p class="empty">No extra headers.</p>
      }
      <p-button
        class="add"
        label="Add header"
        icon="pi pi-plus"
        severity="secondary"
        [text]="true"
        size="small"
        [disabled]="disabled()"
        (onClick)="add()"
      />
    </div>
  `,
  styleUrl: './header-rows.component.scss',
})
export class HeaderRowsComponent implements ControlValueAccessor {
  readonly rows = signal<HeaderRow[]>([]);
  readonly disabled = signal(false);

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: string | null): void {
    this.rows.set(parseHeaders(value));
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  add(): void {
    this.rows.update((rows) => [...rows, {name: '', value: ''}]);
  }

  remove(index: number): void {
    this.rows.update((rows) => rows.filter((_, i) => i !== index));
    this.emit();
  }

  edit(index: number, key: keyof HeaderRow, event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.rows.update((rows) => rows.map((row, i) => (i === index ? {...row, [key]: text} : row)));
    this.emit();
  }

  touched(): void {
    this.onTouched();
  }

  private emit(): void {
    this.onChange(formatHeaders(this.rows()));
  }
}
