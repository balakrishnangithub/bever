import { invoke } from '@tauri-apps/api/core';

import type {
  AppInfo,
  DayCount,
  EvernoteAccount,
  EvernoteImportReport,
  ExportScope,
  ImportOutcome,
  ImportRequest,
  LinkGraph,
  ListedNote,
  Note,
  NoteDate,
  NoteFilter,
  NoteOrganizationAction,
  NotePage,
  NoteVersion,
  OcrStatus,
  Overview,
  PCloudStatus,
  StorageStatus,
  PickedFile,
  Resource,
  SaveNote,
  SavedNote,
  SettingKey,
  Settings,
  ShortcutTarget,
  SyncFolderView,
  SyncRun,
  SyncStatus,
  ThumbnailChoice,
} from '../types';
import { browserApi } from './browserApi';
import { demoResourceUrl } from './demoResources';

/**
 * Everything the interface can ask of the native side. No call carries a
 * file path: files are chosen in native dialogs that the native side opens.
 */
export interface BeverApi {
  bootstrap: () => Promise<Overview>;
  listNotes: (filter: NoteFilter) => Promise<NotePage>;
  /**
   * How many notes of the listing `filter` gives have each tag, by the
   * tag's id: of the whole listing, not of a page of it. A tag that none
   * of them has is left out.
   */
  listingTags: (filter: NoteFilter) => Promise<Record<string, number>>;
  /** Every note of the listing `filter` gives, whatever page it asks for, in no order. */
  listedNotes: (filter: NoteFilter) => Promise<ListedNote[]>;
  /**
   * How many notes of the listing `filter` gives were made, or last
   * changed, on each day that has one, the earliest day first.
   */
  notesByDay: (filter: NoteFilter, date: NoteDate) => Promise<DayCount[]>;
  getNote: (id: string) => Promise<Note>;
  /** The titles of the notes with these ids, by id; an id that is no note's is left out. */
  noteTitles: (ids: string[]) => Promise<Record<string, string>>;
  /**
   * The notes that are joined by links, and the links: the trash, and links
   * to notes that are gone, left out.
   */
  linkGraph: () => Promise<LinkGraph>;
  createNote: (notebookId: string | null) => Promise<Note>;
  saveNote: (input: SaveNote) => Promise<SavedNote>;
  setNotesTrashed: (noteIds: string[], trashed: boolean) => Promise<number>;
  deleteNotesPermanently: (noteIds: string[]) => Promise<number>;
  emptyTrash: () => Promise<number>;
  createNotebook: (name: string, stackId: string | null) => Promise<Overview>;
  renameNotebook: (id: string, name: string) => Promise<Overview>;
  deleteNotebook: (id: string) => Promise<Overview>;
  setNotebookStack: (notebookId: string, stackId: string | null) => Promise<Overview>;
  createStack: (name: string) => Promise<Overview>;
  renameStack: (id: string, name: string) => Promise<Overview>;
  deleteStack: (id: string) => Promise<Overview>;
  createTag: (name: string, parentId: string | null) => Promise<Overview>;
  renameTag: (id: string, name: string) => Promise<Overview>;
  /** Places a tag under another, or at the top when no parent is named. */
  setTagParent: (id: string, parentId: string | null) => Promise<Overview>;
  deleteTag: (id: string) => Promise<Overview>;
  toggleShortcut: (targetType: ShortcutTarget, targetId: string, label: string) => Promise<Overview>;
  organizeNotes: (
    noteIds: string[],
    action: NoteOrganizationAction,
    notebookId: string | null,
    tags: string[],
  ) => Promise<number>;
  updateNoteTimestamps: (id: string, createdAt: number, updatedAt: number) => Promise<Note>;
  /** Chooses the picture that stands for a note in a list. Not an edit: the note keeps its date. */
  setNoteThumbnail: (id: string, choice: ThumbnailChoice) => Promise<Note>;
  /** Pins notes to the top of the notebook each is in, or takes them down. Resolves to how many changed. */
  setNotesPinned: (ids: string[], pinned: boolean) => Promise<number>;
  /**
   * Keeps the note as it is stored, before the editor changes it, and
   * returns what stands for that form: nothing, for a note with nothing
   * in it.
   */
  keepNoteVersion: (id: string) => Promise<number | null>;
  /** The forms kept of a note, the newest first. */
  noteVersions: (id: string) => Promise<NoteVersion[]>;
  /** Makes a kept form the note again. */
  restoreNoteVersion: (id: string, version: number) => Promise<Note>;
  getSettings: () => Promise<Settings>;
  setSetting: (key: SettingKey, enabled: boolean) => Promise<Settings>;
  appInfo: () => Promise<AppInfo>;
  /** Opens the native file dialog. Resolves to an empty list when cancelled. */
  pickEnexFiles: () => Promise<PickedFile[]>;
  importEnex: (importId: string, files: ImportRequest[]) => Promise<ImportOutcome[]>;
  cancelImport: () => Promise<void>;
  /** The accounts the Evernote application keeps on this computer. */
  evernoteAccounts: () => Promise<EvernoteAccount[]>;
  /**
   * Imports notebooks of an account, all of them when none are named. With
   * `withoutMissing`, a note whose attachments Evernote does not all have is
   * imported without those instead of being left out.
   */
  importEvernote: (
    importId: string,
    userId: string,
    notebookIds: string[] | null,
    withoutMissing: boolean,
  ) => Promise<EvernoteImportReport>;
  /** Opens the native file dialog and stores the chosen files as attachments. */
  attachFiles: (noteId: string) => Promise<Resource[]>;
  /** Stores a pasted or dropped file as an attachment. */
  attachBlob: (noteId: string, file: Blob, fileName: string) => Promise<Resource>;
  /** Resolves to the number of notes written, or null when cancelled. */
  exportNotes: (exportId: string, scope: ExportScope, suggestedName: string) => Promise<number | null>;
  cancelExport: () => Promise<void>;
  /** Resolves to false when the save dialog was cancelled. */
  saveAttachment: (resourceId: string) => Promise<boolean>;
  openAttachment: (resourceId: string) => Promise<void>;
  /** Android's sheet for sharing; a computer has none, and is not offered it. */
  shareAttachment: (resourceId: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  ocrStatus: () => Promise<OcrStatus>;
  /** Tells the native side that unsaved work is stored and the window may close. */
  finishClose: () => Promise<void>;
  syncNow: () => Promise<SyncStatus>;
  syncStatus: () => Promise<SyncStatus>;
  /** Stops the run that is going; what it transferred stays. */
  stopSync: () => Promise<SyncStatus>;
  /** The latest runs, newest first. */
  syncHistory: () => Promise<SyncRun[]>;
  /** What is in a folder of the storage; `/` is its top. */
  /** The storages this library is synchronized with. */
  storages: () => Promise<StorageStatus[]>;
  /** Makes a WebDAV folder one of them, once the server has taken the sign-in. */
  addWebdavStorage: (address: string, user: string, password: string) => Promise<StorageStatus>;
  /**
   * Signs in to Google Drive in the browser and makes it one of them. On
   * Android the answer comes later, by an event, and this resolves to null.
   */
  connectGoogleDrive: () => Promise<StorageStatus | null>;
  /** Abandons a sign-in to Google that is still waiting. */
  cancelGoogleConnect: () => Promise<void>;
  /** Stops synchronizing with one. Nothing is changed there. */
  removeStorage: (id: string) => Promise<StorageStatus[]>;
  lookAtSyncFolder: (storage: string, path: string) => Promise<SyncFolderView>;
  /** Settles the folder the library is kept in: a new one, or one that holds a library. */
  chooseSyncFolder: (storage: string, path: string, existing: boolean) => Promise<StorageStatus[]>;
  pcloudStatus: () => Promise<PCloudStatus>;
  connectPcloud: () => Promise<PCloudStatus>;
  cancelPcloudConnect: () => Promise<PCloudStatus>;
  connectPcloudToken: (accessToken: string, hostname: string) => Promise<PCloudStatus>;
  /**
   * Removes the library, the pCloud login, and the interface's preferences
   * from this device. The application ends; nothing changes in pCloud.
   */
  eraseLocalData: () => Promise<void>;
}

export const isNative = '__TAURI_INTERNALS__' in window;
export const isAndroid = isNative && /Android/i.test(navigator.userAgent);

/**
 * The file as base64. The browser's own encoder does it: a loop in script
 * takes ten times as long, which is seconds for a photograph on a phone.
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.onload = () => {
      // A data address: everything after its first comma is the base64.
      const address = typeof reader.result === 'string' ? reader.result : '';
      resolve(address.slice(address.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
}

const tauriApi: BeverApi = {
  bootstrap: () => invoke('bootstrap'),
  listNotes: (filter) => invoke('list_notes', { filter }),
  listingTags: (filter) => invoke('listing_tags', { filter }),
  listedNotes: (filter) => invoke('listed_notes', { filter }),
  notesByDay: (filter, date) => invoke('notes_by_day', { filter, date }),
  getNote: (id) => invoke('get_note', { id }),
  noteTitles: (ids) => invoke('note_titles', { ids }),
  linkGraph: () => invoke('link_graph'),
  createNote: (notebookId) => invoke('create_note', { notebookId }),
  saveNote: (input) => invoke('save_note', { input }),
  setNotesTrashed: (noteIds, trashed) => invoke('set_notes_trashed', { noteIds, trashed }),
  deleteNotesPermanently: (noteIds) => invoke('delete_notes_permanently', { noteIds }),
  emptyTrash: () => invoke('empty_trash'),
  createNotebook: (name, stackId) => invoke('create_notebook', { name, stackId }),
  renameNotebook: (id, name) => invoke('rename_notebook', { id, name }),
  deleteNotebook: (id) => invoke('delete_notebook', { id }),
  setNotebookStack: (notebookId, stackId) => invoke('set_notebook_stack', { notebookId, stackId }),
  createStack: (name) => invoke('create_stack', { name }),
  renameStack: (id, name) => invoke('rename_stack', { id, name }),
  deleteStack: (id) => invoke('delete_stack', { id }),
  createTag: (name, parentId) => invoke('create_tag', { name, parentId }),
  renameTag: (id, name) => invoke('rename_tag', { id, name }),
  setTagParent: (id, parentId) => invoke('set_tag_parent', { id, parentId }),
  deleteTag: (id) => invoke('delete_tag', { id }),
  toggleShortcut: (targetType, targetId, label) => invoke('toggle_shortcut', { targetType, targetId, label }),
  organizeNotes: (noteIds, action, notebookId, tags) =>
    invoke('organize_notes', { noteIds, action, notebookId, tags }),
  keepNoteVersion: (id) => invoke('keep_note_version', { id }),
  noteVersions: (id) => invoke('note_versions', { id }),
  restoreNoteVersion: (id, version) => invoke('restore_note_version', { id, version }),
  updateNoteTimestamps: (id, createdAt, updatedAt) =>
    invoke('update_note_timestamps', { id, createdAt, updatedAt }),
  setNoteThumbnail: (id, choice) => invoke('set_note_thumbnail', { id, choice }),
  setNotesPinned: (ids, pinned) => invoke('set_notes_pinned', { ids, pinned }),
  getSettings: () => invoke('get_settings'),
  setSetting: (key, enabled) => invoke('set_setting', { key, enabled }),
  appInfo: () => invoke('app_info'),
  pickEnexFiles: () => invoke('pick_enex_files'),
  importEnex: (importId, files) => invoke('import_enex', { importId, files }),
  cancelImport: () => invoke('cancel_import'),
  evernoteAccounts: () => invoke('evernote_local_overview'),
  importEvernote: (importId, userId, notebookIds, withoutMissing) =>
    invoke('import_evernote_local', { importId, userId, notebookIds, withoutMissing }),
  attachFiles: (noteId) => invoke('attach_files', { noteId }),
  attachBlob: async (noteId, file, fileName) => {
    // Android's bridge cannot carry raw bytes, so it gets base64 in JSON.
    if (isAndroid) {
      return invoke('attach_bytes', {
        noteId,
        fileName,
        mime: file.type || null,
        data: await blobToBase64(file),
      });
    }
    return invoke('attach_bytes', new Uint8Array(await file.arrayBuffer()), {
      headers: {
        'x-note-id': encodeURIComponent(noteId),
        'x-file-name': encodeURIComponent(fileName),
        'x-mime': encodeURIComponent(file.type),
      },
    });
  },
  exportNotes: (exportId, scope, suggestedName) => invoke('export_notes', { exportId, scope, suggestedName }),
  cancelExport: () => invoke('cancel_export'),
  saveAttachment: (resourceId) => invoke('save_attachment', { resourceId }),
  openAttachment: (resourceId) => invoke('open_attachment', { resourceId }),
  shareAttachment: (resourceId) => invoke('share_attachment', { resourceId }),
  openExternalUrl: (url) => invoke('open_external_url', { url }),
  ocrStatus: () => invoke('ocr_status'),
  finishClose: () => invoke('finish_close'),
  syncNow: () => invoke('sync_now'),
  syncStatus: () => invoke('sync_status'),
  stopSync: () => invoke('stop_sync'),
  syncHistory: () => invoke('sync_history'),
  storages: () => invoke('storages'),
  addWebdavStorage: (address, user, password) => invoke('add_webdav_storage', { address, user, password }),
  connectGoogleDrive: () => invoke('connect_google_drive'),
  cancelGoogleConnect: () => invoke('cancel_google_connect'),
  removeStorage: (id) => invoke('remove_storage', { id }),
  lookAtSyncFolder: (storage, path) => invoke('look_at_sync_folder', { storage, path }),
  chooseSyncFolder: (storage, path, existing) => invoke('choose_sync_folder', { storage, path, existing }),
  pcloudStatus: () => invoke('pcloud_status'),
  connectPcloud: () => invoke('connect_pcloud'),
  cancelPcloudConnect: () => invoke('cancel_pcloud_connect'),
  connectPcloudToken: (accessToken, hostname) => invoke('connect_pcloud_token', { accessToken, hostname }),
  eraseLocalData: () => invoke('erase_local_data'),
};

export const api: BeverApi = isNative ? tauriApi : browserApi;

/**
 * Whether notes can be read from the Evernote application itself: on a
 * computer, where that application runs. The demonstration offers it when
 * asked to, so that the screens can be looked at.
 */
export const canImportFromEvernote = isNative
  ? !isAndroid
  : new URLSearchParams(window.location.search).has('demoEvernote');

/** Address of a small version of a picture, for the list of notes. */
export function thumbnailUrl(sha256: string): string {
  if (!isNative) return demoResourceUrl(sha256);
  return window.location.protocol === 'http:'
    ? `http://bever.localhost/thumb/${encodeURIComponent(sha256)}`
    : `bever://localhost/thumb/${encodeURIComponent(sha256)}`;
}

/** Address of what a note draws of a picture: its file, or a smaller picture made of a very large photograph. */
export function shownUrl(reference: string): string {
  if (!isNative) return demoResourceUrl(reference);
  return resourceUrl('').concat('shown/', encodeURIComponent(reference));
}

/** Address of an attachment, named by the hash its `<en-media>` carries. */
export function resourceUrl(reference: string): string {
  if (!isNative) return demoResourceUrl(reference);
  return window.location.protocol === 'http:'
    ? `http://bever.localhost/${encodeURIComponent(reference)}`
    : `bever://localhost/${encodeURIComponent(reference)}`;
}
