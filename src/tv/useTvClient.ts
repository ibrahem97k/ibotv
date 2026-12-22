import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AdminBootstrapStatus,
  DeviceAuthState,
  IptvSourceRecord,
  LiveDeviceInfo,
  LiveVisitorStats,
  ServerWsMessage,
  SubscriptionRecord,
  TvChannel,
} from '../shared/tvTypes.ts';

const DEVICE_CODE_KEY = 'ib_tv_device_code';
const DEVICE_NAME_KEY = 'ib_tv_device_name';
const DEVICE_TYPE_KEY = 'ib_tv_device_type';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const EMPTY_STATS: LiveVisitorStats = {
  totalOnline: 0,
  watchingNow: 0,
  waitingOnline: 0,
  activeSubs: 0,
};

function generateDeviceCode(): string {
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  let out = 'TV-';
  for (let i = 0; i < 6; i++) {
    out += CODE_CHARS[arr[i] % CODE_CHARS.length];
  }
  return out;
}

function detectDeviceType(): 'mobile' | 'tv' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('smart-tv') || ua.includes('smarttv') || ua.includes('tizen') || ua.includes('webos') || ua.includes('appletv') || ua.includes('googletv') || ua.includes('android tv')) {
    return 'tv';
  }
  if (/iphone|ipad|ipod|android|mobile/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

function detectDeviceLabel(kind: 'mobile' | 'tv' | 'desktop'): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent;
  if (kind === 'tv') return 'Smart TV';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) return 'Android';
  if (/Mac/i.test(ua)) return 'Mac';
  if (/Windows/i.test(ua)) return 'Windows PC';
  return 'Web Browser';
}

export function getOrCreateDeviceCode(): string {
  const saved = localStorage.getItem(DEVICE_CODE_KEY);
  if (saved && /^[A-Z0-9-]{4,14}$/.test(saved)) return saved;
  const created = generateDeviceCode();
  localStorage.setItem(DEVICE_CODE_KEY, created);
  return created;
}

export function useTvClient() {
  const [deviceCode] = useState<string>(() => getOrCreateDeviceCode());
  const [deviceType, setDeviceTypeState] = useState<'mobile' | 'tv' | 'desktop'>(() => {
    const saved = localStorage.getItem(DEVICE_TYPE_KEY);
    if (saved === 'mobile' || saved === 'tv' || saved === 'desktop') return saved;
    return detectDeviceType();
  });
  const [requestedName, setRequestedNameState] = useState<string>(() => localStorage.getItem(DEVICE_NAME_KEY) || '');

  const [wsConnected, setWsConnected] = useState(false);
  const [deviceState, setDeviceState] = useState<DeviceAuthState | null>(null);
  const [loadingDevice, setLoadingDevice] = useState(true);

  // Admin state — persisted securely via HttpOnly cookie on server (never localStorage!)
  const [adminStatus, setAdminStatus] = useState<AdminBootstrapStatus>({ configured: true, envManaged: false });
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [adminDevices, setAdminDevices] = useState<LiveDeviceInfo[]>([]);
  const [adminSubscriptions, setAdminSubscriptions] = useState<SubscriptionRecord[]>([]);
  const [adminChannels, setAdminChannels] = useState<TvChannel[]>([]);
  const [adminSources, setAdminSources] = useState<IptvSourceRecord[]>([]);
  const [adminStats, setAdminStats] = useState<LiveVisitorStats>(EMPTY_STATS);
  const [channelsSyncNotice, setChannelsSyncNotice] = useState<{ count: number; at: number } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const lastChannelsVersionRef = useRef<number>(0);
  const adminTokenRef = useRef<string | null>(null);
  const adminAuthRef = useRef(false);
  const reqNameRef = useRef(requestedName);
  const devTypeRef = useRef(deviceType);
  const watchingChannelRef = useRef<string | null>(null);

  adminTokenRef.current = adminToken;
  adminAuthRef.current = adminAuthenticated;
  reqNameRef.current = requestedName;
  devTypeRef.current = deviceType;

  const buildAdminHeaders = useCallback((tokenOverride?: string | null, includeJson = false): HeadersInit => {
    const headers: Record<string, string> = {
      'X-Requested-With': 'IBTV',
    };
    const tok = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
    if (tok) {
      headers.Authorization = `Bearer ${tok}`;
    }
    if (includeJson) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }, []);

  const sendRegister = useCallback(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'device:register',
          deviceCode,
          deviceLabel: detectDeviceLabel(devTypeRef.current),
          deviceType: devTypeRef.current,
          requestedName: reqNameRef.current || undefined,
          watchingChannel: watchingChannelRef.current || undefined,
        })
      );
    }
  }, [deviceCode]);

  const sendAdminAuth = useCallback((token?: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(token ? { type: 'admin:auth', token } : { type: 'admin:auth' }));
    }
  }, []);

  const reportWatchingChannel = useCallback((channelName: string | null) => {
    watchingChannelRef.current = channelName;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'device:watching', channelName }));
    }
  }, []);

  const refreshAdminOverview = useCallback(async (tok?: string) => {
    const res = await fetch('/api/admin/overview', {
      credentials: 'include',
      headers: buildAdminHeaders(tok),
    });
    if (res.status === 401) {
      setAdminToken(null);
      setAdminAuthenticated(false);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    setAdminSubscriptions(data.subscriptions ?? []);
    setAdminDevices(data.devices ?? []);
    setAdminChannels(data.channels ?? []);
    setAdminSources(data.sources ?? []);
    if (data.stats) setAdminStats(data.stats);
  }, [buildAdminHeaders]);

  const connect = useCallback(() => {
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      sendRegister();
      if (adminTokenRef.current) {
        sendAdminAuth(adminTokenRef.current);
      } else if (adminAuthRef.current) {
        sendAdminAuth();
      }
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 25_000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data as string) as ServerWsMessage;
        if (msg.type === 'device:state') {
          const prevVer = lastChannelsVersionRef.current;
          const nextVer = msg.payload.channelsVersion ?? 0;
          if (msg.payload.authorized && prevVer > 0 && nextVer > prevVer) {
            setChannelsSyncNotice({ count: msg.payload.channels.length, at: Date.now() });
          }
          if (nextVer > prevVer) lastChannelsVersionRef.current = nextVer;
          setDeviceState(msg.payload);
          setLoadingDevice(false);
        } else if (msg.type === 'channels:updated') {
          if (msg.version && msg.version > lastChannelsVersionRef.current) {
            lastChannelsVersionRef.current = msg.version;
          }
          setDeviceState((prev) => (prev ? { ...prev, channels: msg.channels, channelsVersion: msg.version ?? prev.channelsVersion } : prev));
          setChannelsSyncNotice({ count: msg.channels.length, at: Date.now() });
        } else if (msg.type === 'admin:devices') {
          setAdminDevices(msg.devices);
        } else if (msg.type === 'admin:subscriptions') {
          setAdminSubscriptions(msg.subscriptions);
        } else if (msg.type === 'admin:channels') {
          setAdminChannels(msg.channels);
          setAdminSources(msg.sources);
        } else if (msg.type === 'admin:stats') {
          setAdminStats(msg.stats);
        }
      } catch {
        // ignore invalid packets
      }
    };

    ws.onclose = () => {
      if (pingTimerRef.current) {
        window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
      }
      wsRef.current = null;
      setWsConnected(false);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = window.setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [sendRegister, sendAdminAuth]);

  const syncDeviceFromHttp = useCallback(() => {
    fetch(`/api/device/${encodeURIComponent(deviceCode)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DeviceAuthState | null) => {
        if (!d) return;
        const prevVer = lastChannelsVersionRef.current;
        const nextVer = d.channelsVersion ?? 0;
        if (d.authorized && prevVer > 0 && nextVer > prevVer) {
          setChannelsSyncNotice({ count: d.channels.length, at: Date.now() });
        }
        if (nextVer > prevVer) lastChannelsVersionRef.current = nextVer;
        setDeviceState(d);
      })
      .catch(() => {})
      .finally(() => setLoadingDevice(false));
  }, [deviceCode]);

  // Initial HTTP fetch + persistent cookie session check + WebSocket connection
  useEffect(() => {
    syncDeviceFromHttp();

    fetch('/api/admin/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((s: AdminBootstrapStatus | null) => {
        if (s) setAdminStatus(s);
      })
      .catch(() => {});

    fetch('/api/admin/me', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'IBTV' },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((me: { username?: string } | null) => {
        if (me) {
          setAdminAuthenticated(true);
          sendAdminAuth();
          refreshAdminOverview();
        }
      })
      .catch(() => {});

    connect();

    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        syncDeviceFromHttp();
        connect();
      }
    };
    const handleOnline = () => {
      syncDeviceFromHttp();
      connect();
    };
    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('online', handleOnline);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [connect, refreshAdminOverview, sendAdminAuth, syncDeviceFromHttp]);

  const setDeviceType = useCallback((kind: 'mobile' | 'tv' | 'desktop') => {
    setDeviceTypeState(kind);
    devTypeRef.current = kind;
    localStorage.setItem(DEVICE_TYPE_KEY, kind);
    sendRegister();
  }, [sendRegister]);

  const submitDeviceRequest = useCallback((name: string, kind: 'mobile' | 'tv' | 'desktop') => {
    const clean = name.trim().slice(0, 50);
    setRequestedNameState(clean);
    reqNameRef.current = clean;
    localStorage.setItem(DEVICE_NAME_KEY, clean);
    setDeviceTypeState(kind);
    devTypeRef.current = kind;
    localStorage.setItem(DEVICE_TYPE_KEY, kind);
    sendRegister();
  }, [sendRegister]);

  const refreshAdminStatus = useCallback(async () => {
    const res = await fetch('/api/admin/status');
    if (res.ok) {
      const s = (await res.json()) as AdminBootstrapStatus;
      setAdminStatus(s);
    }
  }, []);

  const adminSetup = useCallback(async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/admin/setup', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'IBTV',
      },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Setup failed' };
    setAdminToken(data.token ?? null);
    setAdminAuthenticated(true);
    setAdminStatus((prev) => ({ ...prev, configured: true }));
    sendAdminAuth(data.token);
    await refreshAdminOverview(data.token);
    return { ok: true };
  }, [refreshAdminOverview, sendAdminAuth]);

  const adminLogin = useCallback(async (username: string, password: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'IBTV',
      },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Login failed' };
    setAdminToken(data.token ?? null);
    setAdminAuthenticated(true);
    sendAdminAuth(data.token);
    await refreshAdminOverview(data.token);
    return { ok: true };
  }, [refreshAdminOverview, sendAdminAuth]);

  const adminLogout = useCallback(async () => {
    const tok = adminTokenRef.current;
    setAdminToken(null);
    setAdminAuthenticated(false);
    setAdminDevices([]);
    setAdminSubscriptions([]);
    setAdminChannels([]);
    setAdminSources([]);
    setAdminStats(EMPTY_STATS);
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(tok),
    }).catch(() => {});
  }, [buildAdminHeaders]);

  const adminRequest = useCallback(async (path: string, method: string, body?: unknown) => {
    if (!adminAuthenticated && !adminTokenRef.current) return { ok: false, error: 'Not signed in' };
    const res = await fetch(path, {
      method,
      credentials: 'include',
      headers: buildAdminHeaders(undefined, true),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) {
      setAdminToken(null);
      setAdminAuthenticated(false);
      return { ok: false, error: 'Session expired' };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Request failed' };
    await refreshAdminOverview();
    return { ok: true, data };
  }, [adminAuthenticated, buildAdminHeaders, refreshAdminOverview]);

  return {
    deviceCode,
    deviceType,
    requestedName,
    wsConnected,
    deviceState,
    loadingDevice,
    setDeviceType,
    submitDeviceRequest,
    reportWatchingChannel,
    channelsSyncNotice,
    // Admin
    adminStatus,
    adminAuthenticated,
    adminDevices,
    adminSubscriptions,
    adminChannels,
    adminSources,
    adminStats,
    refreshAdminStatus,
    refreshAdminOverview,
    adminSetup,
    adminLogin,
    adminLogout,
    adminRequest,
  };
}
