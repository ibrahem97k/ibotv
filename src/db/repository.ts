import { asc, desc, eq, gt, lte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAuthTable,
  adminSessions,
  channels,
  sources,
  subscriptions,
  users,
} from './schema.ts';
import type {
  ChannelCategory,
  ChannelSourceType,
  IptvSourceRecord,
  PlanId,
  SubscriptionRecord,
  TvChannel,
} from '../shared/tvTypes.ts';

export interface StoredAdminAuth {
  username: string;
  salt: string;
  hash: string;
  claimedAt: number;
}

export interface StoredAdminSession {
  tokenHash: string;
  username: string;
  expiresAt: number;
}

export interface StoredIptvSource {
  id: string;
  type: 'm3u' | 'xtream' | 'forever';
  name: string;
  serverUrl?: string;
  port?: number;
  username?: string;
  secret?: string;
  maskedCode?: string;
  playlistName?: string;
  expiresAt?: number;
  channelCount: number;
  status: 'connected' | 'pending' | 'error';
  statusNote?: string;
  createdAt: number;
  lastSyncedAt?: number;
}

const DEFAULT_CHANNELS: TvChannel[] = [
  {
    id: 'ch_k24',
    number: 1,
    name: 'Kurdistan 24',
    category: 'kurdish',
    streamUrl: 'https://d1x82nydcxndze.cloudfront.net/live/index_720p25.m3u8',
    quality: 'HD',
    active: true,
    sourceType: 'direct',
  },
  {
    id: 'ch_rudaw',
    number: 2,
    name: 'Rudaw TV',
    category: 'kurdish',
    streamUrl: 'https://live.rudaw.net/hls/rudaw-tv/master.m3u8',
    quality: 'FHD',
    active: true,
    sourceType: 'direct',
  },
  {
    id: 'ch_aje',
    number: 3,
    name: 'Al Jazeera English',
    category: 'news',
    streamUrl: 'https://live-hls-web-aje.getaj.net/AJE/index.m3u8',
    quality: 'FHD',
    active: true,
    sourceType: 'direct',
  },
  {
    id: 'ch_dw',
    number: 4,
    name: 'DW News',
    category: 'news',
    streamUrl: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8',
    quality: 'HD',
    active: true,
    sourceType: 'direct',
  },
  {
    id: 'ch_france24',
    number: 5,
    name: 'France 24',
    category: 'news',
    streamUrl: 'https://uvotv-aniview.global.ssl.fastly.net/hls/live/2120684/france24english/playlist.m3u8',
    quality: 'HD',
    active: true,
    sourceType: 'direct',
  },
  {
    id: 'ch_cinema_demo',
    number: 6,
    name: 'Cinema Test HD',
    category: 'movies',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    quality: 'FHD',
    active: true,
    sourceType: 'direct',
  },
];

function wrapDbError(context: string, error: unknown): never {
  console.error(`Database error (${context}):`, error);
  throw new Error('Database operation failed. Please try again.', { cause: error });
}

function mapChannelRow(row: typeof channels.$inferSelect): TvChannel {
  return {
    id: row.id,
    number: row.number,
    name: row.name,
    category: row.category as ChannelCategory,
    streamUrl: row.streamUrl,
    logoUrl: row.logoUrl ?? undefined,
    quality: (row.quality as 'HD' | 'FHD' | '4K') || 'HD',
    active: row.active,
    sourceType: (row.sourceType as ChannelSourceType) || 'direct',
    sourceId: row.sourceId ?? undefined,
  };
}

function mapSubscriptionRow(row: typeof subscriptions.$inferSelect): SubscriptionRecord {
  return {
    id: row.id,
    deviceCode: row.deviceCode,
    customerName: row.customerName,
    phone: row.phone ?? undefined,
    plan: row.plan as PlanId,
    deviceType: (row.deviceType as 'mobile' | 'tv' | 'desktop') || 'mobile',
    notes: row.notes ?? undefined,
    createdAt: row.createdAt,
    activatedAt: row.activatedAt,
    expiresAt: row.expiresAt,
    suspended: row.suspended,
    lastSeenAt: row.lastSeenAt,
  };
}

function mapSourceRow(row: typeof sources.$inferSelect): StoredIptvSource {
  return {
    id: row.id,
    type: row.type as 'm3u' | 'xtream' | 'forever',
    name: row.name,
    serverUrl: row.serverUrl ?? undefined,
    port: row.port ?? undefined,
    username: row.username ?? undefined,
    secret: row.secret ?? undefined,
    maskedCode: row.maskedCode ?? undefined,
    playlistName: row.playlistName ?? undefined,
    expiresAt: row.expiresAt ?? undefined,
    channelCount: row.channelCount,
    status: (row.status as 'connected' | 'pending' | 'error') || 'pending',
    statusNote: row.statusNote ?? undefined,
    createdAt: row.createdAt,
    lastSyncedAt: row.lastSyncedAt ?? undefined,
  };
}

export function toPublicSourceRecord(src: StoredIptvSource, liveCount: number): IptvSourceRecord {
  return {
    id: src.id,
    type: src.type,
    name: src.name,
    serverUrl: src.serverUrl,
    port: src.port,
    username: src.username,
    hasSecret: Boolean(src.secret),
    maskedCode: src.maskedCode,
    playlistName: src.playlistName,
    expiresAt: src.expiresAt,
    channelCount: liveCount > 0 ? liveCount : src.channelCount,
    status: src.status,
    statusNote: src.statusNote,
    createdAt: src.createdAt,
    lastSyncedAt: src.lastSyncedAt,
  };
}

// --- Firebase Users ---
export async function upsertFirebaseUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    return result[0];
  } catch (error) {
    wrapDbError('upsertFirebaseUser', error);
  }
}

// --- Admin Auth ---
export async function getAdminAuthRecord(): Promise<StoredAdminAuth | null> {
  try {
    const rows = await db.select().from(adminAuthTable).where(eq(adminAuthTable.id, 1)).limit(1);
    if (!rows[0]) return null;
    return {
      username: rows[0].username,
      salt: rows[0].salt,
      hash: rows[0].hash,
      claimedAt: rows[0].claimedAt,
    };
  } catch (error) {
    wrapDbError('getAdminAuthRecord', error);
  }
}

export async function saveAdminAuthRecord(record: StoredAdminAuth): Promise<void> {
  try {
    await db
      .insert(adminAuthTable)
      .values({
        id: 1,
        username: record.username,
        salt: record.salt,
        hash: record.hash,
        claimedAt: record.claimedAt,
      })
      .onConflictDoUpdate({
        target: adminAuthTable.id,
        set: {
          username: record.username,
          salt: record.salt,
          hash: record.hash,
          claimedAt: record.claimedAt,
        },
      });
  } catch (error) {
    wrapDbError('saveAdminAuthRecord', error);
  }
}

// --- Persisted Admin Sessions ---
export async function createAdminSessionRow(session: StoredAdminSession): Promise<void> {
  try {
    await db.insert(adminSessions).values(session);
    // Clean expired sessions opportunistically
    await db.delete(adminSessions).where(lte(adminSessions.expiresAt, Date.now()));
  } catch (error) {
    wrapDbError('createAdminSessionRow', error);
  }
}

export async function getAdminSessionByHash(tokenHash: string): Promise<StoredAdminSession | null> {
  try {
    const now = Date.now();
    const rows = await db
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.tokenHash, tokenHash))
      .limit(1);
    const row = rows[0];
    if (!row || row.expiresAt <= now) return null;
    return {
      tokenHash: row.tokenHash,
      username: row.username,
      expiresAt: row.expiresAt,
    };
  } catch (error) {
    wrapDbError('getAdminSessionByHash', error);
  }
}

export async function deleteAdminSessionByHash(tokenHash: string): Promise<void> {
  try {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
  } catch (error) {
    wrapDbError('deleteAdminSessionByHash', error);
  }
}

export async function listActiveAdminSessionHashes(): Promise<Set<string>> {
  try {
    const now = Date.now();
    const rows = await db
      .select({ tokenHash: adminSessions.tokenHash })
      .from(adminSessions)
      .where(gt(adminSessions.expiresAt, now));
    return new Set(rows.map((r) => r.tokenHash));
  } catch (error) {
    wrapDbError('listActiveAdminSessionHashes', error);
  }
}

export async function purgeExpiredSessions(): Promise<void> {
  try {
    await db.delete(adminSessions).where(lte(adminSessions.expiresAt, Date.now()));
  } catch (error) {
    wrapDbError('purgeExpiredSessions', error);
  }
}

// --- Channels ---
let channelsSeeded = false;
export async function listChannels(): Promise<TvChannel[]> {
  try {
    let rows = await db.select().from(channels).orderBy(asc(channels.number));
    if (rows.length === 0 && !channelsSeeded) {
      channelsSeeded = true;
      await db
        .insert(channels)
        .values(
          DEFAULT_CHANNELS.map((c) => ({
            id: c.id,
            number: c.number,
            name: c.name,
            category: c.category,
            streamUrl: c.streamUrl,
            logoUrl: c.logoUrl ?? null,
            quality: c.quality,
            active: c.active,
            sourceType: c.sourceType ?? 'direct',
            sourceId: c.sourceId ?? null,
          })),
        )
        .onConflictDoNothing();
      rows = await db.select().from(channels).orderBy(asc(channels.number));
    }
    return rows.map(mapChannelRow);
  } catch (error) {
    wrapDbError('listChannels', error);
  }
}

export async function insertChannel(ch: TvChannel): Promise<TvChannel> {
  try {
    const [row] = await db
      .insert(channels)
      .values({
        id: ch.id,
        number: ch.number,
        name: ch.name,
        category: ch.category,
        streamUrl: ch.streamUrl,
        logoUrl: ch.logoUrl ?? null,
        quality: ch.quality,
        active: ch.active,
        sourceType: ch.sourceType ?? 'direct',
        sourceId: ch.sourceId ?? null,
      })
      .returning();
    return mapChannelRow(row);
  } catch (error) {
    wrapDbError('insertChannel', error);
  }
}

export async function updateChannelById(id: string, patch: Partial<TvChannel>): Promise<TvChannel | null> {
  try {
    const updateSet: Partial<typeof channels.$inferInsert> = {};
    if (patch.name !== undefined) updateSet.name = patch.name;
    if (patch.number !== undefined) updateSet.number = patch.number;
    if (patch.category !== undefined) updateSet.category = patch.category;
    if (patch.streamUrl !== undefined) updateSet.streamUrl = patch.streamUrl;
    if ('logoUrl' in patch) updateSet.logoUrl = patch.logoUrl ?? null;
    if (patch.quality !== undefined) updateSet.quality = patch.quality;
    if (patch.active !== undefined) updateSet.active = patch.active;

    const [row] = await db.update(channels).set(updateSet).where(eq(channels.id, id)).returning();
    return row ? mapChannelRow(row) : null;
  } catch (error) {
    wrapDbError('updateChannelById', error);
  }
}

export async function deleteChannelById(id: string): Promise<boolean> {
  try {
    const deleted = await db.delete(channels).where(eq(channels.id, id)).returning({ id: channels.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteChannelById', error);
  }
}

export async function replaceChannelsForSource(
  sourceId: string,
  sourceType: 'm3u' | 'xtream' | 'forever',
  items: Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }>,
): Promise<number> {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(channels).where(eq(channels.sourceId, sourceId));
      if (items.length === 0) return;
      const existing = await tx.select({ number: channels.number }).from(channels);
      let nextNum = existing.reduce((m, c) => Math.max(m, c.number), 0) + 1;
      await tx.insert(channels).values(
        items.map((item) => ({
          id: item.id,
          number: nextNum++,
          name: item.name,
          category: item.category,
          streamUrl: item.streamUrl,
          logoUrl: item.logoUrl ?? null,
          quality: 'HD',
          active: true,
          sourceType,
          sourceId,
        })),
      );
    });
    return items.length;
  } catch (error) {
    wrapDbError('replaceChannelsForSource', error);
  }
}

// --- Subscriptions ---
export async function listSubscriptions(): Promise<SubscriptionRecord[]> {
  try {
    const rows = await db.select().from(subscriptions).orderBy(desc(subscriptions.createdAt));
    return rows.map(mapSubscriptionRow);
  } catch (error) {
    wrapDbError('listSubscriptions', error);
  }
}

export async function findSubscriptionByDeviceCode(deviceCode: string): Promise<SubscriptionRecord | null> {
  try {
    const rows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.deviceCode, deviceCode))
      .limit(1);
    return rows[0] ? mapSubscriptionRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findSubscriptionByDeviceCode', error);
  }
}

export async function findSubscriptionById(id: string): Promise<SubscriptionRecord | null> {
  try {
    const rows = await db.select().from(subscriptions).where(eq(subscriptions.id, id)).limit(1);
    return rows[0] ? mapSubscriptionRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findSubscriptionById', error);
  }
}

export async function upsertSubscription(record: SubscriptionRecord): Promise<SubscriptionRecord> {
  try {
    const [row] = await db
      .insert(subscriptions)
      .values({
        id: record.id,
        deviceCode: record.deviceCode,
        customerName: record.customerName,
        phone: record.phone ?? null,
        plan: record.plan,
        deviceType: record.deviceType,
        notes: record.notes ?? null,
        createdAt: record.createdAt,
        activatedAt: record.activatedAt,
        expiresAt: record.expiresAt,
        suspended: record.suspended,
        lastSeenAt: record.lastSeenAt,
      })
      .onConflictDoUpdate({
        target: subscriptions.deviceCode,
        set: {
          customerName: record.customerName,
          phone: record.phone ?? null,
          plan: record.plan,
          deviceType: record.deviceType,
          notes: record.notes ?? null,
          activatedAt: record.activatedAt,
          expiresAt: record.expiresAt,
          suspended: record.suspended,
          lastSeenAt: record.lastSeenAt,
        },
      })
      .returning();
    return mapSubscriptionRow(row);
  } catch (error) {
    wrapDbError('upsertSubscription', error);
  }
}

export async function updateSubscriptionById(
  id: string,
  patch: Partial<SubscriptionRecord>,
): Promise<SubscriptionRecord | null> {
  try {
    const setObj: Partial<typeof subscriptions.$inferInsert> = {};
    if (patch.customerName !== undefined) setObj.customerName = patch.customerName;
    if ('phone' in patch) setObj.phone = patch.phone ?? null;
    if ('notes' in patch) setObj.notes = patch.notes ?? null;
    if (patch.plan !== undefined) setObj.plan = patch.plan;
    if (patch.activatedAt !== undefined) setObj.activatedAt = patch.activatedAt;
    if (patch.expiresAt !== undefined) setObj.expiresAt = patch.expiresAt;
    if (patch.suspended !== undefined) setObj.suspended = patch.suspended;
    if (patch.lastSeenAt !== undefined) setObj.lastSeenAt = patch.lastSeenAt;

    const [row] = await db.update(subscriptions).set(setObj).where(eq(subscriptions.id, id)).returning();
    return row ? mapSubscriptionRow(row) : null;
  } catch (error) {
    wrapDbError('updateSubscriptionById', error);
  }
}

export async function touchSubscriptionLastSeen(deviceCode: string, ts: number): Promise<void> {
  try {
    await db
      .update(subscriptions)
      .set({ lastSeenAt: ts })
      .where(eq(subscriptions.deviceCode, deviceCode));
  } catch {
    // Non-fatal background update
  }
}

export async function deleteSubscriptionById(id: string): Promise<SubscriptionRecord | null> {
  try {
    const [removed] = await db.delete(subscriptions).where(eq(subscriptions.id, id)).returning();
    return removed ? mapSubscriptionRow(removed) : null;
  } catch (error) {
    wrapDbError('deleteSubscriptionById', error);
  }
}

// --- IPTV Sources ---
export async function listSources(): Promise<StoredIptvSource[]> {
  try {
    const rows = await db.select().from(sources).orderBy(desc(sources.createdAt));
    return rows.map(mapSourceRow);
  } catch (error) {
    wrapDbError('listSources', error);
  }
}

export async function findSourceById(id: string): Promise<StoredIptvSource | null> {
  try {
    const rows = await db.select().from(sources).where(eq(sources.id, id)).limit(1);
    return rows[0] ? mapSourceRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('findSourceById', error);
  }
}

export async function insertSource(src: StoredIptvSource): Promise<StoredIptvSource> {
  try {
    const [row] = await db
      .insert(sources)
      .values({
        id: src.id,
        type: src.type,
        name: src.name,
        serverUrl: src.serverUrl ?? null,
        port: src.port ?? null,
        username: src.username ?? null,
        secret: src.secret ?? null,
        maskedCode: src.maskedCode ?? null,
        playlistName: src.playlistName ?? null,
        expiresAt: src.expiresAt ?? null,
        channelCount: src.channelCount,
        status: src.status,
        statusNote: src.statusNote ?? null,
        createdAt: src.createdAt,
        lastSyncedAt: src.lastSyncedAt ?? null,
      })
      .returning();
    return mapSourceRow(row);
  } catch (error) {
    wrapDbError('insertSource', error);
  }
}

export async function updateSourceById(
  id: string,
  patch: Partial<StoredIptvSource>,
): Promise<StoredIptvSource | null> {
  try {
    const setObj: Partial<typeof sources.$inferInsert> = {};
    if (patch.channelCount !== undefined) setObj.channelCount = patch.channelCount;
    if ('expiresAt' in patch) setObj.expiresAt = patch.expiresAt ?? null;
    if (patch.status !== undefined) setObj.status = patch.status;
    if ('statusNote' in patch) setObj.statusNote = patch.statusNote ?? null;
    if ('lastSyncedAt' in patch) setObj.lastSyncedAt = patch.lastSyncedAt ?? null;

    const [row] = await db.update(sources).set(setObj).where(eq(sources.id, id)).returning();
    return row ? mapSourceRow(row) : null;
  } catch (error) {
    wrapDbError('updateSourceById', error);
  }
}

export async function deleteSourceAndChannels(id: string): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const deleted = await tx.delete(sources).where(eq(sources.id, id)).returning({ id: sources.id });
      if (deleted.length === 0) return false;
      await tx.delete(channels).where(eq(channels.sourceId, id));
      return true;
    });
  } catch (error) {
    wrapDbError('deleteSourceAndChannels', error);
  }
}
