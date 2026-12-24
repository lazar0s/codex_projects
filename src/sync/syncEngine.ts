import { db } from '../db/database';
import { clearSyncedOutbox, updateSettings } from '../db/repository';
import type { SyncOutboxEntry } from '../types/models';
import type { SyncAdapter, SyncPullResult, SyncPushResult } from './types';

/**
 * Default local-only stub adapter. Replace with a SupabaseAdapter or
 * CloudflareWorkersAdapter implementing SyncAdapter to enable live cloud sync.
 */
export class RemoteSyncAdapterStub implements SyncAdapter {
  readonly name = 'Local-First (Cloud Ready)';

  constructor(private endpoint: string = '') {}

  isConfigured(): boolean {
    return this.endpoint.trim().length > 0;
  }

  async push(_entries: SyncOutboxEntry[]): Promise<SyncPushResult> {
    throw new Error(
      'Cloud sync endpoint is not connected yet. Connect a Supabase or Cloudflare Workers adapter in syncEngine.ts.',
    );
  }

  async pull(_since: string | null): Promise<SyncPullResult> {
    throw new Error(
      'Cloud sync endpoint is not connected yet. Use .setlist.json bundles or #share links to sync across devices today.',
    );
  }
}

export interface SyncRunResult {
  status: 'unconfigured' | 'synced' | 'error';
  message: string;
  pendingCount: number;
  syncedAt: string | null;
}

export class SyncEngine {
  constructor(private adapter: SyncAdapter = new RemoteSyncAdapterStub()) {}

  setAdapter(adapter: SyncAdapter): void {
    this.adapter = adapter;
  }

  getAdapterName(): string {
    return this.adapter.name;
  }

  isConfigured(): boolean {
    return this.adapter.isConfigured();
  }

  async getPendingCount(): Promise<number> {
    return db.syncOutbox.count();
  }

  async runSync(): Promise<SyncRunResult> {
    const pendingEntries = await db.syncOutbox.toArray();
    if (!this.adapter.isConfigured()) {
      return {
        status: 'unconfigured',
        message: `${pendingEntries.length} local change(s) queued safely in IndexedDB. Plug in a cloud SyncAdapter when ready.`,
        pendingCount: pendingEntries.length,
        syncedAt: null,
      };
    }

    try {
      const settings = await db.settings.get('singleton');
      const pushResult = await this.adapter.push(pendingEntries);
      await clearSyncedOutbox(pushResult.syncedIds);

      const pullResult = await this.adapter.pull(settings?.lastSyncedAt ?? null);
      await db.transaction('rw', [db.songs, db.setlists, db.bands], async () => {
        if (pullResult.bands.length) await db.bands.bulkPut(pullResult.bands);
        if (pullResult.songs.length) await db.songs.bulkPut(pullResult.songs);
        if (pullResult.setlists.length) await db.setlists.bulkPut(pullResult.setlists);
      });

      await updateSettings({ lastSyncedAt: pullResult.serverTimestamp });
      const remaining = await db.syncOutbox.count();
      return {
        status: 'synced',
        message: `Synced ${pushResult.syncedIds.length} change(s).`,
        pendingCount: remaining,
        syncedAt: pullResult.serverTimestamp,
      };
    } catch (err) {
      return {
        status: 'error',
        message: err instanceof Error ? err.message : 'Sync failed.',
        pendingCount: pendingEntries.length,
        syncedAt: null,
      };
    }
  }
}

export const syncEngine = new SyncEngine();
