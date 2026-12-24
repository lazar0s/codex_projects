import type { AppSettings, Band, Setlist, Song, SyncOutboxEntry } from '../types/models';

export interface SyncPushResult {
  syncedIds: string[];
  failedIds: string[];
  serverTimestamp: string;
}

export interface SyncPullResult {
  songs: Song[];
  setlists: Setlist[];
  bands: Band[];
  serverTimestamp: string;
}

/**
 * Plug-in interface for future cloud sync backends (Supabase, Cloudflare Workers + D1, etc.).
 * Swap RemoteSyncAdapterStub in syncEngine.ts without changing any UI component.
 */
export interface SyncAdapter {
  readonly name: string;
  isConfigured(): boolean;
  push(entries: SyncOutboxEntry[]): Promise<SyncPushResult>;
  pull(since: string | null): Promise<SyncPullResult>;
}

export interface BandShareBundle {
  schemaVersion: 1 | 2;
  kind?: 'personal';
  preferences?: Partial<AppSettings>;
  sourceApp: 'setlist-studio';
  exportedAt: string;
  label?: string;
  bands: Band[];
  songs: Song[];
  setlists: Setlist[];
}

export interface ImportSummary {
  bandsAdded: number;
  bandsUpdated: number;
  songsAdded: number;
  songsUpdated: number;
  setlistsAdded: number;
  setlistsUpdated: number;
  skippedOlder: number;
}

export type ImportMode = 'copy' | 'merge' | 'restore';
