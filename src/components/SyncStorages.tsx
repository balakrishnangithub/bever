import { CloudCheck, CloudOff, Folder } from 'lucide-react';
import { useState } from 'react';

import { api, isAndroid, isNative } from '../lib/api';
import { dialogs } from '../lib/dialogs';
import { message } from '../store/useLibraryStore';
import type { PCloudStatus, StorageStatus } from '../types';

interface Props {
  /** The storages of the library; `null` until they are known. */
  storages: StorageStatus[] | null;
  pcloud: PCloudStatus | null;
  syncRunning: boolean;
  /** What is being done to a storage, here or in Settings; nothing else is begun meanwhile. */
  busy: string | null;
  onBusy: (action: string | null) => void;
  onStorages: (storages: StorageStatus[]) => void;
  onPcloud: (status: PCloudStatus) => void;
  /** Opens the chooser of the folder the library is kept in at a storage. */
  onChooseFolder: (id: string) => void;
  onNotice: (notice: { text: string; error: boolean } | null) => void;
}

type Adding = 'pcloud' | 'gdrive' | 'webdav' | null;

/**
 * The storages a library is synchronized with: each with where the library
 * is kept in it, and the means to add one and to remove one. A library can
 * be kept in several; each then holds all of it.
 */
export function SyncStorages({
  storages,
  pcloud,
  syncRunning,
  busy,
  onBusy,
  onStorages,
  onPcloud,
  onChooseFolder,
  onNotice,
}: Props) {
  // What is being added. With no storage yet, pCloud's sign-in is shown
  // without being asked for.
  const [chosen, setChosen] = useState<Adding | undefined>(undefined);
  const [manualOpen, setManualOpen] = useState(false);
  const [token, setToken] = useState('');
  const [hostname, setHostname] = useState('api.pcloud.com');
  const [address, setAddress] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');

  const pcloudStorage = storages?.find((storage) => storage.service === 'pcloud');
  const pcloudConnected = Boolean(pcloudStorage?.connected);
  const hasGoogle = Boolean(storages?.some((storage) => storage.service === 'gdrive'));
  const adding: Adding = chosen === undefined ? (storages?.length === 0 ? 'pcloud' : null) : chosen;
  // On desktop the command waits for the browser; on Android the app is
  // reopened by a link, so the waiting state comes from the stored status.
  const connecting = busy === 'connect' || Boolean(pcloud?.authorizationPending);

  /** Does something to the storages, and shows what they are afterwards. */
  const act = async (action: string, operation: () => Promise<StorageStatus[] | undefined>) => {
    onBusy(action);
    onNotice(null);
    try {
      const now = (await operation()) ?? (await api.storages());
      onStorages(now);
      return now;
    } catch (error) {
      const text = message(error);
      // Cancelling is the user's own doing, not a failure to report.
      if (!/cancelled/i.test(text)) onNotice({ text, error: true });
      return null;
    } finally {
      onBusy(null);
    }
  };

  const connectPcloud = async (action: string, operation: () => Promise<PCloudStatus>) => {
    const now = await act(action, async () => {
      const status = await operation();
      onPcloud(status);
      if (action === 'connect' && status.authorizationPending) {
        onNotice({
          text: 'Approve Bever in your browser. Android returns to the app automatically.',
          error: false,
        });
      }
      return undefined;
    });
    const added = now?.find((storage) => storage.service === 'pcloud');
    if (!added?.connected) return;
    setToken('');
    setManualOpen(false);
    setChosen(null);
    // Connected, and nowhere to synchronize with yet: that is asked next.
    if (!added.folder) onChooseFolder(added.id);
  };

  const cancelConnect = () => {
    void api
      .cancelPcloudConnect()
      .then(onPcloud)
      // A sign-in that could not be called off ends by itself, signed in or not.
      .catch(() => undefined);
    onNotice(null);
  };

  const connectGoogle = async () => {
    onBusy('google');
    onNotice(null);
    try {
      const added = await api.connectGoogleDrive();
      if (!added) {
        // On Android the answer opens Bever again, and is told by an event.
        onNotice({
          text: 'Allow Bever in your browser. Android returns to the app by itself.',
          error: false,
        });
        return;
      }
      onStorages(await api.storages());
      setChosen(null);
      // Added, and nowhere to synchronize with yet: that is asked next.
      onChooseFolder(added.id);
    } catch (error) {
      const text = message(error);
      // Cancelling is the user's own doing, not a failure to report.
      if (!/^stopped$/i.test(text)) onNotice({ text, error: true });
    } finally {
      onBusy(null);
    }
  };

  const addWebdav = async () => {
    onBusy('webdav');
    onNotice(null);
    try {
      const added = await api.addWebdavStorage(address, user, password);
      onStorages(await api.storages());
      setAddress('');
      setUser('');
      setPassword('');
      setChosen(null);
      // Added, and nowhere to synchronize with yet: that is asked next.
      onChooseFolder(added.id);
    } catch (error) {
      onNotice({ text: message(error), error: true });
    } finally {
      onBusy(null);
    }
  };

  const remove = async (storage: StorageStatus) => {
    const confirmed = await dialogs.confirm({
      title: `Stop synchronizing with ${storage.label}?`,
      message: (
        <>
          <p>
            This device forgets {storage.label} and its sign-in. Nothing is removed there, and no note on this
            device.
          </p>
          <p>
            To synchronize with it again, add it again and choose its folder as an existing library: the two
            are then brought together, and nothing is transferred that both have.
          </p>
        </>
      ),
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!confirmed) return;
    const now = await act('remove', () => api.removeStorage(storage.id));
    if (!now) return;
    if (storage.service === 'pcloud')
      void api
        .pcloudStatus()
        .then(onPcloud)
        // Only what is shown of the sign-in is brought up to date.
        .catch(() => undefined);
    onNotice({
      text: `This library is no longer synchronized with ${storage.label}. What is there was left as it is.`,
      error: false,
    });
  };

  return (
    <>
      {storages === null ? (
        <span className="settings-pending">Checking the storages…</span>
      ) : (
        storages.length === 0 && (
          <span className="settings-pending">
            {connecting
              ? 'Waiting for you to approve Bever in your browser…'
              : 'Add a storage to enable sync.'}
          </span>
        )
      )}
      {storages && storages.length > 0 && (
        <ul className="storage-list" aria-label="Storages of this library">
          {storages.map((storage) => (
            <li key={storage.id} className="storage">
              <span className={storage.connected ? 'setting-ok' : 'setting-ok not-connected'}>
                {storage.connected ? <CloudCheck /> : <CloudOff />}
                <span>
                  <strong>{storage.label}</strong>
                  {storage.connected
                    ? `${storage.account ? ` · ${storage.account}` : ''}${
                        storage.service === 'pcloud' && pcloud ? ` · ${pcloud.hostname}` : ''
                      }`
                    : ' · the sign-in for it is not on this device'}
                </span>
                <button
                  className="text-button"
                  disabled={busy !== null || syncRunning}
                  title={
                    syncRunning
                      ? 'Stop the synchronization first, or wait until it has finished'
                      : `Stop synchronizing with ${storage.label}. Nothing is removed there.`
                  }
                  onClick={() => void remove(storage)}
                >
                  Remove
                </button>
              </span>
              {!storage.connected &&
                (storage.service === 'pcloud' ? (
                  <button
                    className="text-button"
                    disabled={busy !== null}
                    onClick={() => setChosen('pcloud')}
                  >
                    Connect pCloud again…
                  </button>
                ) : (
                  <span className="settings-pending">Remove it and add it again to go on with it.</span>
                ))}
              {storage.connected &&
                (storage.folder ? (
                  <span className="setting-ok sync-folder-line">
                    <Folder />
                    <span>
                      Kept in the {storage.label} folder <code>{storage.folder}</code>
                    </span>
                    <button
                      className="text-button"
                      disabled={busy !== null || syncRunning}
                      title={
                        syncRunning
                          ? 'Stop the synchronization first, or wait until it has finished'
                          : 'Keep this library in another folder, or join another library'
                      }
                      onClick={() => onChooseFolder(storage.id)}
                    >
                      Change…
                    </button>
                  </span>
                ) : (
                  <div className="sync-folder-unsettled">
                    <p>
                      Choose where this library is kept in {storage.label} before the first synchronization: a
                      folder of its own, or the folder of a library that is there already. One storage can
                      hold several libraries, each in its own folder.
                    </p>
                    <button
                      className="primary-action"
                      disabled={busy !== null}
                      onClick={() => onChooseFolder(storage.id)}
                    >
                      <Folder />
                      Choose folder…
                    </button>
                  </div>
                ))}
              {storage.lastSyncAt && (
                <span className="settings-pending">
                  Last synchronized {new Date(storage.lastSyncAt).toLocaleString()}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {storages && (
        <div className="settings-buttons storage-add" role="group" aria-label="Add a storage">
          {!pcloudConnected && (
            <button
              className="secondary-action"
              aria-pressed={adding === 'pcloud'}
              disabled={busy !== null && !connecting}
              onClick={() => setChosen(adding === 'pcloud' ? null : 'pcloud')}
            >
              Add pCloud
            </button>
          )}
          {!hasGoogle && (
            <button
              className="secondary-action"
              aria-pressed={adding === 'gdrive'}
              disabled={busy !== null}
              onClick={() => setChosen(adding === 'gdrive' ? null : 'gdrive')}
            >
              Add Google Drive
            </button>
          )}
          <button
            className="secondary-action"
            aria-pressed={adding === 'webdav'}
            disabled={busy !== null}
            onClick={() => setChosen(adding === 'webdav' ? null : 'webdav')}
          >
            Add WebDAV
          </button>
        </div>
      )}
      {storages && storages.length > 0 && adding === null && (
        <span className="settings-pending">
          A library can be kept in several storages. Each then holds all of it, and Sync now goes to each in
          turn; a device can use any of them, or several.
        </span>
      )}
      {adding === 'pcloud' && !pcloudConnected && (
        <div className="storage-form">
          <div className="oauth-note">
            <p>One-time pCloud app setup:</p>
            <ol className="oauth-steps">
              <li>
                Set <strong>Allow implicit grant</strong> to <strong>Allow</strong>, then click{' '}
                <strong>Save changes</strong>.
              </li>
              {!isAndroid && (
                <li>
                  Keep the redirect URI exactly <code>http://127.0.0.1:53682/</code>.
                </li>
              )}
              <li>
                Connect below and approve in the browser. pCloud returns the token and region automatically.
              </li>
            </ol>
          </div>
          <div className="settings-buttons">
            {connecting ? (
              <button className="secondary-action" onClick={cancelConnect}>
                Cancel
              </button>
            ) : (
              <button
                className="primary-action"
                disabled={!isNative || busy !== null}
                onClick={() => void connectPcloud('connect', api.connectPcloud)}
              >
                Connect with browser
              </button>
            )}
            <button
              className="secondary-action"
              disabled={!isNative || busy !== null}
              onClick={() => setManualOpen((value) => !value)}
            >
              Use access token
            </button>
          </div>
          {manualOpen && (
            <form
              className="token-form"
              onSubmit={(event) => {
                event.preventDefault();
                void connectPcloud('token', () => api.connectPcloudToken(token, hostname));
              }}
            >
              <label>
                pCloud region
                <select value={hostname} onChange={(event) => setHostname(event.target.value)}>
                  <option value="api.pcloud.com">Global (api.pcloud.com)</option>
                  <option value="eapi.pcloud.com">Europe (eapi.pcloud.com)</option>
                </select>
              </label>
              <p className="settings-pending">
                Fallback for a token pCloud already issued to you. Bever does not create tokens; browser
                connection is the recommended way to obtain one securely.
              </p>
              <label>
                Access token
                <input
                  required
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="Token is stored in your system credential vault"
                />
              </label>
              <button className="primary-action" type="submit" disabled={!token.trim() || busy !== null}>
                {busy === 'token' ? 'Connecting…' : 'Connect token'}
              </button>
            </form>
          )}
        </div>
      )}
      {adding === 'gdrive' && !hasGoogle && (
        <div className="storage-form">
          <p className="settings-pending">
            Google asks you, in your browser, to let Bever see and change the files and folders that Bever
            itself makes in your Drive. Bever asks for nothing more, and cannot see anything else that is
            there.
          </p>
          <div className="settings-buttons">
            {busy === 'google' ? (
              <>
                <span className="settings-pending">Waiting for you to allow Bever in your browser…</span>
                <button className="secondary-action" onClick={() => void api.cancelGoogleConnect()}>
                  Cancel
                </button>
              </>
            ) : (
              <button
                className="primary-action"
                disabled={(!isNative && !storages?.length) || busy !== null}
                onClick={() => void connectGoogle()}
              >
                Connect Google Drive
              </button>
            )}
          </div>
        </div>
      )}
      {adding === 'webdav' && (
        <form
          className="token-form storage-form"
          aria-label="Add a WebDAV storage"
          onSubmit={(event) => {
            event.preventDefault();
            void addWebdav();
          }}
        >
          <p className="settings-pending">
            A folder at a server that offers WebDAV, such as Nextcloud, ownCloud, Koofr, or a Synology or QNAP
            device. The server’s own instructions give the address: for Nextcloud it is{' '}
            <code>https://your.server/remote.php/dav/files/your-name/</code>.
          </p>
          <label>
            Address
            <input
              required
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="https://"
            />
          </label>
          <label>
            User name
            <input
              required
              autoComplete="off"
              spellCheck={false}
              value={user}
              onChange={(event) => setUser(event.target.value)}
            />
          </label>
          <label>
            Password
            <input
              required
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Stored in your system credential vault"
            />
          </label>
          <p className="settings-pending">
            Where the account signs in in two steps, the server makes a password for programs such as this one
            (an “app password”); use that. The address must begin with https://, except for a device on your
            own network.
          </p>
          <button
            className="primary-action"
            type="submit"
            disabled={!address.trim() || !user.trim() || !password || busy !== null}
          >
            {busy === 'webdav' ? 'Asking the server…' : 'Add storage'}
          </button>
        </form>
      )}
    </>
  );
}
