import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {MessageModule} from 'primeng/message';
import {TabsModule} from 'primeng/tabs';
import {
  addCardPart,
  CardParts,
  decodeQr,
  decodeQrImage,
  joinedCard,
  missingParts,
  NotAnImageError,
  pixelsOf,
  readQrContent,
} from './qr-reading';

type QrSource = 'image' | 'camera';

interface QrMessage {
  severity: 'info' | 'warn' | 'error';
  text: string;
}

/** Camera frames are searched at most this often, and scaled to this size: enough to find a code held up to it. */
const SCAN_INTERVAL_MS = 150;
const CAMERA_MAX_SIDE = 800;

/** Why the camera did not start, in words. */
export function cameraErrorText(err: unknown): string {
  const name = (err as {name?: string})?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The browser was not allowed to use the camera.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found.';
  if (name === 'NotReadableError') return 'The camera is in use by another application.';
  return `The camera could not be started: ${(err as {message?: string})?.message || name || err}`;
}

/**
 * Reads a QR code from a picture (chosen, dropped or pasted) or from the
 * camera, decoded in the browser by jsQR. A SMART Health Link's code is
 * handed back as the link; a SMART Health Card's once every part of it is
 * read (a long card is split over several codes, `shc:/2/3/…`). The camera
 * needs localhost or HTTPS, and the browser asks for it.
 */
@Component({
  selector: 'app-shl-qr-dialog',
  imports: [ButtonModule, DialogModule, MessageModule, TabsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {'(window:paste)': 'onPaste($event)'},
  template: `
    <p-dialog
      header="Scan a QR code"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [draggable]="false"
      appendTo="body"
      [style]="{width: 'min(42rem, 95vw)'}"
    >
      @if (visible()) {
        <div class="qr-reader">
          <p class="hint">
            A SMART Health Link's code fills in the link and reads it. A SMART Health Card's code is read by the
            backend; a card split over several codes needs each of them.
          </p>
          <p-tabs [value]="source()" (valueChange)="source.set($any($event))">
            <p-tablist>
              <p-tab value="image">From an image</p-tab>
              <p-tab value="camera">From the camera</p-tab>
            </p-tablist>
            <p-tabpanels>
              <p-tabpanel value="image">
                <div
                  class="drop-zone"
                  [class.dragging]="dragging()"
                  (dragover)="onDragOver($event)"
                  (dragleave)="dragging.set(false)"
                  (drop)="onDrop($event)"
                >
                  <i class="pi pi-image" aria-hidden="true"></i>
                  <span>Drop a picture of the code here, or paste one.</span>
                  <p-button label="Choose an image" icon="pi pi-upload" [outlined]="true" [loading]="decoding()" (onClick)="fileInput.click()" />
                  <input #fileInput type="file" accept="image/*" hidden (change)="onFileChosen($event)" />
                </div>
              </p-tabpanel>
              <p-tabpanel value="camera">
                <div class="camera">
                  <video #video muted playsinline [class.on]="cameraOn()"></video>
                  @if (cameraOn()) {
                    <small class="hint">Hold the code up to the camera.</small>
                  } @else {
                    <p-button label="Start the camera" icon="pi pi-camera" [outlined]="true" [loading]="cameraStarting()" (onClick)="startCamera()" />
                  }
                </div>
              </p-tabpanel>
            </p-tabpanels>
          </p-tabs>
          @if (partsText(); as text) {
            <p-message severity="info" [text]="text" />
          }
          @if (message(); as shown) {
            <p-message [severity]="shown.severity" [text]="shown.text" />
          }
        </div>
      }
    </p-dialog>
  `,
  styles: `
    .qr-reader {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }
    .hint {
      margin: 0;
      color: var(--app-text-muted);
      font-size: 0.85rem;
    }
    .drop-zone {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      padding: 2rem 1rem;
      border: 2px dashed var(--app-border);
      border-radius: 0.5rem;
      color: var(--app-text-muted);
      text-align: center;
    }
    .drop-zone.dragging {
      border-color: var(--p-primary-color);
      background: color-mix(in srgb, var(--p-primary-color) 8%, transparent);
    }
    .drop-zone .pi {
      font-size: 2rem;
    }
    .camera {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      padding-top: 0.5rem;
    }
    video {
      display: none;
      width: 100%;
      max-height: 50vh;
      border-radius: 0.5rem;
      background: #000;
    }
    video.on {
      display: block;
    }
  `,
})
export class ShlQrDialogComponent {
  readonly visible = model(false);
  /** A SMART Health Link's code: the link, as the code holds it. */
  readonly linkRead = output<string>();
  /** A SMART Health Card's codes, every part read: `shc:/` and all the digits. */
  readonly cardRead = output<string>();

  readonly source = signal<QrSource>('image');
  readonly dragging = signal(false);
  readonly decoding = signal(false);
  readonly cameraOn = signal(false);
  readonly cameraStarting = signal(false);
  readonly message = signal<QrMessage | undefined>(undefined);
  readonly parts = signal<CardParts | null>(null);
  readonly partsText = computed(() => {
    const parts = this.parts();
    if (!parts) return undefined;
    const read = parts.total - missingParts(parts).length;
    return `${read} of the card's ${parts.total} codes read. Still to scan: ${missingParts(parts).join(', ')}.`;
  });

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;
  private frame = 0;
  private lastScan = 0;

  constructor() {
    // Opened: start over. Closed, or back to images: the camera goes off.
    effect(() => {
      const visible = this.visible();
      untracked(() => {
        if (visible) {
          this.parts.set(null);
          this.message.set(undefined);
        } else {
          this.stopCamera();
          this.source.set('image');
        }
      });
    });
    // The camera tab's video is there only once the tab shows: start when it is.
    effect(() => {
      const camera = this.visible() && this.source() === 'camera' && !!this.video();
      untracked(() => (camera ? void this.startCamera() : this.stopCamera()));
    });
    inject(DestroyRef).onDestroy(() => this.stopCamera());
  }

  /** What a code says: a link or a whole card goes back to the page and the dialog closes. */
  accept(text: string): void {
    const content = readQrContent(text);
    if (content.kind === 'link') {
      this.close();
      this.linkRead.emit(content.url);
      return;
    }
    if (content.kind === 'card') {
      const parts = addCardPart(this.parts(), content);
      const card = joinedCard(parts);
      if (card) {
        this.close();
        this.cardRead.emit(card);
        return;
      }
      this.parts.set(parts);
      this.message.set(undefined);
      return;
    }
    const shown = content.text.length > 120 ? `${content.text.slice(0, 120)}…` : content.text;
    this.message.set({severity: 'warn', text: `This code holds neither a SMART Health Link nor a SMART Health Card: “${shown}”.`});
  }

  async readImage(file: Blob | null | undefined): Promise<void> {
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      this.message.set({severity: 'error', text: 'That file is not an image.'});
      return;
    }
    this.decoding.set(true);
    this.message.set(undefined);
    try {
      const text = await decodeQrImage(file);
      if (text) this.accept(text);
      else this.message.set({severity: 'warn', text: 'No QR code was found in that image. Try a sharper picture, or one cropped to the code.'});
    } catch (err) {
      const text = err instanceof NotAnImageError ? err.message : `The code could not be read: ${(err as Error)?.message ?? err}`;
      this.message.set({severity: 'error', text});
    } finally {
      this.decoding.set(false);
    }
  }

  onFileChosen(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be chosen again
    void this.readImage(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    void this.readImage(event.dataTransfer?.files?.[0]);
  }

  /** A pasted picture (a screenshot of a code), while the dialog is open. */
  onPaste(event: ClipboardEvent): void {
    if (!this.visible()) return;
    const item = [...(event.clipboardData?.items ?? [])].find((entry) => entry.type.startsWith('image/'));
    if (!item) return;
    event.preventDefault();
    this.source.set('image');
    void this.readImage(item.getAsFile());
  }

  async startCamera(): Promise<void> {
    if (this.stream || this.cameraStarting()) return;
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    if (!media?.getUserMedia) {
      this.message.set({severity: 'error', text: 'The browser offers no camera here: it allows one only on localhost or over HTTPS.'});
      return;
    }
    this.cameraStarting.set(true);
    this.message.set(undefined);
    try {
      const stream = await media.getUserMedia({video: {facingMode: 'environment'}, audio: false});
      const video = this.video()?.nativeElement;
      if (!this.visible() || this.source() !== 'camera' || !video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      // The muted attribute does not set the property, and only a muted video may play unasked.
      video.muted = true;
      video.srcObject = stream;
      await video.play();
      this.cameraOn.set(true);
      this.frame = requestAnimationFrame(this.scanFrame);
    } catch (err) {
      this.stopCamera();
      this.message.set({severity: 'error', text: cameraErrorText(err)});
    } finally {
      this.cameraStarting.set(false);
    }
  }

  stopCamera(): void {
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const video = this.video()?.nativeElement;
    if (video) video.srcObject = null;
    this.cameraOn.set(false);
  }

  private readonly scanFrame = (now: number): void => {
    const video = this.video()?.nativeElement;
    if (!this.stream || !video) return;
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && now - this.lastScan >= SCAN_INTERVAL_MS) {
      this.lastScan = now;
      const text = decodeQr(pixelsOf(video, video.videoWidth, video.videoHeight, CAMERA_MAX_SIDE), false);
      if (text) this.accept(text);
    }
    if (this.stream) this.frame = requestAnimationFrame(this.scanFrame);
  };

  private close(): void {
    this.stopCamera();
    this.parts.set(null);
    this.visible.set(false);
  }
}
