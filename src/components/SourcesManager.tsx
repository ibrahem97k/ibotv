import { useRef, useState } from 'react';
import {
  FileUp,
  Link as LinkIcon,
  RefreshCw,
  Satellite,
  Server,
  Trash2,
  FileText,
  Upload,
  Check,
  Loader2,
} from 'lucide-react';
import type { IptvSourceRecord, Language } from '../shared/tvTypes.ts';
import { formatShortDate } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';

interface SourcesManagerProps {
  t: TvTranslations;
  language: Language;
  sources: IptvSourceRecord[];
  onRequest: (path: string, method: string, body?: unknown) => Promise<{ ok: boolean; error?: string; data?: unknown }>;
  onFlash: (kind: 'ok' | 'err', text: string) => void;
}

type SourceSubTab = 'm3u' | 'xtream' | 'forever';
type M3uMode = 'file' | 'url' | 'text';

const MAX_M3U_BYTES = 4 * 1024 * 1024;

function countM3uEntries(text: string): number {
  const lines = text.split(/\r?\n/);
  let count = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (/^https?:\/\//i.test(line)) count += 1;
  }
  return count;
}

export function SourcesManager({ t, language, sources, onRequest, onFlash }: SourcesManagerProps) {
  const [subTab, setSubTab] = useState<SourceSubTab>('m3u');
  const [busy, setBusy] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  // M3U form state
  const [m3uMode, setM3uMode] = useState<M3uMode>('file');
  const [m3uSourceName, setM3uSourceName] = useState('');
  const [m3uFileName, setM3uFileName] = useState('');
  const [m3uFileContent, setM3uFileContent] = useState('');
  const [m3uFileCount, setM3uFileCount] = useState(0);
  const [m3uUrl, setM3uUrl] = useState('');
  const [m3uText, setM3uText] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const m3uInputRef = useRef<HTMLInputElement | null>(null);

  // Xtream form state
  const [xtName, setXtName] = useState('');
  const [xtServer, setXtServer] = useState('');
  const [xtUser, setXtUser] = useState('');
  const [xtPass, setXtPass] = useState('');

  // Forever form state
  const [fvName, setFvName] = useState('');
  const [fvHost, setFvHost] = useState('');
  const [fvPort, setFvPort] = useState('');
  const [fvCode, setFvCode] = useState('');
  const [fvExpiry, setFvExpiry] = useState('');
  const [fvBridgeUrl, setFvBridgeUrl] = useState('');
  const [fvFileName, setFvFileName] = useState('');
  const [fvFileContent, setFvFileContent] = useState('');
  const [fvFileCount, setFvFileCount] = useState(0);
  const fvInputRef = useRef<HTMLInputElement | null>(null);

  const readPlaylistFile = async (file: File, target: 'm3u' | 'forever') => {
    if (file.size > MAX_M3U_BYTES) {
      onFlash('err', language === 'ckb' ? 'قەبارەی فایلەکە لە ٤ مێگابایت زیاترە' : 'File exceeds 4 MB limit');
      return;
    }
    try {
      const content = await file.text();
      const detected = countM3uEntries(content);
      if (target === 'm3u') {
        setM3uFileName(file.name);
        setM3uFileContent(content);
        setM3uFileCount(detected);
        if (!m3uSourceName.trim()) {
          setM3uSourceName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
        }
      } else {
        setFvFileName(file.name);
        setFvFileContent(content);
        setFvFileCount(detected);
      }
      if (detected === 0) {
        onFlash('err', language === 'ckb' ? 'هیچ لینکێکی پەخش لەم فایلەدا نەدۆزرایەوە' : 'No http/https stream links found in file');
      }
    } catch {
      onFlash('err', t.m3uReadError);
    }
  };

  const handleM3uSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (m3uMode === 'file' && !m3uFileContent.trim()) {
      onFlash('err', t.m3uUploadLabel);
      return;
    }
    setBusy(true);
    try {
      const payload =
        m3uMode === 'url'
          ? { sourceName: m3uSourceName.trim(), url: m3uUrl.trim() }
          : m3uMode === 'file'
          ? { sourceName: m3uSourceName.trim(), filename: m3uFileName, m3u: m3uFileContent }
          : { sourceName: m3uSourceName.trim(), m3u: m3uText };
      const res = await onRequest('/api/admin/channels/import', 'POST', payload);
      if (res.ok) {
        const count = (res.data as { addedCount?: number } | undefined)?.addedCount ?? 0;
        setM3uSourceName('');
        setM3uFileName('');
        setM3uFileContent('');
        setM3uFileCount(0);
        setM3uUrl('');
        setM3uText('');
        onFlash('ok', `${count} ${t.channelsCountLabel} — ${language === 'ckb' ? 'زیاد کران' : 'imported'}`);
      } else {
        onFlash('err', res.error || 'Import failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleXtreamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await onRequest('/api/admin/sources/xtream', 'POST', {
        name: xtName.trim() || 'Xtream Server',
        serverUrl: xtServer.trim(),
        username: xtUser.trim(),
        password: xtPass,
      });
      if (res.ok) {
        const count = (res.data as { addedCount?: number } | undefined)?.addedCount ?? 0;
        setXtName('');
        setXtServer('');
        setXtUser('');
        setXtPass('');
        onFlash('ok', `Xtream: ${count} ${t.channelsCountLabel}`);
      } else {
        onFlash('err', res.error || 'Xtream connection failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForeverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await onRequest('/api/admin/sources/forever', 'POST', {
        name: fvName.trim() || 'Forever Server',
        serverUrl: fvHost.trim(),
        port: fvPort.trim() ? Number(fvPort) : undefined,
        activationCode: fvCode.trim(),
        expiresAt: fvExpiry || undefined,
        m3uUrl: fvBridgeUrl.trim() || undefined,
        m3u: fvFileContent || undefined,
        filename: fvFileName || undefined,
      });
      if (res.ok) {
        const count = (res.data as { addedCount?: number } | undefined)?.addedCount ?? 0;
        setFvName('');
        setFvHost('');
        setFvPort('');
        setFvCode('');
        setFvExpiry('');
        setFvBridgeUrl('');
        setFvFileName('');
        setFvFileContent('');
        setFvFileCount(0);
        onFlash(
          'ok',
          count > 0
            ? `Forever: ${count} ${t.channelsCountLabel}`
            : language === 'ckb'
            ? 'پرۆفایلی Forever پاشەکەوت کرا'
            : 'Forever profile saved'
        );
      } else {
        onFlash('err', res.error || 'Failed to save Forever profile');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSyncSource = async (src: IptvSourceRecord) => {
    setSyncingId(src.id);
    try {
      const res = await onRequest(`/api/admin/sources/${src.id}/sync`, 'POST');
      if (res.ok) {
        const count = (res.data as { addedCount?: number } | undefined)?.addedCount ?? 0;
        onFlash('ok', `${src.name}: ${count} ${t.channelsCountLabel}`);
      } else {
        onFlash('err', res.error || 'Sync failed');
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteSource = async (src: IptvSourceRecord) => {
    const res = await onRequest(`/api/admin/sources/${src.id}`, 'DELETE');
    if (res.ok) {
      onFlash('ok', language === 'ckb' ? 'سەرچاوە و کەنالەکانی سڕانەوە' : 'Source removed');
    } else {
      onFlash('err', res.error || 'Delete failed');
    }
  };

  const sourceLabel = (kind: IptvSourceRecord['type']) =>
    kind === 'xtream' ? t.sourceXtream : kind === 'forever' ? t.sourceForever : t.sourceM3u;

  const statusText = (st: IptvSourceRecord['status']) =>
    st === 'connected' ? t.sourceStatusConnected : st === 'error' ? t.sourceStatusError : t.sourceStatusPending;

  const statusTone = (st: IptvSourceRecord['status']) =>
    st === 'connected' ? 'text-[#34D399]' : st === 'error' ? 'text-[#FCA5A5]' : 'text-[#F5C55C]';

  return (
    <section className="space-y-6">
      {/* Sub-navigation: M3U | Xtream | Forever */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#111720] border border-white/10 rounded-lg w-fit">
        {([
          { id: 'm3u', label: t.sourceM3u, icon: FileUp },
          { id: 'xtream', label: t.sourceXtream, icon: Server },
          { id: 'forever', label: t.sourceForever, icon: Satellite },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`h-9 px-4 rounded-md text-xs md:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                active ? 'bg-[#D99B26] text-[#0B0F14]' : 'text-[#CBD5E1] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: M3U (File Upload / URL / Text) */}
      {subTab === 'm3u' && (
        <form onSubmit={handleM3uSubmit} className="bg-[#111720] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-white">{t.importM3uTitle}</h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">{t.importM3uDesc}</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#0B0F14] border border-white/10 rounded-lg">
              {([
                { id: 'file', label: t.m3uModeFile, icon: Upload },
                { id: 'url', label: t.m3uModeUrl, icon: LinkIcon },
                { id: 'text', label: t.m3uModeText, icon: FileText },
              ] as const).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setM3uMode(m.id)}
                    className={`h-8 px-3 rounded text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                      m3uMode === m.id ? 'bg-white/14 text-white' : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-w-sm space-y-1">
            <label className="block text-xs text-[#CBD5E1]">{t.sourceNameLabel}</label>
            <input
              value={m3uSourceName}
              onChange={(e) => setM3uSourceName(e.target.value)}
              placeholder={t.sourceNamePlaceholder}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
            />
          </div>

          {m3uMode === 'file' && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) readPlaylistFile(dropped, 'm3u');
              }}
              onClick={() => m3uInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  m3uInputRef.current?.click();
                }
              }}
              className={`border border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-[#D99B26] bg-[#D99B26]/10'
                  : m3uFileName
                  ? 'border-[#34D399]/60 bg-[#34D399]/5'
                  : 'border-white/20 bg-[#0B0F14] hover:border-[#D99B26]/60'
              }`}
            >
              <input
                ref={m3uInputRef}
                type="file"
                accept=".m3u,.m3u8,.txt,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) readPlaylistFile(chosen, 'm3u');
                  e.target.value = '';
                }}
              />
              {m3uFileName ? (
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#34D399]">
                    <Check className="w-4 h-4" />
                    <span dir="ltr">{m3uFileName}</span>
                  </div>
                  <div className="text-xs text-[#CBD5E1] font-mono-tabular">
                    {m3uFileCount} {t.m3uDetectedCount}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <FileUp className="w-7 h-7 text-[#D99B26] mx-auto" />
                  <div className="text-sm font-semibold text-white">{t.m3uUploadLabel}</div>
                  <div className="text-xs text-[#64748B]">{t.m3uUploadHint}</div>
                </div>
              )}
            </div>
          )}

          {m3uMode === 'url' && (
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.m3uUrlLabel}</label>
              <input
                required
                type="url"
                dir="ltr"
                value={m3uUrl}
                onChange={(e) => setM3uUrl(e.target.value)}
                placeholder="https://example.com/playlist.m3u"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
          )}

          {m3uMode === 'text' && (
            <textarea
              rows={6}
              required
              dir="ltr"
              value={m3uText}
              onChange={(e) => setM3uText(e.target.value)}
              placeholder={`#EXTM3U\n#EXTINF:-1 group-title="Kurdish",Channel Name\nhttps://example.com/live/stream.m3u8`}
              className="w-full p-3 rounded-lg bg-[#0B0F14] border border-white/14 text-xs font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
            />
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] disabled:opacity-50 text-[#0B0F14] text-sm font-bold inline-flex items-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.importM3uBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION 2: XTREAM CODES */}
      {subTab === 'xtream' && (
        <form onSubmit={handleXtreamSubmit} className="bg-[#111720] border border-white/10 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white">{t.xtreamTitle}</h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">{t.xtreamDesc}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.sourceNameLabel}</label>
              <input
                value={xtName}
                onChange={(e) => setXtName(e.target.value)}
                placeholder={t.sourceNamePlaceholder}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.xtreamServerLabel}</label>
              <input
                required
                type="url"
                dir="ltr"
                value={xtServer}
                onChange={(e) => setXtServer(e.target.value)}
                placeholder="http://server.example.com:8080"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.xtreamUserLabel}</label>
              <input
                required
                dir="ltr"
                autoComplete="off"
                value={xtUser}
                onChange={(e) => setXtUser(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.xtreamPassLabel}</label>
              <input
                required
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={xtPass}
                onChange={(e) => setXtPass(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] disabled:opacity-50 text-[#0B0F14] text-sm font-bold inline-flex items-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.xtreamConnectBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION 3: FOREVER SERVER */}
      {subTab === 'forever' && (
        <form onSubmit={handleForeverSubmit} className="bg-[#111720] border border-white/10 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-base font-bold text-white">{t.foreverTitle}</h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">{t.foreverDesc}</p>
          </div>

          <div className="p-3 rounded-lg bg-[#0B0F14] border border-white/10 text-xs text-[#CBD5E1]">
            {t.foreverBridgeNote}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.sourceNameLabel}</label>
              <input
                value={fvName}
                onChange={(e) => setFvName(e.target.value)}
                placeholder="Forever VIP"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.foreverHostLabel}</label>
              <input
                dir="ltr"
                value={fvHost}
                onChange={(e) => setFvHost(e.target.value)}
                placeholder="server.example.com"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.foreverPortLabel}</label>
              <input
                type="number"
                min={1}
                max={65535}
                dir="ltr"
                value={fvPort}
                onChange={(e) => setFvPort(e.target.value)}
                placeholder="40"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.foreverCodeLabel}</label>
              <input
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={fvCode}
                onChange={(e) => setFvCode(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.foreverExpiryOptional}</label>
              <input
                type="date"
                dir="ltr"
                value={fvExpiry}
                onChange={(e) => setFvExpiry(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs text-[#CBD5E1]">{t.foreverBridgeUrlOptional}</label>
              <input
                type="url"
                dir="ltr"
                value={fvBridgeUrl}
                onChange={(e) => setFvBridgeUrl(e.target.value)}
                placeholder="https://.../playlist.m3u"
                className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white placeholder-[#64748B] focus:border-[#D99B26] focus:outline-none"
              />
            </div>
          </div>

          {/* Optional M3U file bridge for Forever */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <input
                ref={fvInputRef}
                type="file"
                accept=".m3u,.m3u8,.txt"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) readPlaylistFile(chosen, 'forever');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fvInputRef.current?.click()}
                className="h-9 px-3.5 rounded-lg border border-white/15 hover:border-white/30 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5"
              >
                <FileUp className="w-3.5 h-3.5 text-[#D99B26]" />
                <span>{fvFileName ? `${fvFileName} (${fvFileCount})` : t.m3uModeFile}</span>
              </button>
              {fvFileName && (
                <button
                  type="button"
                  onClick={() => {
                    setFvFileName('');
                    setFvFileContent('');
                    setFvFileCount(0);
                  }}
                  className="text-xs text-[#94A3B8] hover:text-white"
                >
                  {t.cancelBtn}
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] disabled:opacity-50 text-[#0B0F14] text-sm font-bold inline-flex items-center gap-2"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.foreverSaveBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* SAVED SOURCES LIST */}
      <div className="bg-[#111720] border border-white/10 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 text-xs font-semibold text-[#CBD5E1]">
          {t.savedSourcesTitle} ({sources.length})
        </div>
        {sources.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#94A3B8]">{t.noSourcesYet}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#94A3B8]">
                  <th className="py-3 px-4 text-start font-medium">{t.sourceNameLabel}</th>
                  <th className="py-3 px-4 text-start font-medium">{t.categoryLabel}</th>
                  <th className="py-3 px-4 text-start font-medium">{t.statTotalChannels}</th>
                  <th className="py-3 px-4 text-start font-medium">{t.lastSyncedLabel}</th>
                  <th className="py-3 px-4 text-end font-medium">{t.saveBtn}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {sources.map((src) => {
                  const canSync = src.type === 'xtream' || Boolean(src.serverUrl && /^https?:\/\//i.test(src.serverUrl));
                  return (
                    <tr key={src.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-white">{src.name}</div>
                        <div className="text-xs text-[#94A3B8] mt-0.5 flex flex-wrap items-center gap-2">
                          <span className={statusTone(src.status)}>{statusText(src.status)}</span>
                          {src.playlistName && <span dir="ltr">{src.playlistName}</span>}
                          {src.maskedCode && <span className="font-mono-tabular" dir="ltr">{src.maskedCode}</span>}
                          {src.username && <span className="font-mono-tabular" dir="ltr">{src.username}</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#F5C55C]">{sourceLabel(src.type)}</td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-white">{src.channelCount}</td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-[#94A3B8]">
                        {src.lastSyncedAt ? formatShortDate(src.lastSyncedAt) : src.expiresAt ? formatShortDate(src.expiresAt) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {canSync && (
                            <button
                              type="button"
                              disabled={syncingId === src.id}
                              onClick={() => handleSyncSource(src)}
                              title={t.syncNowBtn}
                              className="h-8 px-2.5 rounded border border-white/12 hover:border-[#D99B26]/60 text-xs text-[#E2E8F0] inline-flex items-center gap-1"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${syncingId === src.id ? 'animate-spin' : ''}`} />
                              <span className="hidden sm:inline">{t.syncNowBtn}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSource(src)}
                            title={t.deleteBtn}
                            className="h-8 w-8 rounded border border-white/12 hover:border-red-400/50 flex items-center justify-center text-[#CBD5E1] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
