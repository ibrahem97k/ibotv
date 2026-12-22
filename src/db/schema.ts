import { bigint, boolean, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('viewer'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const adminAuthTable = pgTable('admin_auth', {
  id: integer('id').primaryKey(),
  username: text('username').notNull(),
  salt: text('salt').notNull(),
  hash: text('hash').notNull(),
  claimedAt: bigint('claimed_at', { mode: 'number' }).notNull(),
});

export const adminSessions = pgTable('admin_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  username: text('username').notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
});

export const channels = pgTable('channels', {
  id: text('id').primaryKey(),
  number: integer('number').notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  streamUrl: text('stream_url').notNull(),
  logoUrl: text('logo_url'),
  quality: text('quality').notNull().default('HD'),
  active: boolean('active').notNull().default(true),
  sourceType: text('source_type').notNull().default('direct'),
  sourceId: text('source_id'),
});

export const subscriptions = pgTable('subscriptions', {
  id: text('id').primaryKey(),
  deviceCode: text('device_code').notNull().unique(),
  customerName: text('customer_name').notNull(),
  phone: text('phone'),
  plan: text('plan').notNull(),
  deviceType: text('device_type').notNull().default('mobile'),
  notes: text('notes'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  activatedAt: bigint('activated_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  suspended: boolean('suspended').notNull().default(false),
  lastSeenAt: bigint('last_seen_at', { mode: 'number' }).notNull(),
});

export const sources = pgTable('sources', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  name: text('name').notNull(),
  serverUrl: text('server_url'),
  port: integer('port'),
  username: text('username'),
  secret: text('secret'),
  maskedCode: text('masked_code'),
  playlistName: text('playlist_name'),
  expiresAt: bigint('expires_at', { mode: 'number' }),
  channelCount: integer('channel_count').notNull().default(0),
  status: text('status').notNull().default('pending'),
  statusNote: text('status_note'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  lastSyncedAt: bigint('last_synced_at', { mode: 'number' }),
});
