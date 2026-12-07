import {aCardText, qrCanvas, qrImage} from '../../../testing';
import {
  addCardPart,
  cardIssuer,
  cardJws,
  decodeQr,
  decodeQrImage,
  joinedCard,
  missingParts,
  pixelsOf,
  readCardUnverified,
  readQrContent,
} from './qr-reading';

const LINK = 'shlink:/eyJ1cmwiOiJodHRwOi8vbG9jYWxob3N0In0';

describe('readQrContent', () => {
  it('knows a link, alone or after a viewer', () => {
    expect(readQrContent(` ${LINK}\n`)).toEqual({kind: 'link', url: LINK});
    expect(readQrContent(`https://viewer.example/#${LINK}`)).toEqual({kind: 'link', url: `https://viewer.example/#${LINK}`});
  });

  it('knows a whole card and a part of a split one', () => {
    expect(readQrContent('shc:/5676')).toEqual({kind: 'card', part: 1, total: 1, digits: '5676'});
    expect(readQrContent('SHC:/2/3/0011')).toEqual({kind: 'card', part: 2, total: 3, digits: '0011'});
  });

  it('takes anything else, a part out of its range included, as other text', () => {
    expect(readQrContent('shc:/4/3/0011')).toEqual({kind: 'other', text: 'shc:/4/3/0011'});
    expect(readQrContent('shc:/0/3/0011').kind).toBe('other');
    expect(readQrContent('shc:/12ab').kind).toBe('other');
    expect(readQrContent('https://example.org')).toEqual({kind: 'other', text: 'https://example.org'});
  });
});

describe('card parts', () => {
  it('joins the parts in order once all are read, whatever order they came in', () => {
    let parts = addCardPart(null, {part: 3, total: 3, digits: '33'});
    parts = addCardPart(parts, {part: 1, total: 3, digits: '11'});
    expect(missingParts(parts)).toEqual([2]);
    expect(joinedCard(parts)).toBeNull();

    parts = addCardPart(parts, {part: 1, total: 3, digits: '11'});
    parts = addCardPart(parts, {part: 2, total: 3, digits: '22'});
    expect(missingParts(parts)).toEqual([]);
    expect(joinedCard(parts)).toBe('shc:/112233');
  });

  it('starts over on a part of another split', () => {
    const parts = addCardPart(addCardPart(null, {part: 1, total: 3, digits: '11'}), {part: 2, total: 2, digits: '22'});
    expect(parts).toEqual({total: 2, digits: {2: '22'}});
    expect(joinedCard(addCardPart(null, {part: 1, total: 1, digits: '55'}))).toBe('shc:/55');
  });
});

describe('decoding QR codes', () => {
  it('reads a code from pixels and from an image file, a card in numeric mode included', async () => {
    const canvas = await qrCanvas(LINK);
    expect(decodeQr(pixelsOf(canvas, canvas.width, canvas.height))).toBe(LINK);
    expect(await decodeQrImage(await qrImage('shc:/1/2/567629'))).toBe('shc:/1/2/567629');
  });

  it('scales a large picture down before searching it', async () => {
    const code = await qrCanvas(LINK);
    const photo = document.createElement('canvas');
    photo.width = 3200;
    photo.height = 2000;
    const context = photo.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, photo.width, photo.height);
    context.drawImage(code, 800, 300, code.width * 2, code.height * 2);

    const pixels = pixelsOf(photo, photo.width, photo.height);
    expect([pixels.width, pixels.height]).toEqual([1600, 1000]);
    expect(decodeQr(pixels)).toBe(LINK);
  });

  it('finds nothing in a blank picture, and fails on what is no image', async () => {
    const blank = document.createElement('canvas');
    blank.width = blank.height = 50;
    const blankFile = await new Promise<Blob>((resolve) => blank.toBlob((blob) => resolve(blob!)));

    expect(await decodeQrImage(blankFile)).toBeNull();
    await expectAsync(decodeQrImage(new Blob(['not an image'], {type: 'image/png'}))).toBeRejected();
  });
});

describe('reading a card in the browser', () => {
  const claims = {iss: 'https://iis.example/iis', nbf: 1, vc: {credentialSubject: {fhirBundle: {resourceType: 'Bundle'}}}};

  it("decodes the card's digits into its JWS", () => {
    // '-' is 0, 'e' is 56, 'y' is 76.
    expect(cardJws('shc:/005676')).toBe('-ey');
    expect(() => cardJws('shc:/567')).toThrowError(/do not make a SMART Health Card/);
    expect(() => cardJws('shc:/56ab')).toThrowError(/do not make a SMART Health Card/);
  });

  it('reads the claims of a deflated card, and of one that is not', async () => {
    expect(JSON.parse(await readCardUnverified(await aCardText(claims)))).toEqual(claims);
    expect(JSON.parse(await readCardUnverified(await aCardText(claims, false)))).toEqual(claims);
  });

  it('says when the digits hold no card', async () => {
    await expectAsync(readCardUnverified('shc:/0000')).toBeRejectedWithError(/do not make a SMART Health Card/);
    // "-." then garbage: a header and a payload that are not base64 JSON.
    const garbage = 'shc:/' + [...'abc.def.ghi'].map((c) => String(c.charCodeAt(0) - 45).padStart(2, '0')).join('');
    await expectAsync(readCardUnverified(garbage)).toBeRejectedWithError(/could not be decoded/);
  });

  it('names the issuer when the claims do', () => {
    expect(cardIssuer(JSON.stringify(claims))).toBe('https://iis.example/iis');
    expect(cardIssuer('{"iss":""}')).toBeUndefined();
    expect(cardIssuer('not json')).toBeUndefined();
  });
});
