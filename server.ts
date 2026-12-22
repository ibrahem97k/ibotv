import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ChannelCategory,
  ClientWsMessage,
  DeviceAuthState,
  IptvSourceRecord,
  LiveDeviceInfo,
  LiveVisitorStats,
  PlanId,
  ServerWsMessage,
  SubscriptionRecord,
  TvChannel,
} from './src/shared/tvTypes.ts';
import { getEffectiveStatus, PLANS } from './src/shared/tvTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'tv-store.json');

interface AdminAuthHash {
  username: string;
  salt: string;
  hash: string;
  claimedAt: number;
}

interface PersistedSession {
  tokenHash: string;
  username: string;
  expiresAt: number;
}

interface StoredIptvSource {
  id: string;
  type: 'm3u' | 'xtream' | 'forever';
  name: string;
  serverUrl?: string;
  port?: number;
  username?: string;
  secret?: string; // password or Forever activation code — never returned to clients
  maskedCode?: string;
  playlistName?: string;
  expiresAt?: number;
  channelCount: number;
  status: 'connected' | 'pending' | 'error';
  statusNote?: string;
  createdAt: number;
  lastSyncedAt?: number;
}

interface StoreData {
  adminAuth: AdminAuthHash | null;
  adminSessions: PersistedSession[];
  channels: TvChannel[];
  subscriptions: SubscriptionRecord[];
  sources: StoredIptvSource[];
}

interface ConnectedSocket {
  id: string;
  ws: WebSocket;
  deviceCode: string | null;
  deviceLabel: string;
  deviceType: 'mobile' | 'tv' | 'desktop';
  requestedName?: string;
  watchingChannel?: string;
  connectedAt: number;
  isAdmin: boolean;
  adminTokenHash: string | null;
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
  },
  {
    id: 'ch_rudaw',
    number: 2,
    name: 'Rudaw TV',
    category: 'kurdish',
    streamUrl: 'https://live.rudaw.net/hls/rudaw-tv/master.m3u8',
    quality: 'FHD',
    active: true,
  },
  {
    id: 'ch_aje',
    number: 3,
    name: 'Al Jazeera English',
    category: 'news',
    streamUrl: 'https://live-hls-web-aje.getaj.net/AJE/index.m3u8',
    quality: 'FHD',
    active: true,
  },
  {
    id: 'ch_dw',
    number: 4,
    name: 'DW News',
    category: 'news',
    streamUrl: 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8',
    quality: 'HD',
    active: true,
  },
  {
    id: 'ch_france24',
    number: 5,
    name: 'France 24',
    category: 'news',
    streamUrl: 'https://uvotv-aniview.global.ssl.fastly.net/hls/live/2120684/france24english/playlist.m3u8',
    quality: 'HD',
    active: true,
  },
  {
    id: 'ch_cinema_demo',
    number: 6,
    name: 'Cinema Test HD',
    category: 'movies',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    quality: 'FHD',
    active: true,
  },
];

const VALID_CATEGORIES = new Set<ChannelCategory>(['kurdish', 'news', 'sports', 'movies', 'kids', 'general']);
const VALID_PLANS = new Set<PlanId>(['test', '1m', '3m', '6m', '1y']);
const VALID_QUALITIES = new Set<'HD' | 'FHD' | '4K'>(['HD', 'FHD', '4K']);
const DEVICE_CODE_RE = /^[A-Z0-9-]{4,14}$/;

const SESSION_COOKIE_NAME = 'ibtv_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent login

let store: StoreData = {
  adminAuth: null,
  adminSessions: [],
  channels: [...DEFAULT_CHANNELS],
  subscriptions: [],
  sources: [],
};

const sockets = new Map<string, ConnectedSocket>();
const recentPendingDevices = new Map<string, { deviceCode: string; deviceLabel: string; deviceType: 'mobile' | 'tv' | 'desktop'; requestedName?: string; lastSeenAt: number }>();

let sockSeq = 1;
const nextId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

function loadStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      store = {
        adminAuth: parsed.adminAuth ?? null,
        adminSessions: Array.isArray(parsed.adminSessions)
          ? parsed.adminSessions.filter((s) => s && typeof s.tokenHash === 'string' && s.expiresAt > Date.now())
          : [],
        channels: Array.isArray(parsed.channels) && parsed.channels.length > 0 ? parsed.channels : [...DEFAULT_CHANNELS],
        subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      };
    } else {
      saveStore();
    }
  } catch (err) {
    console.error('Failed to load store, starting with defaults:', err);
  }
}

function saveStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) {
    console.error('Failed to save store:', err);
  }
}

function sanitizeText(raw: unknown, maxLen = 60): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, maxLen);
}

function sanitizeDeviceCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const up = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14);
  return DEVICE_CODE_RE.test(up) ? up : '';
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1024) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h === 'metadata.google.internal' ||
    h.startsWith('fe80:') ||
    h.startsWith('fc') ||
    h.startsWith('fd')
  ) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function isSafeExternalHttpUrl(raw: unknown): raw is string {
  if (!isSafeHttpUrl(raw)) return false;
  try {
    const parsed = new URL(raw.trim());
    return !isBlockedHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function maskSecretCode(code: string): string {
  const clean = code.trim();
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.min(8, clean.length - 4))}${clean.slice(-4)}`;
}

function toPublicSource(src: StoredIptvSource): IptvSourceRecord {
  const liveCount = store.channels.filter((c) => c.sourceId === src.id).length;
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

async function fetchExternalText(url: string, maxBytes = 4 * 1024 * 1024): Promise<string> {
  if (!isSafeExternalHttpUrl(url)) {
    throw new Error('Blocked or invalid server URL.');
  }
  const resp = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
    headers: { 'User-Agent': 'IB-TV-Portal/1.0' },
  });
  if (resp.status >= 300 && resp.status < 400) {
    const loc = resp.headers.get('location');
    if (!loc) throw new Error('Redirect missing location.');
    const resolved = new URL(loc, url).toString();
    if (!isSafeExternalHttpUrl(resolved)) {
      throw new Error('Redirect target blocked.');
    }
    const resp2 = await fetch(resolved, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: { 'User-Agent': 'IB-TV-Portal/1.0' },
    });
    if (!resp2.ok) throw new Error(`Remote server returned HTTP ${resp2.status}.`);
    const text2 = await resp2.text();
    if (text2.length > maxBytes) throw new Error('Playlist response is too large (max 4 MB).');
    return text2;
  }
  if (!resp.ok) {
    throw new Error(`Remote server returned HTTP ${resp.status}.`);
  }
  const text = await resp.text();
  if (text.length > maxBytes) {
    throw new Error('Playlist response is too large (max 4 MB).');
  }
  return text;
}

async function syncXtreamChannels(serverUrl: string, username: string, password: string): Promise<{ channels: Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }>; expiresAt?: number; statusNote?: string }> {
  const base = serverUrl.trim().replace(/\/+$/, '');
  if (!isSafeExternalHttpUrl(base)) {
    throw new Error('Invalid or blocked Xtream server URL.');
  }
  const qUser = encodeURIComponent(username);
  const qPass = encodeURIComponent(password);

  // 1. Validate account
  const infoRaw = await fetchExternalText(`${base}/player_api.php?username=${qUser}&password=${qPass}`, 512 * 1024);
  const infoJson = JSON.parse(infoRaw) as {
    user_info?: { auth?: number | string; status?: string; exp_date?: string | number | null };
  };
  const userInfo = infoJson?.user_info;
  if (!userInfo || Number(userInfo.auth) === 0 || String(userInfo.status || '').toLowerCase() === 'expired') {
    throw new Error('Xtream authentication failed or account expired.');
  }
  const expNum = userInfo.exp_date ? Number(userInfo.exp_date) : NaN;
  const expiresAt = Number.isFinite(expNum) && expNum > 0 ? expNum * 1000 : undefined;

  // 2. Categories map (best effort)
  const catMap = new Map<string, string>();
  try {
    const catRaw = await fetchExternalText(`${base}/player_api.php?username=${qUser}&password=${qPass}&action=get_live_categories`, 1024 * 1024);
    const cats = JSON.parse(catRaw);
    if (Array.isArray(cats)) {
      for (const c of cats) {
        if (c && c.category_id !== undefined && typeof c.category_name === 'string') {
          catMap.set(String(c.category_id), c.category_name);
        }
      }
    }
  } catch {
    // continue without category names
  }

  // 3. Live streams
  const streamsRaw = await fetchExternalText(`${base}/player_api.php?username=${qUser}&password=${qPass}&action=get_live_streams`, 4 * 1024 * 1024);
  const streams = JSON.parse(streamsRaw);
  if (!Array.isArray(streams)) {
    throw new Error('Invalid live streams response from Xtream server.');
  }

  const imported: Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
  for (const s of streams) {
    if (!s || s.stream_id === undefined) continue;
    const id = encodeURIComponent(String(s.stream_id));
    const ext = s.container_extension === 'ts' ? 'm3u8' : 'm3u8';
    const streamUrl = `${base}/live/${qUser}/${qPass}/${id}.${ext}`;
    if (!isSafeHttpUrl(streamUrl)) continue;
    const catName = s.category_id !== undefined ? catMap.get(String(s.category_id)) || '' : '';
    const logoUrl = typeof s.stream_icon === 'string' && isSafeHttpUrl(s.stream_icon) ? s.stream_icon.trim() : undefined;
    imported.push({
      name: sanitizeText(s.name, 60) || `Channel ${imported.length + 1}`,
      streamUrl,
      category: inferCategory(catName || String(s.name || '')),
      logoUrl,
    });
    if (imported.length >= 500) break;
  }

  return {
    channels: imported,
    expiresAt,
    statusNote: userInfo.status ? String(userInfo.status) : 'Active',
  };
}

function replaceSourceChannels(sourceId: string, sourceType: 'm3u' | 'xtream' | 'forever', items: Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }>): number {
  store.channels = store.channels.filter((c) => c.sourceId !== sourceId);
  let nextNum = (store.channels.reduce((m, c) => Math.max(m, c.number), 0) || 0) + 1;
  for (const item of items) {
    store.channels.push({
      id: nextId('ch'),
      number: nextNum++,
      name: item.name,
      category: item.category,
      streamUrl: item.streamUrl,
      logoUrl: item.logoUrl,
      quality: 'HD',
      active: true,
      sourceType,
      sourceId,
    });
  }
  return items.length;
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function timingSafeStrEq(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

function isAdminConfigured(): boolean {
  return isEnvAdminConfigured() || Boolean(store.adminAuth);
}

function verifyAdminCredentials(username: string, password: string): boolean {
  const cleanUser = username.trim();
  if (!cleanUser || !password) return false;

  // Configured env secrets always override claimed fallback hash
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
    const userOk = timingSafeStrEq(cleanUser.toLowerCase(), envUser.toLowerCase());
    const passOk = timingSafeStrEq(password, envPass);
    return userOk && passOk;
  }

  if (store.adminAuth) {
    const userOk = timingSafeStrEq(cleanUser.toLowerCase(), store.adminAuth.username.toLowerCase());
    const { hash } = hashPassword(password, store.adminAuth.salt);
    const passOk = timingSafeStrEq(hash, store.adminAuth.hash);
    return userOk && passOk;
  }

  return false;
}

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function setSessionCookie(res: express.Response, rawToken: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function createSession(username: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const now = Date.now();
  store.adminSessions = store.adminSessions.filter((s) => s.expiresAt > now).slice(-20);
  store.adminSessions.push({
    tokenHash,
    username,
    expiresAt: now + SESSION_TTL_MS,
  });
  saveStore();
  return rawToken;
}

function getValidSession(rawToken: string | null | undefined): PersistedSession | null {
  if (!rawToken) return null;
  const targetHash = sha256Hex(rawToken);
  const now = Date.now();
  const found = store.adminSessions.find((s) => s.expiresAt > now && timingSafeStrEq(s.tokenHash, targetHash));
  return found ?? null;
}

function deleteSessionByToken(rawToken: string | null | undefined): void {
  if (!rawToken) return;
  const targetHash = sha256Hex(rawToken);
  const before = store.adminSessions.length;
  store.adminSessions = store.adminSessions.filter((s) => !timingSafeStrEq(s.tokenHash, targetHash));
  if (store.adminSessions.length !== before) {
    saveStore();
  }
}

function extractBearer(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

function extractSessionToken(req: express.Request): { token: string | null; viaCookie: boolean } {
  const bearer = extractBearer(req);
  if (bearer) return { token: bearer, viaCookie: false };
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieTok = cookies[SESSION_COOKIE_NAME] || null;
  return { token: cookieTok, viaCookie: Boolean(cookieTok) };
}

function isSameOriginOrCustomHeader(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'IBTV') return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const fwdHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim().toLowerCase();
    const host = req.headers.host?.toLowerCase();
    return Boolean((fwdHost && originHost === fwdHost) || (host && originHost === host));
  } catch {
    return false;
  }
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const { token, viaCookie } = extractSessionToken(req);
  const session = getValidSession(token);
  if (!session) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const mutating = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
  if (viaCookie && mutating && !isSameOriginOrCustomHeader(req)) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  next();
}

function buildDeviceState(deviceCode: string): DeviceAuthState {
  const now = Date.now();
  const sub = store.subscriptions.find((s) => s.deviceCode === deviceCode);
  if (!sub) {
    return {
      deviceCode,
      authorized: false,
      status: 'none',
      channels: [],
      serverTime: now,
    };
  }
  const status = getEffectiveStatus(sub, now);
  const authorized = status === 'active';
  const activeChannels = authorized
    ? store.channels.filter((c) => c.active).sort((a, b) => a.number - b.number)
    : [];

  return {
    deviceCode,
    authorized,
    status,
    subscription: {
      id: sub.id,
      customerName: sub.customerName,
      plan: sub.plan,
      activatedAt: sub.activatedAt,
      expiresAt: sub.expiresAt,
    },
    channels: activeChannels,
    serverTime: now,
  };
}

function buildLiveDevices(): LiveDeviceInfo[] {
  const now = Date.now();
  const map = new Map<string, LiveDeviceInfo>();

  // Online WebSocket devices first
  for (const sock of sockets.values()) {
    if (!sock.deviceCode) continue;
    const sub = store.subscriptions.find((s) => s.deviceCode === sock.deviceCode);
    const status = sub ? getEffectiveStatus(sub, now) : 'none';
    map.set(sock.deviceCode, {
      deviceCode: sock.deviceCode,
      deviceLabel: sock.deviceLabel,
      deviceType: sock.deviceType,
      connectedAt: sock.connectedAt,
      requestedName: sock.requestedName,
      online: true,
      subscriptionStatus: status,
      subscriptionId: sub?.id,
      expiresAt: sub?.expiresAt,
      watchingChannel: status === 'active' ? sock.watchingChannel : undefined,
    });
  }

  // Recently seen pending devices (last 30 mins) that may be waiting on mobile sleep
  for (const [code, rec] of recentPendingDevices) {
    if (now - rec.lastSeenAt > 30 * 60 * 1000) {
      recentPendingDevices.delete(code);
      continue;
    }
    if (map.has(code)) continue;
    const sub = store.subscriptions.find((s) => s.deviceCode === code);
    const status = sub ? getEffectiveStatus(sub, now) : 'none';
    map.set(code, {
      deviceCode: code,
      deviceLabel: rec.deviceLabel,
      deviceType: rec.deviceType,
      connectedAt: rec.lastSeenAt,
      requestedName: rec.requestedName,
      online: false,
      subscriptionStatus: status,
      subscriptionId: sub?.id,
      expiresAt: sub?.expiresAt,
    });
  }

  return Array.from(map.values()).sort((a, b) => Number(b.online) - Number(a.online) || b.connectedAt - a.connectedAt);
}

function sendWs(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function pushDeviceState(deviceCode: string): void {
  const payload = buildDeviceState(deviceCode);
  for (const sock of sockets.values()) {
    if (sock.deviceCode === deviceCode) {
      sendWs(sock.ws, { type: 'device:state', payload });
    }
  }
}

function broadcastChannelsUpdated(): void {
  const activeChannels = store.channels.filter((c) => c.active).sort((a, b) => a.number - b.number);
  for (const sock of sockets.values()) {
    if (!sock.deviceCode) continue;
    const sub = store.subscriptions.find((s) => s.deviceCode === sock.deviceCode);
    if (sub && getEffectiveStatus(sub) === 'active') {
      sendWs(sock.ws, { type: 'channels:updated', channels: activeChannels });
    }
  }
}

function buildLiveStats(): LiveVisitorStats {
  const now = Date.now();
  const uniqueOnline = new Set<string>();
  const watchingSet = new Set<string>();
  const waitingSet = new Set<string>();

  for (const sock of sockets.values()) {
    const key = sock.deviceCode || sock.id;
    uniqueOnline.add(key);
    const sub = sock.deviceCode ? store.subscriptions.find((s) => s.deviceCode === sock.deviceCode) : undefined;
    const isActive = Boolean(sub && getEffectiveStatus(sub, now) === 'active');
    if (isActive) {
      watchingSet.add(key);
    } else if (!sock.isAdmin) {
      waitingSet.add(key);
    }
  }

  const activeSubs = store.subscriptions.filter((s) => getEffectiveStatus(s, now) === 'active').length;
  return {
    totalOnline: uniqueOnline.size,
    watchingNow: watchingSet.size,
    waitingOnline: waitingSet.size,
    activeSubs,
  };
}

function broadcastAdminUpdates(): void {
  const devices = buildLiveDevices();
  const subscriptions = [...store.subscriptions].sort((a, b) => b.createdAt - a.createdAt);
  const stats = buildLiveStats();
  const now = Date.now();
  for (const sock of sockets.values()) {
    if (sock.isAdmin) {
      const stillValid = sock.adminTokenHash
        ? store.adminSessions.some((s) => s.expiresAt > now && s.tokenHash === sock.adminTokenHash)
        : false;
      if (!stillValid) {
        sock.isAdmin = false;
        sock.adminTokenHash = null;
        continue;
      }
      sendWs(sock.ws, { type: 'admin:devices', devices });
      sendWs(sock.ws, { type: 'admin:subscriptions', subscriptions });
      sendWs(sock.ws, { type: 'admin:stats', stats });
    }
  }
}

function inferCategory(rawGroup: string): ChannelCategory {
  const g = rawGroup.toLowerCase();
  if (g.includes('kurd') || g.includes('کورد')) return 'kurdish';
  if (g.includes('sport') || g.includes('وەرزش')) return 'sports';
  if (g.includes('news') || g.includes('هەواڵ')) return 'news';
  if (g.includes('movie') || g.includes('film') || g.includes('cinema') || g.includes('فیلم')) return 'movies';
  if (g.includes('kid') || g.includes('child') || g.includes('منداڵ')) return 'kids';
  return 'general';
}

function parseM3U(text: string): Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const results: Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
  let pendingName = '';
  let pendingGroup = '';
  let pendingLogo: string | undefined;

  for (const line of lines) {
    if (line.startsWith('#EXTINF')) {
      const logoMatch = line.match(/tvg-logo="([^"]+)"/i);
      const groupMatch = line.match(/group-title="([^"]+)"/i);
      const commaIdx = line.lastIndexOf(',');
      pendingName = commaIdx >= 0 ? sanitizeText(line.slice(commaIdx + 1), 60) : 'Channel';
      pendingGroup = groupMatch ? groupMatch[1] : '';
      pendingLogo = logoMatch && isSafeHttpUrl(logoMatch[1]) ? logoMatch[1].trim() : undefined;
    } else if (!line.startsWith('#') && isSafeHttpUrl(line)) {
      results.push({
        name: pendingName || `Channel ${results.length + 1}`,
        streamUrl: line.trim(),
        category: inferCategory(pendingGroup),
        logoUrl: pendingLogo,
      });
      pendingName = '';
      pendingGroup = '';
      pendingLogo = undefined;
      if (results.length >= 500) break;
    }
  }
  return results;
}

// Track simple login rate-limit per IP
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRate(ip: string): boolean {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  rec.count += 1;
  return rec.count <= 15;
}

async function bootstrap(): Promise<void> {
  loadStore();

  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverTime: Date.now() });
  });

  // Public device check (fallback for initial load)
  app.get('/api/device/:code', (req, res) => {
    const code = sanitizeDeviceCode(req.params.code);
    if (!code) {
      res.status(400).json({ error: 'Invalid device code' });
      return;
    }
    res.json(buildDeviceState(code));
  });

  // Admin bootstrap status (safe public endpoint, never leaks secrets)
  app.get('/api/admin/status', (_req, res) => {
    res.json({
      configured: isAdminConfigured(),
      envManaged: isEnvAdminConfigured(),
    });
  });

  // One-time first-run admin setup/claim route (permanently locked once claimed or env configured)
  app.post('/api/admin/setup', (req, res) => {
    if (isAdminConfigured()) {
      res.status(403).json({ error: 'Admin account is already configured.' });
      return;
    }
    const username = sanitizeText(req.body?.username, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (username.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    store.adminAuth = {
      username,
      salt,
      hash,
      claimedAt: Date.now(),
    };
    saveStore();
    const token = createSession(username);
    setSessionCookie(res, token);
    res.json({ token, username });
  });

  // Admin login
  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkLoginRate(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }
    if (!isAdminConfigured()) {
      res.status(409).json({ error: 'Admin account not set up yet.' });
      return;
    }
    const username = sanitizeText(req.body?.username, 40);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminCredentials(username, password)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    const token = createSession(username);
    setSessionCookie(res, token);
    res.json({ token, username });
  });

  app.post('/api/admin/logout', (req, res) => {
    const { token, viaCookie } = extractSessionToken(req);
    if (viaCookie && !isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    deleteSessionByToken(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/admin/me', requireAdmin, (req, res) => {
    const { token } = extractSessionToken(req);
    const s = getValidSession(token);
    res.json({ username: s?.username ?? 'admin' });
  });

  // Admin dashboard full snapshot
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json({
      subscriptions: [...store.subscriptions].sort((a, b) => b.createdAt - a.createdAt),
      devices: buildLiveDevices(),
      channels: [...store.channels].sort((a, b) => a.number - b.number),
      sources: [...store.sources].sort((a, b) => b.createdAt - a.createdAt).map(toPublicSource),
      stats: buildLiveStats(),
      serverTime: Date.now(),
    });
  });

  // Create or reactivate subscription for a device code (INSTANT push to device!)
  app.post('/api/admin/subscriptions', requireAdmin, (req, res) => {
    const deviceCode = sanitizeDeviceCode(req.body?.deviceCode);
    const customerName = sanitizeText(req.body?.customerName, 50);
    const phone = sanitizeText(req.body?.phone, 24);
    const notes = sanitizeText(req.body?.notes, 160);
    const planRaw = req.body?.plan as PlanId;
    const deviceTypeRaw = req.body?.deviceType;
    const deviceType: 'mobile' | 'tv' | 'desktop' =
      deviceTypeRaw === 'tv' || deviceTypeRaw === 'desktop' ? deviceTypeRaw : 'mobile';

    if (!deviceCode) {
      res.status(400).json({ error: 'Valid device code required (e.g. TV-8K4P).' });
      return;
    }
    if (!customerName) {
      res.status(400).json({ error: 'Customer name is required.' });
      return;
    }
    if (!VALID_PLANS.has(planRaw)) {
      res.status(400).json({ error: 'Invalid subscription plan.' });
      return;
    }

    const now = Date.now();
    const duration = PLANS[planRaw].durationMs;
    const existing = store.subscriptions.find((s) => s.deviceCode === deviceCode);

    if (existing) {
      existing.customerName = customerName;
      existing.phone = phone || existing.phone;
      existing.notes = notes || existing.notes;
      existing.plan = planRaw;
      existing.deviceType = deviceType;
      existing.activatedAt = now;
      existing.expiresAt = now + duration;
      existing.suspended = false;
      existing.lastSeenAt = now;
      saveStore();
      pushDeviceState(deviceCode);
      broadcastAdminUpdates();
      res.json({ subscription: existing });
      return;
    }

    const record: SubscriptionRecord = {
      id: nextId('sub'),
      deviceCode,
      customerName,
      phone: phone || undefined,
      plan: planRaw,
      deviceType,
      notes: notes || undefined,
      createdAt: now,
      activatedAt: now,
      expiresAt: now + duration,
      suspended: false,
      lastSeenAt: now,
    };
    store.subscriptions.push(record);
    saveStore();
    pushDeviceState(deviceCode);
    broadcastAdminUpdates();
    res.status(201).json({ subscription: record });
  });

  // Update subscription (extend, suspend, resume, edit)
  app.patch('/api/admin/subscriptions/:id', requireAdmin, (req, res) => {
    const sub = store.subscriptions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }
    const now = Date.now();

    if (typeof req.body?.suspended === 'boolean') {
      sub.suspended = req.body.suspended;
    }
    if (typeof req.body?.customerName === 'string' && req.body.customerName.trim()) {
      sub.customerName = sanitizeText(req.body.customerName, 50);
    }
    if (typeof req.body?.phone === 'string') {
      sub.phone = sanitizeText(req.body.phone, 24) || undefined;
    }
    if (typeof req.body?.notes === 'string') {
      sub.notes = sanitizeText(req.body.notes, 160) || undefined;
    }
    if (req.body?.extendPlan && VALID_PLANS.has(req.body.extendPlan)) {
      const plan = req.body.extendPlan as PlanId;
      const base = sub.expiresAt > now ? sub.expiresAt : now;
      sub.plan = plan;
      sub.activatedAt = now;
      sub.expiresAt = base + PLANS[plan].durationMs;
      sub.suspended = false;
    }

    saveStore();
    pushDeviceState(sub.deviceCode);
    broadcastAdminUpdates();
    res.json({ subscription: sub });
  });

  app.delete('/api/admin/subscriptions/:id', requireAdmin, (req, res) => {
    const idx = store.subscriptions.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }
    const [removed] = store.subscriptions.splice(idx, 1);
    saveStore();
    pushDeviceState(removed.deviceCode);
    broadcastAdminUpdates();
    res.json({ ok: true });
  });

  // Channel CRUD
  app.post('/api/admin/channels', requireAdmin, (req, res) => {
    const name = sanitizeText(req.body?.name, 60);
    const streamUrl = typeof req.body?.streamUrl === 'string' ? req.body.streamUrl.trim() : '';
    const logoUrl = typeof req.body?.logoUrl === 'string' && req.body.logoUrl.trim() ? req.body.logoUrl.trim() : undefined;
    const categoryRaw = req.body?.category as ChannelCategory;
    const qualityRaw = req.body?.quality as 'HD' | 'FHD' | '4K';

    if (!name) {
      res.status(400).json({ error: 'Channel name is required.' });
      return;
    }
    if (!isSafeHttpUrl(streamUrl)) {
      res.status(400).json({ error: 'Valid http/https stream URL is required.' });
      return;
    }
    if (logoUrl && !isSafeHttpUrl(logoUrl)) {
      res.status(400).json({ error: 'Logo URL must be http or https.' });
      return;
    }

    const nextNum =
      Number.isFinite(Number(req.body?.number)) && Number(req.body.number) > 0
        ? Math.floor(Number(req.body.number))
        : (store.channels.reduce((m, c) => Math.max(m, c.number), 0) || 0) + 1;

    const channel: TvChannel = {
      id: nextId('ch'),
      number: nextNum,
      name,
      category: VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'general',
      streamUrl,
      logoUrl,
      quality: VALID_QUALITIES.has(qualityRaw) ? qualityRaw : 'HD',
      active: req.body?.active !== false,
    };

    store.channels.push(channel);
    saveStore();
    broadcastChannelsUpdated();
    res.status(201).json({ channel });
  });

  app.patch('/api/admin/channels/:id', requireAdmin, (req, res) => {
    const ch = store.channels.find((c) => c.id === req.params.id);
    if (!ch) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      ch.name = sanitizeText(req.body.name, 60);
    }
    if (typeof req.body?.streamUrl === 'string') {
      if (!isSafeHttpUrl(req.body.streamUrl)) {
        res.status(400).json({ error: 'Valid http/https stream URL is required.' });
        return;
      }
      ch.streamUrl = req.body.streamUrl.trim();
    }
    if (req.body?.logoUrl !== undefined) {
      const trimmed = typeof req.body.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
      if (trimmed && !isSafeHttpUrl(trimmed)) {
        res.status(400).json({ error: 'Logo URL must be http or https.' });
        return;
      }
      ch.logoUrl = trimmed || undefined;
    }
    if (req.body?.category && VALID_CATEGORIES.has(req.body.category)) {
      ch.category = req.body.category;
    }
    if (req.body?.quality && VALID_QUALITIES.has(req.body.quality)) {
      ch.quality = req.body.quality;
    }
    if (typeof req.body?.active === 'boolean') {
      ch.active = req.body.active;
    }
    if (req.body?.number !== undefined && Number.isFinite(Number(req.body.number)) && Number(req.body.number) > 0) {
      ch.number = Math.floor(Number(req.body.number));
    }

    saveStore();
    broadcastChannelsUpdated();
    res.json({ channel: ch });
  });

  app.delete('/api/admin/channels/:id', requireAdmin, (req, res) => {
    const idx = store.channels.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }
    store.channels.splice(idx, 1);
    saveStore();
    broadcastChannelsUpdated();
    res.json({ ok: true });
  });

  app.post('/api/admin/channels/import', requireAdmin, async (req, res) => {
    const rawText = typeof req.body?.m3u === 'string' ? req.body.m3u : '';
    const remoteUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const filename = sanitizeText(req.body?.filename, 80);
    const sourceName = sanitizeText(req.body?.sourceName, 60) || filename || (remoteUrl ? 'M3U Link' : 'M3U Playlist');

    if (!rawText.trim() && !remoteUrl) {
      res.status(400).json({ error: 'Provide an M3U file, pasted text, or M3U URL.' });
      return;
    }

    let content = rawText;
    if (remoteUrl) {
      try {
        content = await fetchExternalText(remoteUrl, 4 * 1024 * 1024);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch M3U URL.' });
        return;
      }
    } else if (content.length > 4 * 1024 * 1024) {
      res.status(413).json({ error: 'M3U file is too large (max 4 MB).' });
      return;
    }

    const parsed = parseM3U(content);
    if (parsed.length === 0) {
      res.status(400).json({ error: 'No valid http/https stream links found in playlist.' });
      return;
    }

    const now = Date.now();
    const src: StoredIptvSource = {
      id: nextId('src'),
      type: 'm3u',
      name: sourceName,
      serverUrl: remoteUrl && isSafeExternalHttpUrl(remoteUrl) ? remoteUrl : undefined,
      playlistName: filename || undefined,
      channelCount: parsed.length,
      status: 'connected',
      statusNote: filename ? `File: ${filename}` : remoteUrl ? 'URL' : 'Manual text',
      createdAt: now,
      lastSyncedAt: now,
    };
    const addedCount = replaceSourceChannels(src.id, 'm3u', parsed);
    src.channelCount = addedCount;
    store.sources.push(src);
    saveStore();
    broadcastChannelsUpdated();
    res.status(201).json({ addedCount, source: toPublicSource(src) });
  });

  // Xtream Codes API connect & import
  app.post('/api/admin/sources/xtream', requireAdmin, async (req, res) => {
    const name = sanitizeText(req.body?.name, 60) || 'Xtream Server';
    const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl.trim().replace(/\/+$/, '') : '';
    const username = sanitizeText(req.body?.username, 80);
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    if (!isSafeExternalHttpUrl(serverUrl)) {
      res.status(400).json({ error: 'Valid public http/https Xtream server URL is required.' });
      return;
    }
    if (!username || !password) {
      res.status(400).json({ error: 'Xtream username and password are required.' });
      return;
    }

    try {
      const synced = await syncXtreamChannels(serverUrl, username, password);
      const now = Date.now();
      const src: StoredIptvSource = {
        id: nextId('src'),
        type: 'xtream',
        name,
        serverUrl,
        username,
        secret: password,
        expiresAt: synced.expiresAt,
        channelCount: synced.channels.length,
        status: 'connected',
        statusNote: synced.statusNote,
        createdAt: now,
        lastSyncedAt: now,
      };
      replaceSourceChannels(src.id, 'xtream', synced.channels);
      store.sources.push(src);
      saveStore();
      broadcastChannelsUpdated();
      res.status(201).json({ addedCount: synced.channels.length, source: toPublicSource(src) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Xtream connection failed.' });
    }
  });

  // Forever server profile (+ optional M3U URL or M3U file bridge)
  app.post('/api/admin/sources/forever', requireAdmin, async (req, res) => {
    const name = sanitizeText(req.body?.name, 60) || 'Forever Server';
    const serverHost = sanitizeText(req.body?.serverUrl, 200);
    const portNum = req.body?.port !== undefined && req.body?.port !== '' ? Number(req.body.port) : undefined;
    const port = Number.isFinite(portNum) && portNum! > 0 && portNum! <= 65535 ? Math.floor(portNum!) : undefined;
    const activationCode = typeof req.body?.activationCode === 'string' ? req.body.activationCode.trim().slice(0, 120) : '';
    const expiresRaw = typeof req.body?.expiresAt === 'string' && req.body.expiresAt ? Date.parse(req.body.expiresAt) : NaN;
    const expiresAt = Number.isFinite(expiresRaw) ? expiresRaw : undefined;
    const m3uUrl = typeof req.body?.m3uUrl === 'string' ? req.body.m3uUrl.trim() : '';
    const m3uText = typeof req.body?.m3u === 'string' ? req.body.m3u : '';
    const filename = sanitizeText(req.body?.filename, 80);

    if (!activationCode && !serverHost && !m3uUrl && !m3uText.trim()) {
      res.status(400).json({ error: 'Enter a Forever code/host or attach an M3U link/file.' });
      return;
    }

    let parsedChannels: Array<{ name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
    if (m3uUrl) {
      try {
        const fetched = await fetchExternalText(m3uUrl, 4 * 1024 * 1024);
        parsedChannels = parseM3U(fetched);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch bridge M3U URL.' });
        return;
      }
    } else if (m3uText.trim()) {
      if (m3uText.length > 4 * 1024 * 1024) {
        res.status(413).json({ error: 'M3U file is too large (max 4 MB).' });
        return;
      }
      parsedChannels = parseM3U(m3uText);
    }

    const now = Date.now();
    const src: StoredIptvSource = {
      id: nextId('src'),
      type: 'forever',
      name,
      serverUrl: m3uUrl && isSafeExternalHttpUrl(m3uUrl) ? m3uUrl : serverHost || undefined,
      port,
      secret: activationCode || undefined,
      maskedCode: activationCode ? maskSecretCode(activationCode) : undefined,
      playlistName: filename || undefined,
      expiresAt,
      channelCount: parsedChannels.length,
      status: parsedChannels.length > 0 ? 'connected' : 'pending',
      statusNote: parsedChannels.length > 0
        ? `${parsedChannels.length} channels bridged`
        : 'Saved (attach M3U bridge to stream on web/TV)',
      createdAt: now,
      lastSyncedAt: parsedChannels.length > 0 ? now : undefined,
    };

    if (parsedChannels.length > 0) {
      replaceSourceChannels(src.id, 'forever', parsedChannels);
    }
    store.sources.push(src);
    saveStore();
    if (parsedChannels.length > 0) {
      broadcastChannelsUpdated();
    }
    res.status(201).json({ addedCount: parsedChannels.length, source: toPublicSource(src) });
  });

  // Re-sync saved Xtream or remote M3U/Forever-bridge source
  app.post('/api/admin/sources/:id/sync', requireAdmin, async (req, res) => {
    const src = store.sources.find((s) => s.id === req.params.id);
    if (!src) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }

    try {
      if (src.type === 'xtream') {
        if (!src.serverUrl || !src.username || !src.secret) {
          res.status(400).json({ error: 'Incomplete Xtream credentials.' });
          return;
        }
        const synced = await syncXtreamChannels(src.serverUrl, src.username, src.secret);
        replaceSourceChannels(src.id, 'xtream', synced.channels);
        src.channelCount = synced.channels.length;
        src.expiresAt = synced.expiresAt ?? src.expiresAt;
        src.status = 'connected';
        src.statusNote = synced.statusNote;
        src.lastSyncedAt = Date.now();
        saveStore();
        broadcastChannelsUpdated();
        res.json({ addedCount: synced.channels.length, source: toPublicSource(src) });
        return;
      }

      if (src.serverUrl && isSafeExternalHttpUrl(src.serverUrl)) {
        const fetched = await fetchExternalText(src.serverUrl, 4 * 1024 * 1024);
        const parsed = parseM3U(fetched);
        if (parsed.length === 0) {
          res.status(400).json({ error: 'No valid stream links found during sync.' });
          return;
        }
        replaceSourceChannels(src.id, src.type, parsed);
        src.channelCount = parsed.length;
        src.status = 'connected';
        src.lastSyncedAt = Date.now();
        saveStore();
        broadcastChannelsUpdated();
        res.json({ addedCount: parsed.length, source: toPublicSource(src) });
        return;
      }

      res.status(400).json({ error: 'This source has no remote URL to re-sync.' });
    } catch (err) {
      src.status = 'error';
      src.statusNote = err instanceof Error ? err.message : 'Sync failed';
      saveStore();
      res.status(400).json({ error: src.statusNote });
    }
  });

  app.delete('/api/admin/sources/:id', requireAdmin, (req, res) => {
    const idx = store.sources.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Source not found.' });
      return;
    }
    const [removed] = store.sources.splice(idx, 1);
    store.channels = store.channels.filter((c) => c.sourceId !== removed.id);
    saveStore();
    broadcastChannelsUpdated();
    res.json({ ok: true });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });

  wss.on('connection', (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
    const cookieSession = getValidSession(cookieToken);

    const sock: ConnectedSocket = {
      id: `s_${sockSeq++}`,
      ws,
      deviceCode: null,
      deviceLabel: 'Device',
      deviceType: 'mobile',
      connectedAt: Date.now(),
      isAdmin: Boolean(cookieSession),
      adminTokenHash: cookieSession ? cookieSession.tokenHash : null,
    };
    sockets.set(sock.id, sock);

    if (sock.isAdmin) {
      sendWs(ws, { type: 'admin:devices', devices: buildLiveDevices() });
      sendWs(ws, {
        type: 'admin:subscriptions',
        subscriptions: [...store.subscriptions].sort((a, b) => b.createdAt - a.createdAt),
      });
      sendWs(ws, { type: 'admin:stats', stats: buildLiveStats() });
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as ClientWsMessage;
        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

        if (msg.type === 'ping') {
          sendWs(ws, { type: 'pong', serverTime: Date.now() });
          return;
        }

        if (msg.type === 'device:register') {
          const code = sanitizeDeviceCode(msg.deviceCode);
          if (!code) return;
          sock.deviceCode = code;
          sock.deviceLabel = sanitizeText(msg.deviceLabel, 40) || 'Device';
          sock.deviceType = msg.deviceType === 'tv' || msg.deviceType === 'desktop' ? msg.deviceType : 'mobile';
          sock.requestedName = sanitizeText(msg.requestedName, 50) || sock.requestedName;
          if (typeof msg.watchingChannel === 'string') {
            sock.watchingChannel = sanitizeText(msg.watchingChannel, 60) || undefined;
          }

          const sub = store.subscriptions.find((s) => s.deviceCode === code);
          if (sub) {
            sub.lastSeenAt = Date.now();
          } else {
            recentPendingDevices.set(code, {
              deviceCode: code,
              deviceLabel: sock.deviceLabel,
              deviceType: sock.deviceType,
              requestedName: sock.requestedName,
              lastSeenAt: Date.now(),
            });
          }

          sendWs(ws, { type: 'device:state', payload: buildDeviceState(code) });
          broadcastAdminUpdates();
          return;
        }

        if (msg.type === 'device:watching') {
          sock.watchingChannel = msg.channelName ? sanitizeText(msg.channelName, 60) : undefined;
          broadcastAdminUpdates();
          return;
        }

        if (msg.type === 'admin:auth') {
          const session = getValidSession(msg.token || cookieToken);
          if (session) {
            sock.isAdmin = true;
            sock.adminTokenHash = session.tokenHash;
            sendWs(ws, { type: 'admin:devices', devices: buildLiveDevices() });
            sendWs(ws, {
              type: 'admin:subscriptions',
              subscriptions: [...store.subscriptions].sort((a, b) => b.createdAt - a.createdAt),
            });
            sendWs(ws, { type: 'admin:stats', stats: buildLiveStats() });
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      sockets.delete(sock.id);
      broadcastAdminUpdates();
    });

    ws.on('error', () => {
      sockets.delete(sock.id);
      broadcastAdminUpdates();
    });
  });

  // Periodic sweep: push live lock to any device whose subscription just expired
  const lastKnownAuth = new Map<string, boolean>();
  setInterval(() => {
    const now = Date.now();
    // Clean expired persisted admin sessions
    const prevCount = store.adminSessions.length;
    store.adminSessions = store.adminSessions.filter((s) => s.expiresAt > now);
    if (store.adminSessions.length !== prevCount) {
      saveStore();
    }
    let changed = false;
    for (const sock of sockets.values()) {
      if (!sock.deviceCode) continue;
      const state = buildDeviceState(sock.deviceCode);
      const prev = lastKnownAuth.get(sock.deviceCode);
      if (prev === true && !state.authorized) {
        sendWs(sock.ws, { type: 'device:state', payload: state });
        changed = true;
      }
      lastKnownAuth.set(sock.deviceCode, state.authorized);
    }
    if (changed) broadcastAdminUpdates();
  }, 15_000);

  // Mount Vite middleware in dev, static dist in prod
  const distDir = path.resolve(__dirname, 'dist');
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`IB TV server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
