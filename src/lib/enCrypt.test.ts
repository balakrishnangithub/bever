import { describe, expect, it } from 'vitest';

import { CannotOpen, canOpen, openEncrypted, WrongPassphrase } from './enCrypt';

/**
 * A made-up text, encrypted the way Evernote does it, with the passphrase
 * "open sesame". That this is Evernote's way was held against text that
 * Evernote itself encrypted, which is no part of this repository.
 */
const ENCRYPTED =
  'RU5DMB8wQVJjdIWWp7jJ2uv8DR4+T2BxgpOktcbX6PkKGyw9XW5/kKGyw9Tl9gcYKTpLXFKjWdDDRP5fkMBYTxxBbbQd0Te3DXKphY9T7UCU/GM18VxzZqh6nanVAgb3dFjDy3AcIvGOBWmu2cfJDsV6Q8sqFrVIHXz68Mwqu+UL74VUir8Jc5fw8ICI4ZVygkPkfErqWHGLE9LqMfaF6MpKaYbMrwsJesnoxSRCcx7DNeD5';
const SAYS = '<div>The combination is <b>12-34-56</b>.</div><div>Ask for Mr Fox &amp; say nothing.</div>';

describe('text that Evernote encrypted', () => {
  it('is opened by its passphrase', async () => {
    expect(await openEncrypted(ENCRYPTED, 'open sesame')).toBe(SAYS);
    // As a note keeps it, broken into lines.
    const inLines = ENCRYPTED.replace(/(.{40})/g, '$1\n  ');
    expect(await openEncrypted(inLines, 'open sesame')).toBe(SAYS);
  });

  it('is not opened by another, and says so', async () => {
    await expect(openEncrypted(ENCRYPTED, 'Open sesame')).rejects.toBeInstanceOf(WrongPassphrase);
    await expect(openEncrypted(ENCRYPTED, '')).rejects.toBeInstanceOf(WrongPassphrase);
  });

  it('says that it is damaged when it is, whatever the passphrase', async () => {
    // A letter of it changed: the check no longer holds, which is what a wrong passphrase looks like.
    const changed = `${ENCRYPTED.slice(0, 100)}${ENCRYPTED[100] === 'A' ? 'B' : 'A'}${ENCRYPTED.slice(101)}`;
    await expect(openEncrypted(changed, 'open sesame')).rejects.toBeInstanceOf(WrongPassphrase);
    // Cut short, not marked as Evernote's, or no such text at all.
    await expect(openEncrypted(ENCRYPTED.slice(0, 60), 'open sesame')).rejects.toBeInstanceOf(CannotOpen);
    await expect(openEncrypted(btoa('x'.repeat(132)), 'open sesame')).rejects.toBeInstanceOf(CannotOpen);
    await expect(openEncrypted('not base64 at all!', 'open sesame')).rejects.toBeInstanceOf(CannotOpen);
    await expect(openEncrypted('', 'open sesame')).rejects.toBeInstanceOf(CannotOpen);
  });

  it('knows which form it opens', () => {
    expect(canOpen('AES', '128')).toBe(true);
    expect(canOpen('aes', '128')).toBe(true);
    // What says nothing is in the form Evernote writes now.
    expect(canOpen(null, null)).toBe(true);
    expect(canOpen('RC2', '64')).toBe(false);
    expect(canOpen('AES', '256')).toBe(false);
  });
});
