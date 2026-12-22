export type Language = 'ckb' | 'en';

export type PlanId = 'test' | '1m' | '3m' | '6m' | '1y';

export type ChannelCategory = 'kurdish' | 'news' | 'sports' | 'movies' | 'kids' | 'general';

export type ChannelSourceType = 'direct' | 'm3u' | 'xtream' | 'forever';

export type SubscriptionStatus = 'active' | 'expired' | 'suspended';

export interface PlanDef {
  id: PlanId;
  durationMs: number;
  labelCkb: string;
  labelEn: string;
  shortCkb: string;
  shortEn: string;
}

export const PLANS: Record<PlanId, PlanDef> = {
  test: {
    id: 'test',
    durationMs: 24 * 60 * 60 * 1000, // 24 hours test
    labelCkb: 'تێست (٢٤ کاتژمێر)',
    labelEn: 'Test (24 Hours)',
    shortCkb: 'تێست',
    shortEn: 'Test',
  },
  '1m': {
    id: '1m',
    durationMs: 30 * 24 * 60 * 60 * 1000,
    labelCkb: '١ مانگ (٣٠ ڕۆژ)',
    labelEn: '1 Month (30 Days)',
    shortCkb: '١ مانگ',
    shortEn: '1 Month',
  },
  '3m': {
    id: '3m',
    durationMs: 90 * 24 * 60 * 60 * 1000,
    labelCkb: '٣ مانگ (٩٠ ڕۆژ)',
    labelEn: '3 Months (90 Days)',
    shortCkb: '٣ مانگ',
    shortEn: '3 Months',
  },
  '6m': {
    id: '6m',
    durationMs: 180 * 24 * 60 * 60 * 1000,
    labelCkb: '٦ مانگ (١٨٠ ڕۆژ)',
    labelEn: '6 Months (180 Days)',
    shortCkb: '٦ مانگ',
    shortEn: '6 Months',
  },
  '1y': {
    id: '1y',
    durationMs: 365 * 24 * 60 * 60 * 1000,
    labelCkb: '١ ساڵ (٣٦٥ ڕۆژ)',
    labelEn: '1 Year (365 Days)',
    shortCkb: '١ ساڵ',
    shortEn: '1 Year',
  },
};

export const PLAN_ORDER: PlanId[] = ['test', '1m', '3m', '6m', '1y'];

export interface TvChannel {
  id: string;
  number: number;
  name: string;
  category: ChannelCategory;
  streamUrl: string;
  logoUrl?: string;
  quality: 'HD' | 'FHD' | '4K';
  active: boolean;
  sourceType?: ChannelSourceType;
  sourceId?: string;
}

export interface IptvSourceRecord {
  id: string;
  type: 'm3u' | 'xtream' | 'forever';
  name: string;
  serverUrl?: string;
  port?: number;
  username?: string;
  hasSecret: boolean;
  maskedCode?: string;
  playlistName?: string;
  expiresAt?: number;
  channelCount: number;
  status: 'connected' | 'pending' | 'error';
  statusNote?: string;
  createdAt: number;
  lastSyncedAt?: number;
}

export interface SubscriptionRecord {
  id: string;
  deviceCode: string;
  customerName: string;
  phone?: string;
  plan: PlanId;
  deviceType: 'mobile' | 'tv' | 'desktop';
  notes?: string;
  createdAt: number;
  activatedAt: number;
  expiresAt: number;
  suspended: boolean;
  lastSeenAt: number;
}

export interface LiveDeviceInfo {
  deviceCode: string;
  deviceLabel: string;
  deviceType: 'mobile' | 'tv' | 'desktop';
  connectedAt: number;
  requestedName?: string;
  online: boolean;
  subscriptionStatus: 'none' | SubscriptionStatus;
  subscriptionId?: string;
  expiresAt?: number;
  watchingChannel?: string;
}

export interface LiveVisitorStats {
  totalOnline: number;
  watchingNow: number;
  waitingOnline: number;
  activeSubs: number;
}

export interface DeviceAuthState {
  deviceCode: string;
  authorized: boolean;
  status: 'none' | SubscriptionStatus;
  subscription?: {
    id: string;
    customerName: string;
    plan: PlanId;
    activatedAt: number;
    expiresAt: number;
  };
  channels: TvChannel[];
  channelsVersion?: number;
  serverTime: number;
}

export interface AdminBootstrapStatus {
  configured: boolean;
  envManaged: boolean;
  suggestedUsername?: string;
}

export function getEffectiveStatus(sub: SubscriptionRecord, now = Date.now()): SubscriptionStatus {
  if (sub.suspended) return 'suspended';
  if (sub.expiresAt <= now) return 'expired';
  return 'active';
}

export function formatRemaining(expiresAt: number, lang: Language, now = Date.now()): string {
  const diff = expiresAt - now;
  if (diff <= 0) return lang === 'ckb' ? 'بەسەرچووە' : 'Expired';
  const totalMin = Math.floor(diff / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) {
    return lang === 'ckb' ? `${days} ڕۆژ و ${hours} کاتژمێر` : `${days}d ${hours}h left`;
  }
  if (hours > 0) {
    return lang === 'ckb' ? `${hours} کاتژمێر و ${mins} خولەک` : `${hours}h ${mins}m left`;
  }
  return lang === 'ckb' ? `${Math.max(1, mins)} خولەک` : `${Math.max(1, mins)}m left`;
}

export function formatShortDate(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

export type ServerWsMessage =
  | { type: 'device:state'; payload: DeviceAuthState }
  | { type: 'channels:updated'; channels: TvChannel[]; version?: number }
  | { type: 'admin:devices'; devices: LiveDeviceInfo[] }
  | { type: 'admin:subscriptions'; subscriptions: SubscriptionRecord[] }
  | { type: 'admin:channels'; channels: TvChannel[]; sources: IptvSourceRecord[] }
  | { type: 'admin:stats'; stats: LiveVisitorStats }
  | { type: 'pong'; serverTime: number };

export type ClientWsMessage =
  | { type: 'device:register'; deviceCode: string; deviceLabel: string; deviceType: 'mobile' | 'tv' | 'desktop'; requestedName?: string; watchingChannel?: string }
  | { type: 'device:watching'; channelName: string | null }
  | { type: 'admin:auth'; token?: string }
  | { type: 'ping' };
