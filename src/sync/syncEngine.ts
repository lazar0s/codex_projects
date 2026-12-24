import { db } from '../db/database';
import { updateSettings } from '../db/repository';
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
      const accepted = new Set(pushResult.syncedIds);
      const rejected = new Set(pushResult.failedIds);
      const pullResult = await this.adapter.pull(settings?.lastSyncedAt ?? null);
      await db.transaction(
        'rw',
        [db.songs, db.setlists, db.bands, db.syncOutbox, db.settings],
        async () => {
          for (const sent of pendingEntries) {
            if (!accepted.has(sent.id) || rejected.has(sent.id)) continue;
            const current = await db.syncOutbox.get(sent.id);
            if (
              !current ||
              current.payloadVersion !== sent.payloadVersion ||
              current.operation !== sent.operation
            )
              continue;
            const table =
              sent.entityType === 'song'
                ? db.songs
                : sent.entityType === 'setlist'
                  ? db.setlists
                  : db.bands;
            const local = await table.get(sent.entityId);
            if (local?.version !== sent.payloadVersion) continue;
            await db.syncOutbox.delete(sent.id);
            await table.update(sent.entityId, { syncStatus: 'synced' });
          }
          // Never allow a pull to erase a pending edit, deletion or a newer revision.
          for (const [type, table, rows] of [
            ['band', db.bands, pullResult.bands],
            ['song', db.songs, pullResult.songs],
            ['setlist', db.setlists, pullResult.setlists],
          ] as const) {
            for (const row of rows) {
              const local = await table.get(row.id);
              if (
                await db.syncOutbox
                  .where('[entityType+entityId]')
                  .equals([type, row.id])
                  .first()
              )
                continue;
              if (
                local &&
                (local.version >= row.version ||
                  Date.parse(local.updatedAt) > Date.parse(row.updatedAt))
              )
                continue;
              const synced = { ...row, syncStatus: 'synced' as const };
              if ('items' in synced) await db.setlists.put(synced);
              else if ('content' in synced) await db.songs.put(synced);
              else await db.bands.put(synced);
            }
          }
          await updateSettings({ lastSyncedAt: pullResult.serverTimestamp });
        },
      );
      const remaining = await db.syncOutbox.count();
      return {
        status: rejected.size ? 'error' : 'synced',
        message: rejected.size
          ? 'Some changes could not be uploaded. Retry sync.'
          : `Synced ${accepted.size} change(s).`,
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
