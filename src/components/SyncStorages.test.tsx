import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../lib/api';
import { useDialogStore } from '../lib/dialogs';
import type { PCloudStatus, StorageStatus } from '../types';
import { SyncStorages } from './SyncStorages';

const pcloud: PCloudStatus = {
  connected: true,
  email: 'someone@example.com',
  hostname: 'eapi.pcloud.com',
  authorizationPending: false,
};
const storage = (rest: Partial<StorageStatus>): StorageStatus => ({
  id: 'pcloud',
  service: 'pcloud',
  label: 'pCloud',
  account: 'someone@example.com',
  connected: true,
  folder: '/Bever',
  lastSyncAt: null,
  ...rest,
});
const server = storage({
  id: 'webdav-1',
  service: 'webdav',
  label: 'cloud.example.com',
  account: 'me',
  folder: null,
});

describe('the storages of a library', () => {
  let host: HTMLElement;
  let root: Root;
  const onStorages = vi.fn<(storages: StorageStatus[]) => void>();
  const onChooseFolder = vi.fn<(id: string) => void>();
  const onNotice = vi.fn<(notice: { text: string; error: boolean } | null) => void>();
  const onBusy = vi.fn<(action: string | null) => void>();

  /** Lets what was asked be answered and drawn. */
  const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  const draw = (storages: StorageStatus[] | null, status: PCloudStatus | null = pcloud) =>
    act(() =>
      root.render(
        <SyncStorages
          storages={storages}
          pcloud={status}
          syncRunning={false}
          busy={null}
          onBusy={onBusy}
          onStorages={onStorages}
          onPcloud={() => undefined}
          onChooseFolder={onChooseFolder}
          onNotice={onNotice}
        />,
      ),
    );
  const button = (name: string, within: Element = host) => {
    const found = [...within.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === name,
    );
    if (!found) throw new Error(`no button ${name} in: ${within.textContent}`);
    return found;
  };
  const press = async (name: string, within?: Element) => {
    act(() => button(name, within).click());
    await settled();
  };
  const type = (label: string, value: string) => {
    const field = [...host.querySelectorAll('label')]
      .find((candidate) => candidate.textContent?.trim().startsWith(label))
      ?.querySelector('input');
    if (!field) throw new Error(`no field ${label}`);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const rows = () => [...host.querySelectorAll('.storage')];

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('offers a storage to a library that has none, pCloud first', () => {
    draw(null, null);
    expect(host.textContent).toContain('Checking the storages');
    expect(host.querySelector('button')).toBeNull();

    draw([], { ...pcloud, connected: false, email: null });
    expect(host.textContent).toContain('Add a storage to enable sync.');
    expect(rows()).toHaveLength(0);
    expect(button('Add pCloud').getAttribute('aria-pressed')).toBe('true');
    expect(button('Add Google Drive').getAttribute('aria-pressed')).toBe('false');
    expect(button('Add WebDAV').getAttribute('aria-pressed')).toBe('false');
    // pCloud's sign-in is there without being asked for.
    expect(button('Connect with browser')).toBeTruthy();
  });

  it('lists each storage with where the library is kept in it', async () => {
    draw([storage({ lastSyncAt: 1_700_000_000_000 }), server]);
    const [first, second] = rows();
    expect(first?.textContent).toContain('pCloud · someone@example.com · eapi.pcloud.com');
    expect(first?.querySelector('.sync-folder-line')?.textContent).toContain(
      'Kept in the pCloud folder /Bever',
    );
    expect(first?.textContent).toContain('Last synchronized');
    expect(second?.textContent).toContain('cloud.example.com · me');
    // One whose folder is not settled says so, and is not offered a change.
    expect(second?.querySelector('.sync-folder-line')).toBeNull();
    expect(second?.textContent).toContain('Choose where this library is kept in cloud.example.com');
    // pCloud is one of them, and is not offered again.
    expect(() => button('Add pCloud')).toThrow();
    expect(host.textContent).toContain('Each then holds all of it');

    await press('Change…', first);
    expect(onChooseFolder).toHaveBeenLastCalledWith('pcloud');
    await press('Choose folder…', second);
    expect(onChooseFolder).toHaveBeenLastCalledWith('webdav-1');
  });

  it('says of a storage whose sign-in is gone that it is, and how to go on', () => {
    draw([storage({ connected: false }), { ...server, connected: false }], {
      ...pcloud,
      connected: false,
    });
    const [first, second] = rows();
    expect(first?.textContent).toContain('the sign-in for it is not on this device');
    expect(first?.querySelector('.sync-folder-line')).toBeNull();
    expect(button('Connect pCloud again…', first)).toBeTruthy();
    expect(second?.textContent).toContain('Remove it and add it again');
  });

  it('adds a WebDAV storage once the server has taken the sign-in, and asks for its folder next', async () => {
    const add = vi.spyOn(api, 'addWebdavStorage');
    vi.spyOn(api, 'storages').mockResolvedValue([storage({}), server]);
    draw([storage({})]);
    await press('Add WebDAV');
    const submit = button('Add storage');
    expect(submit.disabled).toBe(true);
    type('Address', 'https://cloud.example.com/dav/');
    type('User name', 'me');
    type('Password', 'wrong');
    expect(submit.disabled).toBe(false);

    // What the server refuses is said in its words, and the form stays.
    add.mockRejectedValueOnce(new Error('remote sync error: the WebDAV server did not take the password.'));
    await press('Add storage');
    expect(onNotice).toHaveBeenLastCalledWith({
      text: 'The WebDAV server did not take the password.',
      error: true,
    });
    expect(onChooseFolder).not.toHaveBeenCalled();
    expect(host.querySelector<HTMLInputElement>('input[type=url]')?.value).toBe(
      'https://cloud.example.com/dav/',
    );

    add.mockResolvedValueOnce(server);
    type('Password', 'secret');
    await press('Add storage');
    expect(add).toHaveBeenLastCalledWith('https://cloud.example.com/dav/', 'me', 'secret');
    expect(onStorages).toHaveBeenLastCalledWith([storage({}), server]);
    expect(onChooseFolder).toHaveBeenLastCalledWith('webdav-1');
    // The password is not kept where it was typed.
    expect(host.querySelector('input[type=password]')).toBeNull();
  });

  it('adds Google Drive by a sign-in in the browser, and asks for its folder next', async () => {
    const drive = storage({
      id: 'gdrive',
      service: 'gdrive',
      label: 'Google Drive',
      account: 'someone@gmail.com',
      folder: null,
    });
    const connect = vi.spyOn(api, 'connectGoogleDrive');
    vi.spyOn(api, 'storages').mockResolvedValue([storage({}), drive]);
    draw([storage({})]);
    await press('Add Google Drive');
    // What Google is asked for is said before the browser is opened.
    expect(host.textContent).toContain('the files and folders that Bever itself makes');
    expect(host.textContent).toContain('cannot see anything else');

    // Given up in the browser: that is the user's own doing, and no failure.
    connect.mockRejectedValueOnce(new Error('stopped'));
    await press('Connect Google Drive');
    expect(onNotice).not.toHaveBeenCalledWith(expect.objectContaining({ error: true }));
    expect(onChooseFolder).not.toHaveBeenCalled();
    // Refused there: said in Google's words.
    connect.mockRejectedValueOnce(new Error('invalid data: Bever was not allowed access to Google Drive'));
    await press('Connect Google Drive');
    expect(onNotice).toHaveBeenLastCalledWith({
      text: 'Bever was not allowed access to Google Drive',
      error: true,
    });

    connect.mockResolvedValueOnce(drive);
    await press('Connect Google Drive');
    expect(onStorages).toHaveBeenLastCalledWith([storage({}), drive]);
    expect(onChooseFolder).toHaveBeenLastCalledWith('gdrive');

    // On Android the answer comes later, by a link: nothing is chosen yet.
    vi.clearAllMocks();
    connect.mockResolvedValueOnce(null);
    await press('Add Google Drive');
    await press('Connect Google Drive');
    expect(onChooseFolder).not.toHaveBeenCalled();
    expect(onNotice).toHaveBeenLastCalledWith({
      text: 'Allow Bever in your browser. Android returns to the app by itself.',
      error: false,
    });

    // Once it is one of the storages, it is listed and not offered again.
    draw([storage({}), { ...drive, folder: '/Bever' }]);
    expect(rows()[1]?.textContent).toContain('Google Drive · someone@gmail.com');
    expect(rows()[1]?.querySelector('.sync-folder-line')?.textContent).toContain(
      'Kept in the Google Drive folder /Bever',
    );
    expect(() => button('Add Google Drive')).toThrow();
  });

  it('removes a storage only when that is confirmed, and says nothing was removed there', async () => {
    const remove = vi.spyOn(api, 'removeStorage').mockResolvedValue([storage({})]);
    draw([storage({}), { ...server, folder: '/Notes' }]);
    const [, second] = rows();
    await press('Remove', second);
    const asked = useDialogStore.getState().request;
    expect(asked?.kind).toBe('confirm');
    expect(asked?.options.title).toBe('Stop synchronizing with cloud.example.com?');
    act(() => asked?.kind === 'confirm' && asked.resolve(false));
    await settled();
    expect(remove).not.toHaveBeenCalled();

    await press('Remove', second);
    const again = useDialogStore.getState().request;
    act(() => again?.kind === 'confirm' && again.resolve(true));
    await settled();
    expect(remove).toHaveBeenCalledWith('webdav-1');
    expect(onStorages).toHaveBeenLastCalledWith([storage({})]);
    expect(onNotice).toHaveBeenLastCalledWith({
      text: 'This library is no longer synchronized with cloud.example.com. What is there was left as it is.',
      error: false,
    });
  });
});
