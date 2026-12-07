// @ts-expect-error qrcode ships no types; it comes with the library's angularx-qrcode, and only specs draw codes.
import QRCode from 'qrcode';

/**
 * A canvas with a real QR code of the text, as a reader would see it. A
 * SMART Health Card (`shc:/…`, `shc:/1/2/…`) is drawn as cards are: its
 * prefix in byte mode, its digits in numeric mode.
 */
export async function qrCanvas(text: string): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  const card = /^shc:\/(\d+\/\d+\/)?/i.exec(text);
  const segments = card
    ? [
        {data: card[0], mode: 'byte'},
        {data: text.slice(card[0].length), mode: 'numeric'},
      ]
    : text;
  await QRCode.toCanvas(canvas, segments, {errorCorrectionLevel: 'L', margin: 4, scale: 6});
  return canvas;
}

/** The same code as a PNG file, as chosen, dropped or pasted. */
export async function qrImage(text: string): Promise<Blob> {
  const canvas = await qrCanvas(text);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * A SMART Health Card's QR text (`shc:/` and digits) holding these claims,
 * deflated as cards are (or not), with a signature nobody can check.
 */
export async function aCardText(claims: object, zip = true): Promise<string> {
  const header = base64Url(new TextEncoder().encode(JSON.stringify(zip ? {alg: 'ES256', zip: 'DEF', kid: 'k'} : {alg: 'ES256', kid: 'k'})));
  let payload = new TextEncoder().encode(JSON.stringify(claims));
  if (zip) {
    const stream = new Blob([payload]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    payload = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const jws = `${header}.${base64Url(payload)}.c2lnbmF0dXJl`;
  return 'shc:/' + [...jws].map((char) => String(char.charCodeAt(0) - 45).padStart(2, '0')).join('');
}

/**
 * Waits until the condition holds (a camera frame read, a file decoded), or
 * fails after a while; `each` runs between checks (change detection).
 */
export async function waitFor(condition: () => boolean, timeoutMs = 4000, each?: () => void): Promise<void> {
  const start = performance.now();
  while (!condition()) {
    if (performance.now() - start > timeoutMs) throw new Error('waitFor: timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
    each?.();
  }
}
