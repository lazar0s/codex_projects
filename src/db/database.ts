import Dexie, { type Table } from 'dexie';
import type {
  AppSettings,
  Band,
  Setlist,
  Song,
  SyncOutboxEntry,
} from '../types/models';

export class SetlistDatabase extends Dexie {
  songs!: Table<Song, string>;
  setlists!: Table<Setlist, string>;
  bands!: Table<Band, string>;
  syncOutbox!: Table<SyncOutboxEntry, string>;
  settings!: Table<AppSettings, string>;

  constructor() {
    super('SetlistStudioDB');
    this.version(1).stores({
      songs: 'id, title, artist, key, bandId, updatedAt, deletedAt, syncStatus',
      setlists: 'id, name, gigDate, bandId, updatedAt, deletedAt, syncStatus',
      bands: 'id, name, updatedAt, deletedAt',
      syncOutbox: 'id, [entityType+entityId], createdAt',
      settings: 'id',
    });
  }
}

export const db = new SetlistDatabase();
