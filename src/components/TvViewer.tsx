import { useEffect, useMemo, useState } from 'react';
import { Clock, Globe, MessageCircle, MessageSquare, Phone, Search, ShieldCheck, Tv } from 'lucide-react';
import type { ChannelCategory, DeviceAuthState, Language, TvChannel } from '../shared/tvTypes.ts';
import { formatRemaining, formatShortDate, PLANS } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';
import type { LiveClockData } from '../tv/useLiveClock.ts';
import { VideoPlayer } from './VideoPlayer.tsx';

const POSTER_NEWS = '/src/assets/images/tv_channel_news_1797964019524.jpg';
const POSTER_SPORTS = '/src/assets/images/tv_channel_sports_1797964019414.jpg';
const ACTIVATION_PHONE_DISPLAY = '07701056497';
const ACTIVATION_PHONE_INTL = '9647701056497';

interface TvViewerProps {
  deviceState: DeviceAuthState;
  clock: LiveClockData;
  t: TvTranslations;
  language: Language;
  onToggleLanguage: () => void;
  onOpenAdmin: () => void;
  onWatchingChange?: (channelName: string | null) => void;
  channelsSyncNotice?: { count: number; at: number } | null;
}

const CATEGORIES: Array<'all' | ChannelCategory> = ['all', 'kurdish', 'news', 'sports', 'movies', 'kids', 'general'];

function getFallbackPoster(ch: TvChannel): string | null {
  if (ch.category === 'sports') return POSTER_SPORTS;
  if (ch.category === 'news' || ch.category === 'kurdish') return POSTER_NEWS;
  return null;
}

export function TvViewer({
  deviceState,
  clock,
  t,
  language,
  onToggleLanguage,
  onOpenAdmin,
  onWatchingChange,
  channelsSyncNotice,
}: TvViewerProps) {
  const [category, setCategory] = useState<'all' | ChannelCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => deviceState.channels[0]?.id ?? null);
  const [showSyncToast, setShowSyncToast] = useState(false);

  const channels = deviceState.channels;

  useEffect(() => {
    if (!channelsSyncNotice) return;
    setShowSyncToast(true);
    const timer = window.setTimeout(() => setShowSyncToast(false), 4000);
    return () => window.clearTimeout(timer);
  }, [channelsSyncNotice]);

  useEffect(() => {
    if (selectedId && !channels.some((c) => c.id === selectedId)) {
      setSelectedId(channels[0]?.id ?? null);
    } else if (!selectedId && channels.length > 0) {
      setSelectedId(channels[0].id);
    }
  }, [channels, selectedId]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return channels.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (q && !c.name.toLowerCase().includes(q) && !String(c.number).includes(q)) return false;
      return true;
    });
  }, [channels, category, search]);

  const activeChannel = useMemo(() => {
    return channels.find((c) => c.id === selectedId) ?? filtered[0] ?? channels[0] ?? null;
  }, [channels, filtered, selectedId]);

  useEffect(() => {
    onWatchingChange?.(activeChannel?.name ?? null);
  }, [activeChannel?.name, onWatchingChange]);

  useEffect(() => {
    return () => {
      onWatchingChange?.(null);
    };
  }, [onWatchingChange]);

  const handleStepChannel = (delta: number) => {
    if (channels.length === 0) return;
    const idx = channels.findIndex((c) => c.id === activeChannel?.id);
    const nextIdx = idx === -1 ? 0 : (idx + delta + channels.length) % channels.length;
    setSelectedId(channels[nextIdx].id);
  };

  const sub = deviceState.subscription;

  return (
    <div
      dir={language === 'ckb' ? 'rtl' : 'ltr'}
      className="min-h-screen w-full bg-[#0B0F14] text-[#F1F5F9] flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 md:px-8 border-b border-white/10 bg-[#0B0F14]/92 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            {t.brand}
          </div>
          {sub && (
            <div className="hidden lg:flex items-center gap-2 text-xs text-[#94A3B8] border-s border-white/10 ps-4 truncate">
              <span className="text-[#34D399] font-semibold">{t.subscriptionActive}</span>
              <span aria-hidden="true">·</span>
              <span>{language === 'ckb' ? PLANS[sub.plan].shortCkb : PLANS[sub.plan].shortEn}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-[#CBD5E1]">
                {formatRemaining(sub.expiresAt, language, clock.nowMs)}
              </span>
            </div>
          )}
        </div>

        {/* Live Day, Date & Clock */}
        <div className="hidden md:flex items-center gap-2 text-sm text-[#E2E8F0] shrink-0">
          <Clock className="w-4 h-4 text-[#D99B26]" />
          <span className="font-medium">{clock.dayName}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular text-[#CBD5E1]">{clock.dateStr}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular font-bold text-white">{clock.timeStr}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="h-9 px-3 rounded-md border border-white/15 hover:border-white/30 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'ckb' ? 'EN' : 'کوردی'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="h-9 px-3 rounded-md bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4 text-[#D99B26]" />
            <span className="hidden sm:inline">{t.adminPortal}</span>
          </button>
        </div>
      </header>

      {/* Mobile Date & Subscription Strip */}
      <div className="md:hidden px-4 py-2 border-b border-white/8 bg-[#10161E] flex items-center justify-between gap-2 text-xs text-[#CBD5E1]">
        <span className="truncate">
          {clock.dayName} · <span className="font-mono-tabular">{clock.dateStr}</span>
        </span>
        <span className="font-mono-tabular font-bold text-white shrink-0">{clock.timeStr}</span>
      </div>

      {/* Live Channel Sync Toast */}
      {showSyncToast && channelsSyncNotice && (
        <div
          role="status"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#112419]/95 border border-[#22C55E]/50 text-[#86EFAC] text-xs font-semibold shadow-lg backdrop-blur-md whitespace-nowrap"
        >
          {t.channelsSyncedNotice} · {channelsSyncNotice.count} {t.channelsCountLabel}
        </div>
      )}

      {/* Main Content Split: Player + Channel Browser */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-5 md:py-6 flex flex-col gap-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Player Column */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            {activeChannel ? (
              <VideoPlayer
                channel={activeChannel}
                channels={channels}
                deviceCode={deviceState.deviceCode}
                clock={clock}
                t={t}
                language={language}
                onPrev={() => handleStepChannel(-1)}
                onNext={() => handleStepChannel(1)}
                onSelectChannel={(id) => setSelectedId(id)}
              />
            ) : (
              <div className="w-full aspect-video rounded-xl bg-[#131A22] border border-white/10 flex flex-col items-center justify-center gap-2 text-[#94A3B8]">
                <Tv className="w-10 h-10 text-[#64748B]" />
                <span className="text-sm">{t.noChannelsFound}</span>
              </div>
            )}

            {/* Active Subscription Metadata Row */}
            {sub && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-[#94A3B8]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#E2E8F0] font-semibold">{sub.customerName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-[#D99B26]">{deviceState.deviceCode}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {t.expiresLabel}: <span className="font-mono-tabular">{formatShortDate(sub.expiresAt)}</span>
                  </span>
                </div>
                <span className="hidden lg:inline text-[#64748B]">{t.tvRemoteHint}</span>
              </div>
            )}
          </div>

          {/* Live Channel Sidebar (Smart TV D-Pad & Touch Ready) */}
          <aside className="lg:col-span-4 bg-[#111720] border border-white/10 rounded-xl flex flex-col max-h-[640px] overflow-hidden">
            <div className="p-3.5 border-b border-white/10 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchChannels}
                  className="w-full h-10 ps-9 pe-3 rounded-lg bg-[#0B0F14] border border-white/12 focus:border-[#D99B26] focus:outline-none text-sm text-white placeholder-[#64748B]"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#D99B26] text-[#0B0F14]'
                          : 'bg-white/6 text-[#CBD5E1] hover:bg-white/12'
                      }`}
                    >
                      {cat === 'all' ? t.allCategories : t.categories[cat]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/6 p-1.5">
              {filtered.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#64748B]">{t.noChannelsFound}</div>
              ) : (
                filtered.map((ch) => {
                  const isSelected = activeChannel?.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedId(ch.id)}
                      className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-start transition-colors min-h-[56px] ${
                        isSelected
                          ? 'bg-[#D99B26]/16 text-white'
                          : 'hover:bg-white/6 text-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono-tabular text-xs font-bold w-7 h-7 rounded flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-[#D99B26] text-[#0B0F14]' : 'bg-white/8 text-[#94A3B8]'
                          }`}
                        >
                          {String(ch.number).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{ch.name}</div>
                          <div className="text-xs text-[#94A3B8] truncate">
                            {t.categories[ch.category]} · <span className="font-mono-tabular">{ch.quality}</span>
                          </div>
                        </div>
                      </div>
                      {isSelected && (
                        <span className="text-xs font-semibold text-[#F5C55C] shrink-0">
                          {t.liveBadge}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </div>

        {/* Full Smart-TV Poster Grid below for easy sofa browsing */}
        {filtered.length > 0 && (
          <section className="space-y-3 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3.5">
              {filtered.map((ch) => {
                const isSelected = activeChannel?.id === ch.id;
                const poster = ch.logoUrl || getFallbackPoster(ch);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(ch.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`rounded-xl overflow-hidden border text-start transition-colors bg-[#131A22] ${
                      isSelected
                        ? 'border-[#D99B26] ring-1 ring-[#D99B26]/50'
                        : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-[16/9] bg-[#0E141B] overflow-hidden flex items-center justify-center">
                      {poster ? (
                        <img
                          src={poster}
                          alt={ch.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-80"
                        />
                      ) : (
                        <Tv className="w-8 h-8 text-[#475569]" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
                      <span className="absolute top-2 start-2 font-mono-tabular text-[11px] font-bold bg-black/65 text-[#F5C55C] px-1.5 py-0.5 rounded">
                        {String(ch.number).padStart(2, '0')}
                      </span>
                      <span className="absolute bottom-2 end-2 font-mono-tabular text-[10px] font-semibold bg-black/65 text-white px-1.5 py-0.5 rounded">
                        {ch.quality}
                      </span>
                    </div>
                    <div className="p-2.5">
                      <div className="text-sm font-semibold text-white truncate">{ch.name}</div>
                      <div className="text-xs text-[#94A3B8] truncate">{t.categories[ch.category]}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Subscription & Support Contact Footer */}
      <footer className="mt-auto border-t border-white/10 bg-[#0E131A] px-4 md:px-8 py-4">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[#CBD5E1]">
            <span className="font-display font-extrabold text-sm text-white">{t.brand}</span>
            <span className="text-white/25">·</span>
            <span>{t.supportFooterLabel}</span>
            <span dir="ltr" className="font-mono-tabular font-bold text-[#4ADE80] text-sm select-all">
              {ACTIVATION_PHONE_DISPLAY}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`https://wa.me/${ACTIVATION_PHONE_INTL}?text=${encodeURIComponent(
                language === 'ckb'
                  ? `سڵاو، بۆ ئیشتراک/نوێکردنەوەی ${t.brand}\nکۆد: ${deviceState.deviceCode}`
                  : `Hello, for ${t.brand} subscription/renewal\nCode: ${deviceState.deviceCode}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-md bg-[#22C55E] hover:bg-[#16A34A] text-[#06210F] font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{t.sendWhatsappBtn}</span>
            </a>
            <a
              href={`sms:${ACTIVATION_PHONE_DISPLAY}?body=${encodeURIComponent(
                language === 'ckb'
                  ? `سڵاو، بۆ ئیشتراک/نوێکردنەوەی ${t.brand} - کۆد: ${deviceState.deviceCode}`
                  : `Hello, for ${t.brand} subscription/renewal - Code: ${deviceState.deviceCode}`
              )}`}
              className="h-8 px-3 rounded-md bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{t.sendSmsBtn}</span>
            </a>
            <a
              href={`tel:${ACTIVATION_PHONE_DISPLAY}`}
              className="h-8 px-3 rounded-md border border-white/15 hover:border-white/30 text-white font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{t.callNowBtn}</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
