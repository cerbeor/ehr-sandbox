import {ComponentHarness, qrCanvas, qrImage, renderComponent, waitFor} from '../../../testing';
import {cameraErrorText, ShlQrDialogComponent} from './shl-qr-dialog.component';

const LINK = 'shlink:/eyJ1cmwiOiJodHRwOi8vbG9jYWxob3N0In0';

describe('ShlQrDialogComponent', () => {
  let links: string[];
  let cards: string[];

  async function render(): Promise<ComponentHarness<ShlQrDialogComponent>> {
    const h = await renderComponent(ShlQrDialogComponent, {inputs: {visible: true}});
    links = [];
    cards = [];
    h.component.linkRead.subscribe((url) => links.push(url));
    h.component.cardRead.subscribe((card) => cards.push(card));
    return h;
  }

  /** A camera filming the code: a canvas stream, repainted so that frames keep coming. */
  const painters: number[] = [];
  afterEach(() => painters.forEach((painter) => clearInterval(painter)));
  async function cameraOn(text: string): Promise<MediaStream> {
    const canvas = await qrCanvas(text);
    const context = canvas.getContext('2d')!;
    const stream = canvas.captureStream(15);
    painters.push(window.setInterval(() => context.drawImage(canvas, 0, 0), 50));
    return stream;
  }

  function file(blob: Blob, name = 'code.png'): File {
    return new File([blob], name, {type: blob.type});
  }

  it("hands back a link's code and closes", async () => {
    const h = await render();
    h.component.accept(`https://viewer.example/#${LINK}`);

    expect(links).toEqual([`https://viewer.example/#${LINK}`]);
    expect(h.component.visible()).toBeFalse();
  });

  it("collects a split card's codes, says which are missing, and hands back the whole card", async () => {
    const h = await render();
    h.component.accept('shc:/2/3/22');
    h.component.accept('shc:/2/3/22');
    h.detectChanges();
    expect(h.component.partsText()).toBe("1 of the card's 3 codes read. Still to scan: 1, 3.");
    expect(document.body.textContent).toContain('Still to scan: 1, 3.');

    h.component.accept('shc:/1/3/11');
    h.component.accept('shc:/3/3/33');
    expect(cards).toEqual(['shc:/112233']);
    expect(h.component.visible()).toBeFalse();
    expect(h.component.parts()).toBeNull();
  });

  it('says what a code holds when it is neither a link nor a card, cut short', async () => {
    const h = await render();
    h.component.accept('x'.repeat(200));

    expect(h.component.message()?.severity).toBe('warn');
    expect(h.component.message()?.text).toContain(`“${'x'.repeat(120)}…”`);
    expect(links).toEqual([]);
    expect(h.component.visible()).toBeTrue();
  });

  it('reads a chosen image, and lets the same file be chosen again', async () => {
    const h = await render();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const transfer = new DataTransfer();
    transfer.items.add(file(await qrImage(LINK)));
    input.files = transfer.files;

    input.dispatchEvent(new Event('change'));
    await waitFor(() => links.length > 0);

    expect(links).toEqual([LINK]);
    expect(input.value).toBe('');
    expect(h.component.decoding()).toBeFalse();
  });

  it('reads a dropped image, and shows the drop zone while dragging', async () => {
    const h = await render();
    const zone = document.querySelector<HTMLElement>('.drop-zone')!;
    const transfer = new DataTransfer();
    transfer.items.add(file(await qrImage('shc:/5676')));

    zone.dispatchEvent(new DragEvent('dragover', {dataTransfer: transfer, cancelable: true}));
    h.detectChanges();
    expect(zone.classList).toContain('dragging');
    zone.dispatchEvent(new DragEvent('dragleave'));
    expect(h.component.dragging()).toBeFalse();

    zone.dispatchEvent(new DragEvent('drop', {dataTransfer: transfer, cancelable: true}));
    await waitFor(() => cards.length > 0);
    expect(cards).toEqual(['shc:/5676']);
  });

  it('reads a pasted picture while open, and ignores pastes otherwise', async () => {
    const h = await render();
    const paste = async () => {
      const transfer = new DataTransfer();
      transfer.items.add(file(await qrImage(LINK)));
      window.dispatchEvent(new ClipboardEvent('paste', {clipboardData: transfer, cancelable: true}));
    };
    const textOnly = new DataTransfer();
    textOnly.setData('text/plain', LINK);
    window.dispatchEvent(new ClipboardEvent('paste', {clipboardData: textOnly}));
    expect(h.component.decoding()).toBeFalse();

    await paste();
    await waitFor(() => links.length > 0);
    expect(links).toEqual([LINK]);

    await paste(); // closed now
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(links.length).toBe(1);
  });

  it('says when an image holds no code, when a file is no image, and when it cannot be opened', async () => {
    const h = await render();
    const blank = document.createElement('canvas');
    blank.width = blank.height = 40;
    await h.component.readImage(await new Promise<Blob>((resolve) => blank.toBlob((blob) => resolve(blob!))));
    expect(h.component.message()?.text).toContain('No QR code was found');

    await h.component.readImage(new Blob(['x'], {type: 'text/plain'}));
    expect(h.component.message()).toEqual({severity: 'error', text: 'That file is not an image.'});

    await h.component.readImage(new Blob(['x'], {type: 'image/png'}));
    expect(h.component.message()).toEqual({severity: 'error', text: 'That image could not be opened.'});

    await h.component.readImage(undefined);
    expect(h.component.decoding()).toBeFalse();
  });

  describe('the camera', () => {
    it('reads the code held up to it, then turns it off', async () => {
      const stream = await cameraOn(LINK);
      const getUserMedia = spyOn(navigator.mediaDevices, 'getUserMedia').and.resolveTo(stream);
      const h = await render();

      h.component.source.set('camera');
      h.detectChanges();
      await waitFor(() => links.length > 0, 8000, () => h.detectChanges());

      expect(getUserMedia).toHaveBeenCalledWith({video: {facingMode: 'environment'}, audio: false});
      expect(links).toEqual([LINK]);
      expect(h.component.cameraOn()).toBeFalse();
      expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBeTrue();
    });

    it('turns off when the user goes back to images', async () => {
      const stream = await cameraOn('not a link');
      spyOn(navigator.mediaDevices, 'getUserMedia').and.resolveTo(stream);
      const h = await render();
      h.component.source.set('camera');
      h.detectChanges();
      await waitFor(() => h.component.cameraOn(), 4000, () => h.detectChanges());

      h.component.source.set('image');
      h.detectChanges();
      expect(h.component.cameraOn()).toBeFalse();
      expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBeTrue();
    });

    it("drops a stream that arrives after the dialog closed", async () => {
      const stream = await cameraOn(LINK);
      let resolve!: (value: MediaStream) => void;
      spyOn(navigator.mediaDevices, 'getUserMedia').and.returnValue(new Promise((r) => (resolve = r)));
      const h = await render();
      h.component.source.set('camera');
      h.detectChanges();

      h.component.visible.set(false);
      h.detectChanges();
      resolve(stream);
      await waitFor(() => !h.component.cameraStarting());

      expect(h.component.cameraOn()).toBeFalse();
      expect(stream.getTracks().every((track) => track.readyState === 'ended')).toBeTrue();
      expect(h.component.source()).toBe('image');
    });

    it('says why it did not start', async () => {
      spyOn(navigator.mediaDevices, 'getUserMedia').and.rejectWith(new DOMException('denied', 'NotAllowedError'));
      const h = await render();
      h.component.source.set('camera');
      await waitFor(() => !!h.component.message(), 4000, () => h.detectChanges());

      expect(h.component.message()).toEqual({severity: 'error', text: 'The browser was not allowed to use the camera.'});
      h.detectChanges();
      expect(document.body.textContent).toContain('Start the camera');
    });

    it('says when the browser offers no camera (not localhost nor HTTPS)', async () => {
      spyOnProperty(Navigator.prototype, 'mediaDevices').and.returnValue(undefined as never);
      const h = await render();
      await h.component.startCamera();

      expect(h.component.message()?.text).toContain('only on localhost or over HTTPS');
    });

    it('words its errors', () => {
      expect(cameraErrorText({name: 'SecurityError'})).toContain('not allowed');
      expect(cameraErrorText({name: 'NotFoundError'})).toBe('No camera was found.');
      expect(cameraErrorText({name: 'OverconstrainedError'})).toBe('No camera was found.');
      expect(cameraErrorText({name: 'NotReadableError'})).toContain('in use');
      expect(cameraErrorText(new Error('boom'))).toBe('The camera could not be started: boom');
      expect(cameraErrorText('odd')).toBe('The camera could not be started: odd');
    });
  });
});
