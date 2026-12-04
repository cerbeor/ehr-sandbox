import {ChangeDetectionStrategy, Component, input, model, output} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {InputTextModule} from 'primeng/inputtext';
import {TextareaModule} from 'primeng/textarea';

/**
 * A SMART Health Link to read: the link, its passcode and the issuer's public
 * key. The host projects its buttons (a submit button reads the link) and
 * reads the three values through two-way bindings.
 */
@Component({
  selector: 'app-shl-link-form',
  standalone: true,
  imports: [FormsModule, InputTextModule, TextareaModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="link-form" (submit)="$event.preventDefault(); submitted.emit()">
      <div class="field">
        <label [for]="idPrefix() + '-url'">SMART Health Link</label>
        <textarea
          pTextarea
          [id]="idPrefix() + '-url'"
          name="url"
          rows="3"
          class="mono"
          [ngModel]="url()"
          (ngModelChange)="url.set($event)"
          placeholder="https://viewer.example/#shlink:/eyJ1cmwiOi…"
        ></textarea>
        <small class="hint">The link as shared, or just its shlink:/… part. Line breaks and spaces are left out.</small>
      </div>
      <div class="row">
        <div class="field">
          <label [for]="idPrefix() + '-passcode'">Passcode</label>
          <input pInputText [id]="idPrefix() + '-passcode'" name="passcode" [ngModel]="passcode()" (ngModelChange)="passcode.set($event)" />
          <small class="hint">When the link asks for one (its P flag).</small>
        </div>
        <div class="field">
          <label [for]="idPrefix() + '-jwk'">Issuer public key (JWK)</label>
          <textarea
            pTextarea
            [id]="idPrefix() + '-jwk'"
            name="jwk"
            rows="2"
            class="mono"
            [ngModel]="jwk()"
            (ngModelChange)="jwk.set($event)"
            placeholder='{"kty": "EC", "kid": "…", "crv": "P-256", "x": "…", "y": "…"}'
          ></textarea>
          <small class="hint">Checks the signatures of the health cards; the backend keeps it for your next reads.</small>
        </div>
      </div>
      <div class="actions"><ng-content /></div>
    </form>
  `,
  styleUrl: './shl-link-form.component.scss',
})
export class ShlLinkFormComponent {
  /** Keeps the field ids unique when two forms could share a page. */
  readonly idPrefix = input('shl');
  readonly url = model('');
  readonly passcode = model('');
  readonly jwk = model('');
  readonly submitted = output<void>();
}
