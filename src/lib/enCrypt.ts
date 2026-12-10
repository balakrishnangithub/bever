/**
 * Text that Evernote encrypted, opened with its passphrase.
 *
 * A note keeps such text as `en-crypt`: what follows `ENC0` is a salt for
 * the key, a salt for the check, a starting block, the text enciphered with
 * AES in blocks chained to each other, and a check over all that came
 * before. Both keys are made from the passphrase by PBKDF2 with SHA-256,
 * fifty thousand times over. This is the form Evernote has written since
 * 2014 (`cipher="AES"`, `length="128"`); the form before it (RC2) is not
 * opened here.
 *
 * Nothing is kept: neither the passphrase nor what it opened leaves the
 * moment they are used in, and the note is not touched.
 */

/** The passphrase is not the one the text was encrypted with. */
export class WrongPassphrase extends Error {
  constructor() {
    super('That passphrase does not open this text.');
    this.name = 'WrongPassphrase';
  }
}

/** The text is not in a form that can be opened here. */
export class CannotOpen extends Error {
  constructor(why: string) {
    super(why);
    this.name = 'CannotOpen';
  }
}

const MARK = 'ENC0';
const SALT = 16;
const BLOCK = 16;
const CHECK = 32;
const ROUNDS = 50_000;
const KEY_BITS = 128;

/** Whether text of this cipher and key length is in the form that is opened here. */
export const canOpen = (cipher: string | null, length: string | null) =>
  (cipher ?? 'AES').toUpperCase() === 'AES' && (length ?? '128') === '128';

/**
 * What the encrypted text says: markup, or plain text, as Evernote had it.
 * Throws `WrongPassphrase` when the passphrase is not the one, and
 * `CannotOpen` when the text is damaged or cannot be opened on this device.
 */
export async function openEncrypted(payload: string, passphrase: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new CannotOpen('This device does not offer what is needed to open encrypted text.');
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = Uint8Array.from(atob(payload.replace(/\s+/g, '')), (letter) => letter.charCodeAt(0));
  } catch {
    throw new CannotOpen('The encrypted text is damaged.');
  }
  const body = bytes.length - CHECK;
  const start = MARK.length + SALT + SALT + BLOCK;
  if (
    body <= start ||
    (body - start) % BLOCK !== 0 ||
    String.fromCharCode(...bytes.subarray(0, MARK.length)) !== MARK
  ) {
    throw new CannotOpen('The encrypted text is damaged, or is in a form that is not opened here.');
  }
  const keySalt = bytes.subarray(MARK.length, MARK.length + SALT);
  const checkSalt = bytes.subarray(MARK.length + SALT, MARK.length + SALT * 2);
  const first = bytes.subarray(MARK.length + SALT * 2, start);

  const typed = await subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const derived = (salt: Uint8Array<ArrayBuffer>) =>
    subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, typed, KEY_BITS);
  // The check comes first: a wrong passphrase is known by it, and nothing
  // is deciphered with a key that is not the text's.
  const checkKey = await subtle.importKey(
    'raw',
    await derived(checkSalt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const whole = await subtle.verify('HMAC', checkKey, bytes.subarray(body), bytes.subarray(0, body));
  if (!whole) throw new WrongPassphrase();
  const key = await subtle.importKey('raw', await derived(keySalt), 'AES-CBC', false, ['decrypt']);
  try {
    const plain = await subtle.decrypt({ name: 'AES-CBC', iv: first }, key, bytes.subarray(start, body));
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    throw new CannotOpen('The encrypted text is damaged.');
  }
}
