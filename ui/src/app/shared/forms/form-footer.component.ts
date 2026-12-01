import {ChangeDetectionStrategy, Component, input, model, output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {ButtonModule} from 'primeng/button';
import {CheckboxModule} from 'primeng/checkbox';
import {ToggleSwitchModule} from 'primeng/toggleswitch';
import {TooltipModule} from 'primeng/tooltip';

/**
 * Sticky action bar for a form dialog. Holds the form-wide options (lifting
 * required rules, generating a record) on the left and the host's save
 * actions, projected into `[actions]`, on the right — so the primary button
 * stays reachable however long the form is.
 */
@Component({
  selector: 'app-form-footer',
  standalone: true,
  imports: [FormsModule, ButtonModule, CheckboxModule, ToggleSwitchModule, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="form-footer">
      @if (allowLift()) {
        <div class="option">
          <p-toggleswitch
            inputId="lift-required"
            [ngModel]="liftRequired()"
            (ngModelChange)="liftRequired.set($event)"
            [ngModelOptions]="{standalone: true}"
          />
          <label for="lift-required" class="option-label">
            Lift required-field rules
            <small>Save incomplete data to test how the registry responds</small>
          </label>
        </div>
      }

      @if (allowRandom()) {
        <p-button
          icon="pi pi-sparkles"
          label="Fill random"
          size="small"
          [outlined]="true"
          severity="secondary"
          pTooltip="Replace the form with a generated record"
          tooltipPosition="top"
          (onClick)="fillRandom.emit()"
        />
      }

      <span class="footer-spacer"></span>

      @if (populateLabel(); as label) {
        <div class="option">
          <p-checkbox
            inputId="populate"
            [binary]="true"
            [ngModel]="populate()"
            (ngModelChange)="populate.set($event)"
            [ngModelOptions]="{standalone: true}"
          />
          <label for="populate" class="option-label">{{ label }}</label>
        </div>
      }

      <ng-content select="[actions]" />
    </footer>
  `,
  styleUrl: './form-footer.component.scss',
})
export class FormFooterComponent {
  readonly allowLift = input(true);
  readonly allowRandom = input(true);
  /**
   * Label of the "populate" option shown beside the save actions, for
   * entities the API can seed with random children on creation (a facility
   * with patients, a patient with vaccinations). No label, no option.
   */
  readonly populateLabel = input<string | undefined>(undefined);

  readonly liftRequired = model(false);
  readonly populate = model(false);
  readonly fillRandom = output<void>();
}
