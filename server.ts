import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ChannelCategory,
  ClientWsMessage,
  DeviceAuthState,
  LiveDeviceInfo,
  LiveVisitorStats,
  PlanId,
  ServerWsMessage,
  SubscriptionRecord,
  TvChannel,
} from './src/shared/tvTypes.ts';
import { getEffectiveStatus, PLANS } from './src/shared/tvTypes.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createAdminSessionRow,
  deleteAdminSessionByHash,
  deleteChannelById,
  deleteSourceAndChannels,
  deleteSubscriptionById,
  findSourceById,
  findSubscriptionByDeviceCode,
  findSubscriptionById,
  getAdminAuthRecord,
  getAdminSessionByHash,
  insertChannel,
  insertSource,
  listActiveAdminSessionHashes,
  listChannels,
  listSources,
  listSubscriptions,
  purgeExpiredSessions,
  replaceChannelsForSource,
  saveAdminAuthRecord,
  toPublicSourceRecord,
  touchSubscriptionLastSeen,
  updateChannelById,
  updateSourceById,
  updateSubscriptionById,
  upsertFirebaseUser,
  upsertSubscription,
  type StoredAdminSession,
  type StoredIptvSource,
} from './src/db/repository.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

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

const VALID_CATEGORIES = new Set<ChannelCategory>(['kurdish', 'news', 'sports', 'movies', 'kids', 'general']);
const VALID_PLANS = new Set<PlanId>(['test', '1m', '3m', '6m', '1y']);
const VALID_QUALITIES = new Set<'HD' | 'FHD' | '4K'>(['HD', 'FHD', '4K']);
const DEVICE_CODE_RE = /^[A-Z0-9-]{4,14}$/;

const SESSION_COOKIE_NAME = 'ibtv_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent login

const sockets = new Map<string, ConnectedSocket>();
const recentPendingDevices = new Map<string, { deviceCode: string; deviceLabel: string; deviceType: 'mobile' | 'tv' | 'desktop'; requestedName?: string; lastSeenAt: number }>();

let sockSeq = 1;
let channelsVersion = Date.now();
const nextId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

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

function inferCategory(rawGroup: string): ChannelCategory {
  const g = rawGroup.toLowerCase();
  if (g.includes('kurd') || g.includes('کورد')) return 'kurdish';
  if (g.includes('sport') || g.includes('وەرزش')) return 'sports';
  if (g.includes('news') || g.includes('هەواڵ')) return 'news';
  if (g.includes('movie') || g.includes('film') || g.includes('cinema') || g.includes('فیلم')) return 'movies';
  if (g.includes('kid') || g.includes('child') || g.includes('منداڵ')) return 'kids';
  return 'general';
}

function parseM3U(text: string): Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const results: Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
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
        id: nextId('ch'),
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

async function fetchWithSafeRedirects(
  startUrl: string,
  timeoutMs = 15_000,
  maxRedirects = 4,
  signal?: AbortSignal,
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    if (!isSafeExternalHttpUrl(currentUrl)) {
      throw new Error('Blocked or invalid server URL.');
    }
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const combinedSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const resp = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: combinedSignal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (SmartTV; IBO-IPTV4K-Player)',
        Accept: '*/*',
      },
    });
    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) throw new Error('Redirect missing location.');
      // Release unused redirect response body
      void resp.body?.cancel().catch(() => {});
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    return { response: resp, finalUrl: currentUrl };
  }
  throw new Error('Too many redirects.');
}

function rewriteM3u8Playlist(playlistText: string, baseUrl: string, proxyPrefix: string): string {
  const wrapUrl = (rawTarget: string): string => {
    try {
      const resolved = new URL(rawTarget.trim(), baseUrl).toString();
      if (!isSafeExternalHttpUrl(resolved)) return rawTarget;
      return `${proxyPrefix}${encodeURIComponent(resolved)}`;
    } catch {
      return rawTarget;
    }
  };

  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." inside tags like EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA
        return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => `URI="${wrapUrl(uri)}"`);
      }
      return wrapUrl(trimmed);
    })
    .join('\n');
}

async function fetchExternalText(url: string, maxBytes = 4 * 1024 * 1024): Promise<string> {
  const { response: resp } = await fetchWithSafeRedirects(url, 10_000, 3);
  if (!resp.ok) {
    throw new Error(`Remote server returned HTTP ${resp.status}.`);
  }
  const text = await resp.text();
  if (text.length > maxBytes) {
    throw new Error('Playlist response is too large (max 4 MB).');
  }
  return text;
}

async function syncXtreamChannels(serverUrl: string, username: string, password: string): Promise<{ channels: Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }>; expiresAt?: number; statusNote?: string }> {
  const base = serverUrl.trim().replace(/\/+$/, '');
  if (!isSafeExternalHttpUrl(base)) {
    throw new Error('Invalid or blocked Xtream server URL.');
  }
  const qUser = encodeURIComponent(username);
  const qPass = encodeURIComponent(password);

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
    // Continue without category map
  }

  const streamsRaw = await fetchExternalText(`${base}/player_api.php?username=${qUser}&password=${qPass}&action=get_live_streams`, 4 * 1024 * 1024);
  const streams = JSON.parse(streamsRaw);
  if (!Array.isArray(streams)) {
    throw new Error('Invalid live streams response from Xtream server.');
  }

  const imported: Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
  for (const s of streams) {
    if (!s || s.stream_id === undefined) continue;
    const id = encodeURIComponent(String(s.stream_id));
    const streamUrl = `${base}/live/${qUser}/${qPass}/${id}.m3u8`;
    if (!isSafeHttpUrl(streamUrl)) continue;
    const catName = s.category_id !== undefined ? catMap.get(String(s.category_id)) || '' : '';
    const logoUrl = typeof s.stream_icon === 'string' && isSafeHttpUrl(s.stream_icon) ? s.stream_icon.trim() : undefined;
    imported.push({
      id: nextId('ch'),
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

async function isAdminConfigured(): Promise<boolean> {
  if (isEnvAdminConfigured()) return true;
  const auth = await getAdminAuthRecord();
  return Boolean(auth);
}

async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const cleanUser = username.trim();
  if (!cleanUser || !password) return false;

  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    const envUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
    const userOk = timingSafeStrEq(cleanUser.toLowerCase(), envUser.toLowerCase());
    const passOk = timingSafeStrEq(password, envPass);
    return userOk && passOk;
  }

  const stored = await getAdminAuthRecord();
  if (stored) {
    const userOk = timingSafeStrEq(cleanUser.toLowerCase(), stored.username.toLowerCase());
    const { hash } = hashPassword(password, stored.salt);
    const passOk = timingSafeStrEq(hash, stored.hash);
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
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAge}`,
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`,
  );
}

async function createSession(username: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  await createAdminSessionRow({
    tokenHash,
    username,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return rawToken;
}

async function getValidSession(rawToken: string | null | undefined): Promise<StoredAdminSession | null> {
  if (!rawToken) return null;
  return getAdminSessionByHash(sha256Hex(rawToken));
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

async function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): Promise<void> {
  try {
    const { token, viaCookie } = extractSessionToken(req);
    const session = await getValidSession(token);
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
  } catch {
    res.status(500).json({ error: 'Authentication service unavailable.' });
  }
}

async function buildDeviceState(deviceCode: string): Promise<DeviceAuthState> {
  const now = Date.now();
  const sub = await findSubscriptionByDeviceCode(deviceCode);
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
  const activeChannels = authorized ? (await listChannels()).filter((c) => c.active) : [];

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
    channelsVersion,
    serverTime: now,
  };
}

function buildLiveDevicesFromRows(subs: SubscriptionRecord[]): LiveDeviceInfo[] {
  const now = Date.now();
  const subMap = new Map<string, SubscriptionRecord>();
  for (const s of subs) subMap.set(s.deviceCode, s);

  const map = new Map<string, LiveDeviceInfo>();
  for (const sock of sockets.values()) {
    if (!sock.deviceCode) continue;
    const sub = subMap.get(sock.deviceCode);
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

  for (const [code, rec] of recentPendingDevices) {
    if (now - rec.lastSeenAt > 30 * 60 * 1000) {
      recentPendingDevices.delete(code);
      continue;
    }
    if (map.has(code)) continue;
    const sub = subMap.get(code);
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

function buildLiveStatsFromRows(subs: SubscriptionRecord[]): LiveVisitorStats {
  const now = Date.now();
  const subMap = new Map<string, SubscriptionRecord>();
  for (const s of subs) subMap.set(s.deviceCode, s);

  const uniqueOnline = new Set<string>();
  const watchingSet = new Set<string>();
  const waitingSet = new Set<string>();

  for (const sock of sockets.values()) {
    const key = sock.deviceCode || sock.id;
    uniqueOnline.add(key);
    const sub = sock.deviceCode ? subMap.get(sock.deviceCode) : undefined;
    const isActive = Boolean(sub && getEffectiveStatus(sub, now) === 'active');
    if (isActive) {
      watchingSet.add(key);
    } else if (!sock.isAdmin) {
      waitingSet.add(key);
    }
  }

  const activeSubs = subs.filter((s) => getEffectiveStatus(s, now) === 'active').length;
  return {
    totalOnline: uniqueOnline.size,
    watchingNow: watchingSet.size,
    waitingOnline: waitingSet.size,
    activeSubs,
  };
}

function sendWs(ws: WebSocket, msg: ServerWsMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Ignore closed/broken socket during broadcast
    }
  }
}

async function pushDeviceState(deviceCode: string): Promise<void> {
  try {
    const payload = await buildDeviceState(deviceCode);
    const normalized = sanitizeDeviceCode(deviceCode);
    for (const sock of sockets.values()) {
      if (sock.deviceCode === normalized) {
        sendWs(sock.ws, { type: 'device:state', payload });
      }
    }
  } catch (err) {
    console.error('Failed to push device state:', err);
  }
}

async function broadcastChannelsUpdated(): Promise<void> {
  channelsVersion = Math.max(Date.now(), channelsVersion + 1);
  if (sockets.size === 0) return;
  try {
    const hasAdmin = Array.from(sockets.values()).some((s) => s.isAdmin);
    const [rawChannels, subs, rawSources, validHashes] = await Promise.all([
      listChannels(),
      listSubscriptions(),
      hasAdmin ? listSources() : Promise.resolve([]),
      hasAdmin ? listActiveAdminSessionHashes() : Promise.resolve(new Set<string>()),
    ]);
    const activeChannels = rawChannels.filter((c) => c.active);
    const subMap = new Map<string, SubscriptionRecord>();
    for (const s of subs) {
      subMap.set(s.deviceCode.toUpperCase(), s);
    }

    const publicSources = hasAdmin
      ? rawSources.map((src) => {
          const count = rawChannels.filter((c) => c.sourceId === src.id).length;
          return toPublicSourceRecord(src, count);
        })
      : [];

    for (const sock of sockets.values()) {
      if (sock.deviceCode) {
        const sub = subMap.get(sock.deviceCode.toUpperCase());
        if (sub && getEffectiveStatus(sub) === 'active') {
          sendWs(sock.ws, {
            type: 'channels:updated',
            channels: activeChannels,
            version: channelsVersion,
          });
        }
      }
      if (sock.isAdmin && sock.adminTokenHash && validHashes.has(sock.adminTokenHash)) {
        sendWs(sock.ws, {
          type: 'admin:channels',
          channels: rawChannels,
          sources: publicSources,
        });
      }
    }
  } catch (err) {
    console.error('Failed to broadcast channels update:', err);
  }
}

async function broadcastAdminUpdates(): Promise<void> {
  const hasAdmin = Array.from(sockets.values()).some((s) => s.isAdmin);
  if (!hasAdmin) return;
  try {
    const [subs, validHashes] = await Promise.all([
      listSubscriptions(),
      listActiveAdminSessionHashes(),
    ]);
    const devices = buildLiveDevicesFromRows(subs);
    const stats = buildLiveStatsFromRows(subs);
    for (const sock of sockets.values()) {
      if (!sock.isAdmin) continue;
      if (!sock.adminTokenHash || !validHashes.has(sock.adminTokenHash)) {
        sock.isAdmin = false;
        sock.adminTokenHash = null;
        continue;
      }
      sendWs(sock.ws, { type: 'admin:devices', devices });
      sendWs(sock.ws, { type: 'admin:subscriptions', subscriptions: subs });
      sendWs(sock.ws, { type: 'admin:stats', stats });
    }
  } catch (err) {
    console.error('Failed to broadcast admin updates:', err);
  }
}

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

  // Firebase Auth user sync route (verifies ID token and upserts into Cloud SQL users table)
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const user = await upsertFirebaseUser(uid, email);
      res.json({ user: { id: user.id, uid: user.uid, email: user.email, role: user.role } });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to sync user';
      res.status(500).json({ error: msg });
    }
  });

  // Public device check
  app.get('/api/device/:code', async (req, res) => {
    try {
      const code = sanitizeDeviceCode(req.params.code);
      if (!code) {
        res.status(400).json({ error: 'Invalid device code' });
        return;
      }
      res.json(await buildDeviceState(code));
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load device state';
      res.status(500).json({ error: msg });
    }
  });

  // Authorized HLS & Media Stream Proxy (fixes HTTP mixed-content + CORS for Xtream/M3U channels)
  app.get('/api/stream/proxy', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const deviceCode = sanitizeDeviceCode(req.query.code);

    if (!isSafeExternalHttpUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or blocked stream URL.' });
      return;
    }

    // Require either an active device subscription OR an authenticated admin cookie session
    try {
      let authorized = false;
      if (deviceCode) {
        const sub = await findSubscriptionByDeviceCode(deviceCode);
        if (sub && getEffectiveStatus(sub) === 'active') {
          authorized = true;
        }
      }
      if (!authorized) {
        const { token } = extractSessionToken(req);
        const adminSess = await getValidSession(token);
        if (adminSess) authorized = true;
      }
      if (!authorized) {
        res.status(403).json({ error: 'Subscription required to access stream.' });
        return;
      }
    } catch {
      res.status(500).json({ error: 'Authorization check failed.' });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const { response: upstream, finalUrl } = await fetchWithSafeRedirects(rawUrl, 15_000, 4, abortController.signal);
      if (!upstream.ok) {
        void upstream.body?.cancel().catch(() => {});
        res.status(502).json({ error: `Upstream stream returned HTTP ${upstream.status}.` });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const lowerFinal = finalUrl.toLowerCase();
      const looksLikeM3u8 =
        contentType.includes('mpegurl') ||
        lowerFinal.includes('.m3u8') ||
        lowerFinal.includes('type=m3u');

      // Block HTML/JS/CSS responses to prevent XSS via proxy
      if (contentType.includes('text/html') || contentType.includes('javascript') || contentType.includes('text/css')) {
        void upstream.body?.cancel().catch(() => {});
        res.status(502).json({ error: 'Upstream did not return a media stream.' });
        return;
      }

      if (looksLikeM3u8) {
        const text = await upstream.text();
        if (text.length > 2 * 1024 * 1024) {
          res.status(502).json({ error: 'Playlist too large.' });
          return;
        }
        const proxyPrefix = `/api/stream/proxy?code=${encodeURIComponent(deviceCode)}&url=`;
        const rewritten = text.trimStart().startsWith('#EXTM3U')
          ? rewriteM3u8Playlist(text, finalUrl, proxyPrefix)
          : text;
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).send(rewritten);
        return;
      }

      // Binary media segment (.ts, .m4s, .mp4, .aac, decryption keys)
      const fallbackMime = lowerFinal.endsWith('.ts')
        ? 'video/mp2t'
        : lowerFinal.endsWith('.m4s') || lowerFinal.endsWith('.mp4')
        ? 'video/mp4'
        : 'application/octet-stream';
      res.setHeader('Content-Type', contentType || fallbackMime);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200);

      if (!upstream.body) {
        res.end();
        return;
      }
      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      res.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent && !abortController.signal.aborted) {
        res.status(502).json({ error: 'Stream unreachable.' });
      }
    }
  });

  // Admin bootstrap status
  app.get('/api/admin/status', async (_req, res) => {
    try {
      res.json({
        configured: await isAdminConfigured(),
        envManaged: isEnvAdminConfigured(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to check admin status';
      res.status(500).json({ error: msg });
    }
  });

  // One-time first-run admin setup
  app.post('/api/admin/setup', async (req, res) => {
    try {
      if (await isAdminConfigured()) {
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
      await saveAdminAuthRecord({
        username,
        salt,
        hash,
        claimedAt: Date.now(),
      });
      const token = await createSession(username);
      setSessionCookie(res, token);
      res.json({ token, username });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Setup failed';
      res.status(500).json({ error: msg });
    }
  });

  // Admin login
  app.post('/api/admin/login', async (req, res) => {
    try {
      const ip = req.ip || 'unknown';
      if (!checkLoginRate(ip)) {
        res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
        return;
      }
      if (!(await isAdminConfigured())) {
        res.status(409).json({ error: 'Admin account not set up yet.' });
        return;
      }
      const username = sanitizeText(req.body?.username, 40);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!(await verifyAdminCredentials(username, password))) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }
      const token = await createSession(username);
      setSessionCookie(res, token);
      res.json({ token, username });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Login failed';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/admin/logout', async (req, res) => {
    try {
      const { token, viaCookie } = extractSessionToken(req);
      if (viaCookie && !isSameOriginOrCustomHeader(req)) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (token) {
        await deleteAdminSessionByHash(sha256Hex(token));
      }
      clearSessionCookie(res);
      res.json({ ok: true });
    } catch {
      clearSessionCookie(res);
      res.json({ ok: true });
    }
  });

  app.get('/api/admin/me', requireAdmin, async (req, res) => {
    try {
      const { token } = extractSessionToken(req);
      const s = await getValidSession(token);
      res.json({ username: s?.username ?? 'admin' });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load session';
      res.status(500).json({ error: msg });
    }
  });

  // Admin dashboard full snapshot
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const [subs, chs, srcs] = await Promise.all([
        listSubscriptions(),
        listChannels(),
        listSources(),
      ]);
      const countBySource = new Map<string, number>();
      for (const ch of chs) {
        if (ch.sourceId) {
          countBySource.set(ch.sourceId, (countBySource.get(ch.sourceId) ?? 0) + 1);
        }
      }
      res.json({
        subscriptions: subs,
        devices: buildLiveDevicesFromRows(subs),
        channels: chs,
        sources: srcs.map((s) => toPublicSourceRecord(s, countBySource.get(s.id) ?? 0)),
        stats: buildLiveStatsFromRows(subs),
        serverTime: Date.now(),
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to load overview';
      res.status(500).json({ error: msg });
    }
  });

  // Create or reactivate subscription
  app.post('/api/admin/subscriptions', requireAdmin, async (req, res) => {
    try {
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
      const existing = await findSubscriptionByDeviceCode(deviceCode);
      const saved = await upsertSubscription({
        id: existing?.id ?? nextId('sub'),
        deviceCode,
        customerName,
        phone: phone || existing?.phone,
        plan: planRaw,
        deviceType,
        notes: notes || existing?.notes,
        createdAt: existing?.createdAt ?? now,
        activatedAt: now,
        expiresAt: now + duration,
        suspended: false,
        lastSeenAt: now,
      });

      await pushDeviceState(deviceCode);
      await broadcastAdminUpdates();
      res.status(existing ? 200 : 201).json({ subscription: saved });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save subscription';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/admin/subscriptions/:id', requireAdmin, async (req, res) => {
    try {
      const sub = await findSubscriptionById(String(req.params.id));
      if (!sub) {
        res.status(404).json({ error: 'Subscription not found.' });
        return;
      }
      const now = Date.now();
      const patch: Partial<SubscriptionRecord> = {};

      if (typeof req.body?.suspended === 'boolean') patch.suspended = req.body.suspended;
      if (typeof req.body?.customerName === 'string' && req.body.customerName.trim()) {
        patch.customerName = sanitizeText(req.body.customerName, 50);
      }
      if (typeof req.body?.phone === 'string') patch.phone = sanitizeText(req.body.phone, 24) || undefined;
      if (typeof req.body?.notes === 'string') patch.notes = sanitizeText(req.body.notes, 160) || undefined;
      if (req.body?.extendPlan && VALID_PLANS.has(req.body.extendPlan)) {
        const plan = req.body.extendPlan as PlanId;
        const base = sub.expiresAt > now ? sub.expiresAt : now;
        patch.plan = plan;
        patch.activatedAt = now;
        patch.expiresAt = base + PLANS[plan].durationMs;
        patch.suspended = false;
      }

      const updated = await updateSubscriptionById(sub.id, patch);
      if (updated) {
        await pushDeviceState(updated.deviceCode);
        await broadcastAdminUpdates();
      }
      res.json({ subscription: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update subscription';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/admin/subscriptions/:id', requireAdmin, async (req, res) => {
    try {
      const removed = await deleteSubscriptionById(String(req.params.id));
      if (!removed) {
        res.status(404).json({ error: 'Subscription not found.' });
        return;
      }
      await pushDeviceState(removed.deviceCode);
      await broadcastAdminUpdates();
      res.json({ ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete subscription';
      res.status(500).json({ error: msg });
    }
  });

  // Channel CRUD
  app.post('/api/admin/channels', requireAdmin, async (req, res) => {
    try {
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

      const existing = await listChannels();
      const nextNum =
        Number.isFinite(Number(req.body?.number)) && Number(req.body.number) > 0
          ? Math.floor(Number(req.body.number))
          : (existing.reduce((m, c) => Math.max(m, c.number), 0) || 0) + 1;

      const channel = await insertChannel({
        id: nextId('ch'),
        number: nextNum,
        name,
        category: VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'general',
        streamUrl,
        logoUrl,
        quality: VALID_QUALITIES.has(qualityRaw) ? qualityRaw : 'HD',
        active: req.body?.active !== false,
        sourceType: 'direct',
      });
      await broadcastChannelsUpdated();
      res.status(201).json({ channel });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create channel';
      res.status(500).json({ error: msg });
    }
  });

  app.patch('/api/admin/channels/:id', requireAdmin, async (req, res) => {
    try {
      const patch: Partial<TvChannel> = {};
      if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = sanitizeText(req.body.name, 60);
      if (typeof req.body?.streamUrl === 'string') {
        if (!isSafeHttpUrl(req.body.streamUrl)) {
          res.status(400).json({ error: 'Valid http/https stream URL is required.' });
          return;
        }
        patch.streamUrl = req.body.streamUrl.trim();
      }
      if (req.body?.logoUrl !== undefined) {
        const trimmed = typeof req.body.logoUrl === 'string' ? req.body.logoUrl.trim() : '';
        if (trimmed && !isSafeHttpUrl(trimmed)) {
          res.status(400).json({ error: 'Logo URL must be http or https.' });
          return;
        }
        patch.logoUrl = trimmed || undefined;
      }
      if (req.body?.category && VALID_CATEGORIES.has(req.body.category)) patch.category = req.body.category;
      if (req.body?.quality && VALID_QUALITIES.has(req.body.quality)) patch.quality = req.body.quality;
      if (typeof req.body?.active === 'boolean') patch.active = req.body.active;
      if (req.body?.number !== undefined && Number.isFinite(Number(req.body.number)) && Number(req.body.number) > 0) {
        patch.number = Math.floor(Number(req.body.number));
      }

      const updated = await updateChannelById(String(req.params.id), patch);
      if (!updated) {
        res.status(404).json({ error: 'Channel not found.' });
        return;
      }
      await broadcastChannelsUpdated();
      res.json({ channel: updated });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to update channel';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/admin/channels/:id', requireAdmin, async (req, res) => {
    try {
      const ok = await deleteChannelById(String(req.params.id));
      if (!ok) {
        res.status(404).json({ error: 'Channel not found.' });
        return;
      }
      await broadcastChannelsUpdated();
      res.json({ ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete channel';
      res.status(500).json({ error: msg });
    }
  });

  // M3U import (File / URL / Text)
  app.post('/api/admin/channels/import', requireAdmin, async (req, res) => {
    try {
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
      await insertSource(src);
      const addedCount = await replaceChannelsForSource(src.id, 'm3u', parsed);
      await broadcastChannelsUpdated();
      res.status(201).json({ addedCount, source: toPublicSourceRecord(src, addedCount) });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Import failed';
      res.status(500).json({ error: msg });
    }
  });

  // Xtream Codes API connect & sync
  app.post('/api/admin/sources/xtream', requireAdmin, async (req, res) => {
    try {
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

      let synced;
      try {
        synced = await syncXtreamChannels(serverUrl, username, password);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Xtream connection failed.' });
        return;
      }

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
      await insertSource(src);
      await replaceChannelsForSource(src.id, 'xtream', synced.channels);
      await broadcastChannelsUpdated();
      res.status(201).json({ addedCount: synced.channels.length, source: toPublicSourceRecord(src, synced.channels.length) });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Xtream sync failed';
      res.status(500).json({ error: msg });
    }
  });

  // Forever server profile (+ optional M3U bridge)
  app.post('/api/admin/sources/forever', requireAdmin, async (req, res) => {
    try {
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

      let parsedChannels: Array<{ id: string; name: string; streamUrl: string; category: ChannelCategory; logoUrl?: string }> = [];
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
      await insertSource(src);
      if (parsedChannels.length > 0) {
        await replaceChannelsForSource(src.id, 'forever', parsedChannels);
      }
      await broadcastChannelsUpdated();
      res.status(201).json({ addedCount: parsedChannels.length, source: toPublicSourceRecord(src, parsedChannels.length) });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to save Forever profile';
      res.status(500).json({ error: msg });
    }
  });

  // Re-sync saved source
  app.post('/api/admin/sources/:id/sync', requireAdmin, async (req, res) => {
    try {
      const src = await findSourceById(String(req.params.id));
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
          await replaceChannelsForSource(src.id, 'xtream', synced.channels);
          const updated = await updateSourceById(src.id, {
            channelCount: synced.channels.length,
            expiresAt: synced.expiresAt ?? src.expiresAt,
            status: 'connected',
            statusNote: synced.statusNote,
            lastSyncedAt: Date.now(),
          });
          await broadcastChannelsUpdated();
          res.json({ addedCount: synced.channels.length, source: toPublicSourceRecord(updated ?? src, synced.channels.length) });
          return;
        }

        if (src.serverUrl && isSafeExternalHttpUrl(src.serverUrl)) {
          const fetched = await fetchExternalText(src.serverUrl, 4 * 1024 * 1024);
          const parsed = parseM3U(fetched);
          if (parsed.length === 0) {
            res.status(400).json({ error: 'No valid stream links found during sync.' });
            return;
          }
          await replaceChannelsForSource(src.id, src.type, parsed);
          const updated = await updateSourceById(src.id, {
            channelCount: parsed.length,
            status: 'connected',
            lastSyncedAt: Date.now(),
          });
          await broadcastChannelsUpdated();
          res.json({ addedCount: parsed.length, source: toPublicSourceRecord(updated ?? src, parsed.length) });
          return;
        }

        res.status(400).json({ error: 'This source has no remote URL to re-sync.' });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Sync failed';
        await updateSourceById(src.id, { status: 'error', statusNote: errMsg });
        res.status(400).json({ error: errMsg });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to sync source';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/admin/sources/:id', requireAdmin, async (req, res) => {
    try {
      const ok = await deleteSourceAndChannels(String(req.params.id));
      if (!ok) {
        res.status(404).json({ error: 'Source not found.' });
        return;
      }
      await broadcastChannelsUpdated();
      res.json({ ok: true });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to delete source';
      res.status(500).json({ error: msg });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 });

  wss.on('connection', async (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || null;
    let cookieSession: StoredAdminSession | null = null;
    try {
      cookieSession = await getValidSession(cookieToken);
    } catch {
      cookieSession = null;
    }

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
      try {
        const subs = await listSubscriptions();
        sendWs(ws, { type: 'admin:devices', devices: buildLiveDevicesFromRows(subs) });
        sendWs(ws, { type: 'admin:subscriptions', subscriptions: subs });
        sendWs(ws, { type: 'admin:stats', stats: buildLiveStatsFromRows(subs) });
      } catch {
        // Ignore transient push error
      }
    }

    ws.on('message', async (raw) => {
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

          const sub = await findSubscriptionByDeviceCode(code);
          if (sub) {
            void touchSubscriptionLastSeen(code, Date.now());
          } else {
            recentPendingDevices.set(code, {
              deviceCode: code,
              deviceLabel: sock.deviceLabel,
              deviceType: sock.deviceType,
              requestedName: sock.requestedName,
              lastSeenAt: Date.now(),
            });
          }

          sendWs(ws, { type: 'device:state', payload: await buildDeviceState(code) });
          await broadcastAdminUpdates();
          return;
        }

        if (msg.type === 'device:watching') {
          sock.watchingChannel = msg.channelName ? sanitizeText(msg.channelName, 60) : undefined;
          await broadcastAdminUpdates();
          return;
        }

        if (msg.type === 'admin:auth') {
          const session = await getValidSession(msg.token || cookieToken);
          if (session) {
            sock.isAdmin = true;
            sock.adminTokenHash = session.tokenHash;
            const subs = await listSubscriptions();
            sendWs(ws, { type: 'admin:devices', devices: buildLiveDevicesFromRows(subs) });
            sendWs(ws, { type: 'admin:subscriptions', subscriptions: subs });
            sendWs(ws, { type: 'admin:stats', stats: buildLiveStatsFromRows(subs) });
          }
        }
      } catch {
        // Ignore malformed packets or transient DB errors
      }
    });

    ws.on('close', () => {
      sockets.delete(sock.id);
      void broadcastAdminUpdates();
    });

    ws.on('error', () => {
      sockets.delete(sock.id);
      void broadcastAdminUpdates();
    });
  });

  // Periodic sweep: check newly expired devices without hammering an idle database
  const lastKnownAuth = new Map<string, boolean>();
  let lastPurgeAt = Date.now();
  setInterval(async () => {
    if (sockets.size === 0) return;
    try {
      const now = Date.now();
      if (now - lastPurgeAt > 15 * 60_000) {
        lastPurgeAt = now;
        await purgeExpiredSessions();
      }
      const subs = await listSubscriptions();
      const subMap = new Map<string, SubscriptionRecord>();
      for (const s of subs) subMap.set(s.deviceCode, s);
      let changed = false;
      for (const sock of sockets.values()) {
        if (!sock.deviceCode) continue;
        const sub = subMap.get(sock.deviceCode);
        const authorized = Boolean(sub && getEffectiveStatus(sub, now) === 'active');
        const prev = lastKnownAuth.get(sock.deviceCode);
        if (prev === true && !authorized) {
          sendWs(sock.ws, { type: 'device:state', payload: await buildDeviceState(sock.deviceCode) });
          changed = true;
        }
        lastKnownAuth.set(sock.deviceCode, authorized);
      }
      if (changed) await broadcastAdminUpdates();
    } catch {
      // Skip interval sweep on transient error (no tight retry loop)
    }
  }, 60_000);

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
    console.log(`IBO IPTV4K server listening on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
