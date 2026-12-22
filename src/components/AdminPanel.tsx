import { useMemo, useState } from 'react';
import {
  Clock,
  Globe,
  LogOut,
  Plus,
  Tv,
  Smartphone,
  Monitor,
  Search,
  Trash2,
  Pause,
  Play,
  Upload,
  Check,
  Copy,
  Pencil,
  Eye,
  EyeOff,
} from 'lucide-react';
import type {
  ChannelCategory,
  ChannelSourceType,
  IptvSourceRecord,
  Language,
  LiveDeviceInfo,
  LiveVisitorStats,
  PlanId,
  SubscriptionRecord,
  SubscriptionStatus,
  TvChannel,
} from '../shared/tvTypes.ts';
import {
  formatRemaining,
  formatShortDate,
  getEffectiveStatus,
  PLAN_ORDER,
  PLANS,
} from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';
import type { LiveClockData } from '../tv/useLiveClock.ts';
import { SourcesManager } from './SourcesManager.tsx';

interface AdminPanelProps {
  t: TvTranslations;
  language: Language;
  clock: LiveClockData;
  devices: LiveDeviceInfo[];
  subscriptions: SubscriptionRecord[];
  channels: TvChannel[];
  sources: IptvSourceRecord[];
  stats: LiveVisitorStats;
  onToggleLanguage: () => void;
  onBackToTv: () => void;
  onLogout: () => void;
  onRequest: (path: string, method: string, body?: unknown) => Promise<{ ok: boolean; error?: string; data?: unknown }>;
}

type AdminTab = 'devices' | 'subscriptions' | 'channels' | 'sources';

export function AdminPanel({
  t,
  language,
  clock,
  devices,
  subscriptions,
  channels,
  sources,
  stats,
  onToggleLanguage,
  onBackToTv,
  onLogout,
  onRequest,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('devices');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Quick plan selector per device row
  const [rowPlan, setRowPlan] = useState<Record<string, PlanId>>({});

  // Subscriptions tab state
  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | SubscriptionStatus>('all');
  const [showSubForm, setShowSubForm] = useState(false);
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubPhone, setNewSubPhone] = useState('');
  const [newSubPlan, setNewSubPlan] = useState<PlanId>('1m');
  const [newSubType, setNewSubType] = useState<'mobile' | 'tv' | 'desktop'>('tv');
  const [newSubNotes, setNewSubNotes] = useState('');

  // Channels tab state
  const [showChForm, setShowChForm] = useState(false);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [chName, setChName] = useState('');
  const [chNumber, setChNumber] = useState('');
  const [chUrl, setChUrl] = useState('');
  const [chLogo, setChLogo] = useState('');
  const [chCat, setChCat] = useState<ChannelCategory>('kurdish');
  const [chQuality, setChQuality] = useState<'HD' | 'FHD' | '4K'>('HD');
  const [showImport, setShowImport] = useState(false);
  const [m3uText, setM3uText] = useState('');
  const [m3uFileName, setM3uFileName] = useState('');
  const [chSourceFilter, setChSourceFilter] = useState<'all' | ChannelSourceType>('all');

  const flash = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    window.setTimeout(() => setNotice(null), 3200);
  };

  const onlineVisitorsCount = stats.totalOnline;
  const watchingNowCount = stats.watchingNow;
  const waitingOnlineCount = stats.waitingOnline;
  const activeSubsCount = stats.activeSubs;

  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscriptions.filter((s) => {
      const st = getEffectiveStatus(s, clock.nowMs);
      if (subFilter !== 'all' && st !== subFilter) return false;
      if (q && !s.customerName.toLowerCase().includes(q) && !s.deviceCode.toLowerCase().includes(q) && !(s.phone ?? '').includes(q)) {
        return false;
      }
      return true;
    });
  }, [subscriptions, subSearch, subFilter, clock.nowMs]);

  const filteredChannels = useMemo(() => {
    if (chSourceFilter === 'all') return channels;
    return channels.filter((c) => (c.sourceType ?? 'direct') === chSourceFilter);
  }, [channels, chSourceFilter]);

  const handleCopy = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1500);
  };

  const handleQuickActivate = async (dev: LiveDeviceInfo) => {
    const plan = rowPlan[dev.deviceCode] ?? '1m';
    const res = await onRequest('/api/admin/subscriptions', 'POST', {
      deviceCode: dev.deviceCode,
      customerName: dev.requestedName || dev.deviceLabel || dev.deviceCode,
      plan,
      deviceType: dev.deviceType,
    });
    if (res.ok) {
      flash('ok', `${dev.deviceCode} — ${language === 'ckb' ? 'چالاک کرا' : 'Activated'}`);
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const handleCreateSub = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onRequest('/api/admin/subscriptions', 'POST', {
      deviceCode: newSubCode.trim().toUpperCase(),
      customerName: newSubName.trim(),
      phone: newSubPhone.trim(),
      plan: newSubPlan,
      deviceType: newSubType,
      notes: newSubNotes.trim(),
    });
    if (res.ok) {
      setNewSubCode('');
      setNewSubName('');
      setNewSubPhone('');
      setNewSubNotes('');
      setShowSubForm(false);
      flash('ok', language === 'ckb' ? 'ئیشتراک چالاک کرا و نێردرا بۆ ئامێرەکە' : 'Subscription activated live');
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const handleExtendSub = async (subId: string, plan: PlanId) => {
    const res = await onRequest(`/api/admin/subscriptions/${subId}`, 'PATCH', { extendPlan: plan });
    if (res.ok) {
      flash('ok', language === 'ckb' ? 'ماوەی ئیشتراک نوێکرایەوە' : 'Subscription renewed');
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const handleToggleSuspend = async (sub: SubscriptionRecord) => {
    const res = await onRequest(`/api/admin/subscriptions/${sub.id}`, 'PATCH', { suspended: !sub.suspended });
    if (res.ok) {
      flash('ok', sub.suspended ? (language === 'ckb' ? 'چالاککرایەوە' : 'Resumed') : (language === 'ckb' ? 'ڕاگیرا' : 'Suspended'));
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const handleDeleteSub = async (subId: string) => {
    const res = await onRequest(`/api/admin/subscriptions/${subId}`, 'DELETE');
    if (res.ok) {
      flash('ok', language === 'ckb' ? 'سڕایەوە' : 'Deleted');
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const openEditChannel = (ch: TvChannel) => {
    setEditingChannelId(ch.id);
    setChName(ch.name);
    setChNumber(String(ch.number));
    setChUrl(ch.streamUrl);
    setChLogo(ch.logoUrl || '');
    setChCat(ch.category);
    setChQuality(ch.quality);
    setShowChForm(true);
    setShowImport(false);
  };

  const resetChannelForm = () => {
    setEditingChannelId(null);
    setChName('');
    setChNumber('');
    setChUrl('');
    setChLogo('');
    setChCat('kurdish');
    setChQuality('HD');
    setShowChForm(false);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: chName.trim(),
      number: chNumber ? Number(chNumber) : undefined,
      streamUrl: chUrl.trim(),
      logoUrl: chLogo.trim() || undefined,
      category: chCat,
      quality: chQuality,
    };
    const res = editingChannelId
      ? await onRequest(`/api/admin/channels/${editingChannelId}`, 'PATCH', payload)
      : await onRequest('/api/admin/channels', 'POST', payload);
    if (res.ok) {
      resetChannelForm();
      flash('ok', language === 'ckb' ? 'کەنال پاشەکەوت کرا' : 'Channel saved');
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const handleImportM3u = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onRequest('/api/admin/channels/import', 'POST', {
      m3u: m3uText,
      filename: m3uFileName || undefined,
    });
    if (res.ok) {
      setM3uText('');
      setM3uFileName('');
      setShowImport(false);
      flash('ok', language === 'ckb' ? 'لیستی کەنالەکان هاوردە کرا' : 'Playlist imported');
    } else {
      flash('err', res.error || 'Error');
    }
  };

  const DeviceIcon = ({ kind }: { kind: 'mobile' | 'tv' | 'desktop' }) =>
    kind === 'tv' ? <Tv className="w-4 h-4 text-[#D99B26]" /> : kind === 'desktop' ? <Monitor className="w-4 h-4 text-[#94A3B8]" /> : <Smartphone className="w-4 h-4 text-[#60A5FA]" />;

  const statusColor = (st: SubscriptionStatus | 'none') =>
    st === 'active'
      ? 'text-[#34D399]'
      : st === 'expired'
      ? 'text-[#F59E0B]'
      : st === 'suspended'
      ? 'text-[#F87171]'
      : 'text-[#94A3B8]';

  return (
    <div dir={language === 'ckb' ? 'rtl' : 'ltr'} className="min-h-screen w-full bg-[#0B0F14] text-[#F1F5F9] flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-16 px-4 md:px-8 border-b border-white/10 bg-[#0B0F14]/94 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display text-2xl font-extrabold text-white whitespace-nowrap shrink-0">{t.brand}</span>
          <span className="hidden sm:inline text-white/20">/</span>
          <span className="hidden sm:inline text-sm text-[#CBD5E1] truncate">{t.adminPortal}</span>
        </div>

        <div className="hidden md:flex items-center gap-2 text-sm text-[#E2E8F0] shrink-0">
          <Clock className="w-4 h-4 text-[#D99B26]" />
          <span>{clock.dayName}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular text-[#CBD5E1]">{clock.dateStr}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular font-bold text-white">{clock.timeStr}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="h-9 px-3 rounded-md border border-white/15 hover:border-white/30 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'ckb' ? 'EN' : 'کوردی'}</span>
          </button>
          <button
            type="button"
            onClick={onBackToTv}
            className="h-9 px-3 rounded-md bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-semibold text-white whitespace-nowrap"
          >
            {t.backToTv}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="h-9 px-3 rounded-md border border-white/12 hover:border-red-400/50 text-xs font-semibold text-[#CBD5E1] hover:text-[#FCA5A5] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.signOutBtn}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 md:px-8 py-6 space-y-6">
        {/* Summary Row — Flat Hairline Cells */}
        <section className="grid grid-cols-2 lg:grid-cols-4 border border-white/10 rounded-xl bg-[#111720] divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-white/10">
          <div className="p-4 md:p-5">
            <div className="text-xs text-[#94A3B8]">{t.statOnlineVisitors}</div>
            <div className="font-mono-tabular text-2xl font-bold text-[#34D399] mt-1">{onlineVisitorsCount}</div>
          </div>
          <div className="p-4 md:p-5">
            <div className="text-xs text-[#94A3B8]">{t.statWatchingNow}</div>
            <div className="font-mono-tabular text-2xl font-bold text-[#F5C55C] mt-1">{watchingNowCount}</div>
          </div>
          <div className="p-4 md:p-5">
            <div className="text-xs text-[#94A3B8]">{t.statWaitingOnline}</div>
            <div className="font-mono-tabular text-2xl font-bold text-white mt-1">{waitingOnlineCount}</div>
          </div>
          <div className="p-4 md:p-5">
            <div className="text-xs text-[#94A3B8]">{t.statActiveSubs}</div>
            <div className="font-mono-tabular text-2xl font-bold text-white mt-1">{activeSubsCount}</div>
          </div>
        </section>

        {/* Tabs + Feedback Notice */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-1 p-1 bg-[#111720] border border-white/10 rounded-lg overflow-x-auto max-w-full">
            {([
              { id: 'devices', label: `${t.tabPending} (${devices.length})` },
              { id: 'subscriptions', label: `${t.tabSubscriptions} (${subscriptions.length})` },
              { id: 'channels', label: `${t.tabChannels} (${channels.length})` },
              { id: 'sources', label: `${t.tabSources} (${sources.length})` },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-9 px-4 rounded-md text-xs md:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id ? 'bg-[#D99B26] text-[#0B0F14]' : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#94A3B8]">
            {notice && (
              <span className={notice.kind === 'ok' ? 'text-[#34D399] font-semibold' : 'text-[#FCA5A5] font-semibold'}>
                {notice.text}
              </span>
            )}
          </div>
        </div>

        {/* TAB 1: LIVE CONNECTED DEVICES (Instant 1-Click Activation!) */}
        {tab === 'devices' && (
          <section className="bg-[#111720] border border-white/10 rounded-xl overflow-hidden">
            {devices.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#94A3B8]">{t.noDevicesYet}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-[#94A3B8]">
                      <th className="py-3 px-4 text-start font-medium">{t.deviceCodeLabel}</th>
                      <th className="py-3 px-4 text-start font-medium">{t.customerName}</th>
                      <th className="py-3 px-4 text-start font-medium">{t.planLabel}</th>
                      <th className="py-3 px-4 text-end font-medium">{t.activateNow}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {devices.map((dev) => {
                      const chosenPlan = rowPlan[dev.deviceCode] ?? '1m';
                      return (
                        <tr key={dev.deviceCode} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <DeviceIcon kind={dev.deviceType} />
                              <span className="font-mono-tabular font-bold text-[#F5C55C]">{dev.deviceCode}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(dev.deviceCode)}
                                className="text-[#64748B] hover:text-white"
                                aria-label="Copy"
                              >
                                {copiedCode === dev.deviceCode ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                            <div className="text-xs text-[#94A3B8] mt-0.5 flex items-center gap-2">
                              <span>{dev.online ? t.onlineLabel : t.offlineLabel}</span>
                              <span>·</span>
                              <span className={statusColor(dev.subscriptionStatus)}>
                                {t.statuses[dev.subscriptionStatus]}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-white">{dev.requestedName || dev.deviceLabel}</div>
                            {dev.watchingChannel && (
                              <div className="text-xs text-[#34D399] mt-0.5 truncate max-w-[220px]">
                                {t.watchingLabel}: {dev.watchingChannel}
                              </div>
                            )}
                            {dev.expiresAt && (
                              <div className="text-xs font-mono-tabular text-[#94A3B8]">
                                {formatShortDate(dev.expiresAt)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={chosenPlan}
                              onChange={(e) =>
                                setRowPlan((prev) => ({ ...prev, [dev.deviceCode]: e.target.value as PlanId }))
                              }
                              className="h-9 px-2.5 rounded-md bg-[#0B0F14] border border-white/15 text-xs text-white focus:border-[#D99B26] focus:outline-none"
                            >
                              {PLAN_ORDER.map((pid) => (
                                <option key={pid} value={pid}>
                                  {language === 'ckb' ? PLANS[pid].labelCkb : PLANS[pid].labelEn}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-4 text-end">
                            <button
                              type="button"
                              onClick={() => handleQuickActivate(dev)}
                              className="h-9 px-4 rounded-md bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-xs font-bold whitespace-nowrap transition-colors"
                            >
                              {dev.subscriptionStatus === 'active' ? t.extendLabel : t.activateNow}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: SUBSCRIPTIONS */}
        {tab === 'subscriptions' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative flex-1 max-w-xs">
                  <Search className="w-4 h-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="search"
                    value={subSearch}
                    onChange={(e) => setSubSearch(e.target.value)}
                    placeholder={t.searchSubs}
                    className="w-full h-10 ps-9 pe-3 rounded-lg bg-[#111720] border border-white/12 focus:border-[#D99B26] focus:outline-none text-sm text-white placeholder-[#64748B]"
                  />
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#111720] border border-white/10 rounded-lg">
                  {(['all', 'active', 'expired', 'suspended'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSubFilter(st)}
                      className={`h-8 px-3 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                        subFilter === st ? 'bg-white/14 text-white' : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {st === 'all' ? t.filterAll : t.statuses[st]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSubForm((v) => !v)}
                className="h-10 px-4 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{t.addSubscription}</span>
              </button>
            </div>

            {/* New Subscription Form */}
            {showSubForm && (
              <form
                onSubmit={handleCreateSub}
                className="bg-[#111720] border border-white/12 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
              >
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.deviceCodeLabel}</label>
                  <input
                    required
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value.toUpperCase())}
                    placeholder="TV-8K4P"
                    dir="ltr"
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.customerName}</label>
                  <input
                    required
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.planLabel}</label>
                  <select
                    value={newSubPlan}
                    onChange={(e) => setNewSubPlan(e.target.value as PlanId)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  >
                    {PLAN_ORDER.map((pid) => (
                      <option key={pid} value={pid}>
                        {language === 'ckb' ? PLANS[pid].labelCkb : PLANS[pid].labelEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.phoneOptional}</label>
                  <input
                    value={newSubPhone}
                    onChange={(e) => setNewSubPhone(e.target.value)}
                    dir="ltr"
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.deviceTypeLabel}</label>
                  <select
                    value={newSubType}
                    onChange={(e) => setNewSubType(e.target.value as 'mobile' | 'tv' | 'desktop')}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  >
                    <option value="tv">{t.deviceTv}</option>
                    <option value="mobile">{t.deviceMobile}</option>
                    <option value="desktop">{t.deviceDesktop}</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.notesOptional}</label>
                  <input
                    value={newSubNotes}
                    onChange={(e) => setNewSubNotes(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3 flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSubForm(false)}
                    className="h-9 px-4 rounded-lg border border-white/15 text-xs font-semibold text-[#CBD5E1] hover:text-white"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    className="h-9 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-xs font-bold"
                  >
                    {t.createSubBtn}
                  </button>
                </div>
              </form>
            )}

            <div className="bg-[#111720] border border-white/10 rounded-xl overflow-hidden">
              {filteredSubs.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#94A3B8]">{t.noSubsYet}</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-xs text-[#94A3B8]">
                        <th className="py-3 px-4 text-start font-medium">{t.customerName}</th>
                        <th className="py-3 px-4 text-start font-medium">{t.deviceCodeLabel}</th>
                        <th className="py-3 px-4 text-start font-medium">{t.planLabel}</th>
                        <th className="py-3 px-4 text-start font-medium">{t.expiresLabel}</th>
                        <th className="py-3 px-4 text-end font-medium">{t.extendLabel}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {filteredSubs.map((sub) => {
                        const st = getEffectiveStatus(sub, clock.nowMs);
                        return (
                          <tr key={sub.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 px-4">
                              <div className="font-medium text-white flex items-center gap-2">
                                <DeviceIcon kind={sub.deviceType} />
                                <span>{sub.customerName}</span>
                              </div>
                              <div className={`text-xs mt-0.5 ${statusColor(st)}`}>
                                {t.statuses[st]}
                                {sub.phone ? ` · ${sub.phone}` : ''}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono-tabular font-bold text-[#F5C55C]">
                              {sub.deviceCode}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#CBD5E1]">
                              {language === 'ckb' ? PLANS[sub.plan].shortCkb : PLANS[sub.plan].shortEn}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-mono-tabular text-xs text-white">
                                {formatShortDate(sub.expiresAt)}
                              </div>
                              <div className="text-xs text-[#94A3B8]">
                                {formatRemaining(sub.expiresAt, language, clock.nowMs)}
                              </div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <select
                                  aria-label={t.extendLabel}
                                  defaultValue=""
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleExtendSub(sub.id, e.target.value as PlanId);
                                      e.target.value = '';
                                    }
                                  }}
                                  className="h-8 px-2 rounded bg-[#0B0F14] border border-white/15 text-xs text-[#E2E8F0] focus:border-[#D99B26] focus:outline-none"
                                >
                                  <option value="" disabled>
                                    +{t.extendLabel}
                                  </option>
                                  {PLAN_ORDER.map((pid) => (
                                    <option key={pid} value={pid}>
                                      {language === 'ckb' ? PLANS[pid].shortCkb : PLANS[pid].shortEn}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSuspend(sub)}
                                  title={sub.suspended ? t.resumeBtn : t.suspendBtn}
                                  className="h-8 w-8 rounded border border-white/12 hover:border-amber-400/50 flex items-center justify-center text-[#CBD5E1]"
                                >
                                  {sub.suspended ? <Play className="w-3.5 h-3.5 text-[#34D399]" /> : <Pause className="w-3.5 h-3.5 text-[#F59E0B]" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSub(sub.id)}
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
        )}

        {/* TAB 3: CHANNELS & M3U IMPORT */}
        {tab === 'channels' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1 p-1 bg-[#111720] border border-white/10 rounded-lg overflow-x-auto">
                {(['all', 'direct', 'm3u', 'xtream', 'forever'] as const).map((srcKey) => (
                  <button
                    key={srcKey}
                    type="button"
                    onClick={() => setChSourceFilter(srcKey)}
                    className={`h-8 px-3 rounded text-xs font-semibold whitespace-nowrap ${
                      chSourceFilter === srcKey ? 'bg-white/14 text-white' : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {srcKey === 'all'
                      ? t.filterAll
                      : srcKey === 'direct'
                      ? t.sourceDirect
                      : srcKey === 'm3u'
                      ? t.sourceM3u
                      : srcKey === 'xtream'
                      ? t.sourceXtream
                      : t.sourceForever}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowImport((v) => !v);
                    setShowChForm(false);
                  }}
                  className="h-10 px-4 rounded-lg border border-white/15 hover:border-white/30 text-sm font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  <span>{t.importM3uTitle}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetChannelForm();
                    setShowChForm(true);
                    setShowImport(false);
                  }}
                  className="h-10 px-4 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.addChannel}</span>
                </button>
              </div>
            </div>

            {showImport && (
              <form onSubmit={handleImportM3u} className="bg-[#111720] border border-white/12 rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{t.importM3uTitle}</div>
                    <p className="text-xs text-[#94A3B8]">{t.importM3uDesc}</p>
                  </div>
                  <label className="h-9 px-3.5 rounded-lg border border-[#D99B26]/50 hover:bg-[#D99B26]/10 text-xs font-semibold text-[#F5C55C] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{m3uFileName || t.m3uModeFile}</span>
                    <input
                      type="file"
                      accept=".m3u,.m3u8,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        if (f.size > 4 * 1024 * 1024) {
                          flash('err', language === 'ckb' ? 'فایلەکە لە ٤ مێگابایت گەورەترە' : 'File exceeds 4 MB');
                          return;
                        }
                        try {
                          const txt = await f.text();
                          setM3uFileName(f.name);
                          setM3uText(txt);
                        } catch {
                          flash('err', t.m3uReadError);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={6}
                  required
                  dir="ltr"
                  value={m3uText}
                  onChange={(e) => setM3uText(e.target.value)}
                  placeholder={`#EXTM3U\n#EXTINF:-1 group-title="Kurdish",My Channel\nhttps://example.com/live/stream.m3u8`}
                  className="w-full p-3 rounded-lg bg-[#0B0F14] border border-white/14 text-xs font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowImport(false);
                      setM3uFileName('');
                    }}
                    className="h-9 px-4 rounded-lg border border-white/15 text-xs font-semibold text-[#CBD5E1]"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="submit"
                    className="h-9 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-xs font-bold"
                  >
                    {t.importM3uBtn}
                  </button>
                </div>
              </form>
            )}

            {showChForm && (
              <form onSubmit={handleSaveChannel} className="bg-[#111720] border border-white/12 rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.channelName}</label>
                  <input
                    required
                    value={chName}
                    onChange={(e) => setChName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.categoryLabel}</label>
                  <select
                    value={chCat}
                    onChange={(e) => setChCat(e.target.value as ChannelCategory)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  >
                    {(['kurdish', 'news', 'sports', 'movies', 'kids', 'general'] as const).map((c) => (
                      <option key={c} value={c}>{t.categories[c]}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-xs text-[#CBD5E1]">{t.channelNumber}</label>
                    <input
                      type="number"
                      min={1}
                      value={chNumber}
                      onChange={(e) => setChNumber(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-[#CBD5E1]">{t.qualityLabel}</label>
                    <select
                      value={chQuality}
                      onChange={(e) => setChQuality(e.target.value as 'HD' | 'FHD' | '4K')}
                      className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                    >
                      <option value="HD">HD</option>
                      <option value="FHD">FHD</option>
                      <option value="4K">4K</option>
                    </select>
                  </div>
                </div>
                <div className="md:col-span-2 space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.streamUrlLabel}</label>
                  <input
                    required
                    type="url"
                    dir="ltr"
                    value={chUrl}
                    onChange={(e) => setChUrl(e.target.value)}
                    placeholder="https://.../index.m3u8"
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm font-mono-tabular text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-[#CBD5E1]">{t.logoUrlOptional}</label>
                  <input
                    type="url"
                    dir="ltr"
                    value={chLogo}
                    onChange={(e) => setChLogo(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0F14] border border-white/14 text-sm text-white focus:border-[#D99B26] focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3 flex justify-end gap-2 pt-1">
                  <button type="button" onClick={resetChannelForm} className="h-9 px-4 rounded-lg border border-white/15 text-xs font-semibold text-[#CBD5E1]">
                    {t.cancelBtn}
                  </button>
                  <button type="submit" className="h-9 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-xs font-bold">
                    {t.saveBtn}
                  </button>
                </div>
              </form>
            )}

            <div className="bg-[#111720] border border-white/10 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-xs text-[#94A3B8]">
                      <th className="py-3 px-4 text-start font-medium">#</th>
                      <th className="py-3 px-4 text-start font-medium">{t.channelName}</th>
                      <th className="py-3 px-4 text-start font-medium">{t.categoryLabel}</th>
                      <th className="py-3 px-4 text-start font-medium">{t.qualityLabel}</th>
                      <th className="py-3 px-4 text-end font-medium">{t.saveBtn}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/8">
                    {filteredChannels.map((ch) => (
                      <tr key={ch.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-mono-tabular text-[#94A3B8]">{String(ch.number).padStart(2, '0')}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-white">{ch.name}</div>
                          <div className="text-xs font-mono-tabular text-[#64748B] truncate max-w-[260px]" dir="ltr">
                            {ch.streamUrl}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#CBD5E1]">
                          <span>{t.categories[ch.category]}</span>
                          {ch.sourceType && ch.sourceType !== 'direct' && (
                            <span className="ms-2 text-[#F5C55C] uppercase font-mono-tabular">
                              {ch.sourceType}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-[#CBD5E1]">{ch.quality}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRequest(`/api/admin/channels/${ch.id}`, 'PATCH', { active: !ch.active })}
                              title={ch.active ? t.activeToggle : t.hiddenToggle}
                              className="h-8 w-8 rounded border border-white/12 flex items-center justify-center text-[#CBD5E1]"
                            >
                              {ch.active ? <Eye className="w-3.5 h-3.5 text-[#34D399]" /> : <EyeOff className="w-3.5 h-3.5 text-[#64748B]" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditChannel(ch)}
                              className="h-8 w-8 rounded border border-white/12 flex items-center justify-center text-[#CBD5E1] hover:text-white"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequest(`/api/admin/channels/${ch.id}`, 'DELETE')}
                              className="h-8 w-8 rounded border border-white/12 flex items-center justify-center text-[#CBD5E1] hover:text-[#FCA5A5]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: SOURCES (M3U / XTREAM / FOREVER) */}
        {tab === 'sources' && (
          <SourcesManager
            t={t}
            language={language}
            sources={sources}
            onRequest={onRequest}
            onFlash={flash}
          />
        )}
      </main>
    </div>
  );
}
