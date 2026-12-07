import jsQR from 'jsqr';

/**
 * What a QR code holds, as the SH Links page reads it: a SMART Health Link
 * (`shlink:/…`, alone or after a viewer's url), one part of a SMART Health
 * Card (`shc:/` and digits; `shc:/2/3/…` when the card was split over three
 * codes), or anything else.
 */
export type QrContent =
  | {kind: 'link'; url: string}
  | {kind: 'card'; part: number; total: number; digits: string}
  | {kind: 'other'; text: string};

const CARD = /^shc:\/(?:(\d+)\/(\d+)\/)?(\d+)$/i;

export function readQrContent(text: string): QrContent {
  const trimmed = text.trim();
  const card = CARD.exec(trimmed);
  if (card) {
    const part = card[1] ? Number(card[1]) : 1;
    const total = card[2] ? Number(card[2]) : 1;
    if (part >= 1 && part <= total) return {kind: 'card', part, total, digits: card[3]};
  }
  if (trimmed.includes('shlink:/')) return {kind: 'link', url: trimmed};
  return {kind: 'other', text: trimmed};
}

/** The parts of a split card read so far: digits by part number. */
export interface CardParts {
  total: number;
  digits: Record<number, string>;
}

/** Adds a part; a part of another split (another total) starts over. */
export function addCardPart(current: CardParts | null, card: {part: number; total: number; digits: string}): CardParts {
  const digits = current && current.total === card.total ? current.digits : {};
  return {total: card.total, digits: {...digits, [card.part]: card.digits}};
}

/** The part numbers still to scan. */
export function missingParts(parts: CardParts): number[] {
  return Array.from({length: parts.total}, (_, i) => i + 1).filter((part) => !parts.digits[part]);
}

/** The whole card, `shc:/` and every part's digits in order, once all are read. */
export function joinedCard(parts: CardParts): string | null {
  if (missingParts(parts).length) return null;
  return 'shc:/' + Array.from({length: parts.total}, (_, i) => parts.digits[i + 1]).join('');
}

/** The text of the QR code in an image, if jsQR finds one. */
export function decodeQr(image: ImageData, thorough = true): string | null {
  const code = jsQR(image.data, image.width, image.height, {inversionAttempts: thorough ? 'attemptBoth' : 'dontInvert'});
  return code?.data || null;
}

/** Photos are scaled down to this many pixels on their longer side: plenty for a QR code, and quicker to search. */
const MAX_SIDE = 1600;

/** Draws a picture (an image, a video frame) on a canvas, scaled down, and reads its pixels. */
export function pixelsOf(source: CanvasImageSource, width: number, height: number, maxSide = MAX_SIDE): ImageData {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext('2d', {willReadFrequently: true})!;
  context.drawImage(source, 0, 0, w, h);
  return context.getImageData(0, 0, w, h);
}

/** The file could not be opened as a picture. */
export class NotAnImageError extends Error {
  constructor() {
    super('That image could not be opened.');
  }
}

/** The text of the QR code in an image file; null when it holds none, NotAnImageError when it is no image. */
export async function decodeQrImage(file: Blob): Promise<string | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new NotAnImageError();
  }
  try {
    return decodeQr(pixelsOf(bitmap, bitmap.width, bitmap.height));
  } finally {
    bitmap.close();
  }
}

/** The smallest character a card's digits encode: each pair of digits is a character code minus 45. */
const SMALLEST_CHAR_CODE = 45;

/** The compact JWS a whole card (`shc:/` and digits) encodes. */
export function cardJws(card: string): string {
  const digits = card.replace(/^shc:\//i, '');
  if (!/^\d+$/.test(digits) || digits.length % 2) throw new Error('its digits do not make a SMART Health Card');
  let jws = '';
  for (let i = 0; i < digits.length; i += 2) jws += String.fromCharCode(Number(digits.slice(i, i + 2)) + SMALLEST_CHAR_CODE);
  return jws;
}

function base64UrlBytes(text: string): Uint8Array {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * The claims of a card (issuer, dates, the verifiable credential), read in
 * the browser WITHOUT checking its signature: for a card the backend can't
 * check (it knows only this EHR's key), when the user asks for it. A
 * sandbox reads any card, valid or not.
 */
export async function readCardUnverified(card: string): Promise<string> {
  const [header, payload] = cardJws(card).split('.');
  if (!header || !payload) throw new Error('its digits do not make a SMART Health Card');
  let claims: string;
  try {
    const zipped = JSON.parse(new TextDecoder().decode(base64UrlBytes(header)))?.zip === 'DEF';
    const bytes = base64UrlBytes(payload);
    claims = new TextDecoder().decode(zipped ? await inflateRaw(bytes) : bytes);
    JSON.parse(claims);
  } catch {
    throw new Error('its content could not be decoded');
  }
  return claims;
}

/** The issuer a card's claims name, if any. */
export function cardIssuer(claims: string): string | undefined {
  try {
    const issuer = JSON.parse(claims)?.iss;
    return typeof issuer === 'string' && issuer ? issuer : undefined;
  } catch {
    return undefined;
  }
}
