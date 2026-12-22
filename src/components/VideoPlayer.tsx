import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward,
  RotateCw,
  Loader2,
  AlertCircle,
  List,
  X,
} from 'lucide-react';
import type { Language, TvChannel } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';
import type { LiveClockData } from '../tv/useLiveClock.ts';

interface VideoPlayerProps {
  channel: TvChannel;
  channels: TvChannel[];
  deviceCode: string;
  clock: LiveClockData;
  t: TvTranslations;
  language: Language;
  onPrev: () => void;
  onNext: () => void;
  onSelectChannel: (channelId: string) => void;
  onBack?: () => void;
}

export function VideoPlayer({
  channel,
  channels,
  deviceCode,
  clock,
  t,
  language,
  onPrev,
  onNext,
  onSelectChannel,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showOsd, setShowOsd] = useState(true);
  const [showChannelList, setShowChannelList] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [retryTick, setRetryTick] = useState(0);
  const [proxyFallbackId, setProxyFallbackId] = useState<string | null>(null);

  const revealOsd = () => {
    setShowOsd(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setShowOsd(false), 3800);
  };

  const openChannelList = () => {
    const idx = Math.max(0, channels.findIndex((c) => c.id === channel.id));
    setFocusedIndex(idx);
    setShowChannelList(true);
    setShowOsd(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
  };

  const closeChannelList = () => {
    setShowChannelList(false);
    revealOsd();
  };

  // Scroll the focused item into view whenever the Smart TV channel overlay opens or moves
  useEffect(() => {
    if (!showChannelList) return;
    const el = itemRefs.current[focusedIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [showChannelList, focusedIndex]);

  useEffect(() => {
    if (!showChannelList) {
      revealOsd();
    }
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [channel.id, showChannelList]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setError(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const rawUrl = channel.streamUrl.trim();
    const needsMixedContentProxy =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      rawUrl.toLowerCase().startsWith('http://');
    const useProxy = needsMixedContentProxy || proxyFallbackId === channel.id;
    const playUrl = useProxy
      ? `/api/stream/proxy?code=${encodeURIComponent(deviceCode)}&url=${encodeURIComponent(rawUrl)}`
      : rawUrl;
    const isHls =
      rawUrl.toLowerCase().includes('.m3u8') ||
      rawUrl.toLowerCase().includes('type=m3u') ||
      useProxy;

    const triggerProxyOrError = () => {
      if (!useProxy) {
        // Retry once transparently via our server proxy to bypass CORS/headers
        setProxyFallbackId(channel.id);
        return;
      }
      setLoading(false);
      setError(t.channelError);
    };

    const handleCanPlay = () => {
      setLoading(false);
      setError(null);
      video.play().catch(() => {
        video.muted = true;
        setMuted(true);
        video.play().catch(() => {});
      });
    };

    const handleError = () => {
      triggerProxyOrError();
    };

    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleError);

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        manifestLoadingTimeOut: 15000,
        fragLoadingTimeOut: 15000,
      });
      hlsRef.current = hls;
      hls.loadSource(playUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        handleCanPlay();
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.destroy();
            hlsRef.current = null;
            triggerProxyOrError();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            hls.destroy();
            hlsRef.current = null;
            triggerProxyOrError();
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || !isHls) {
      video.src = playUrl;
      video.load();
    } else {
      triggerProxyOrError();
    }

    return () => {
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleError);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [channel.streamUrl, channel.id, deviceCode, proxyFallbackId, retryTick, t.channelError]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !muted;
    setMuted(!muted);
    revealOsd();
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
    revealOsd();
  };

  // Smart TV remote keyboard shortcuts: OK/Enter opens sequential channel list; ↑↓ / CH± zap sequentially
  useEffect(() => {
    const isOkKey = (e: KeyboardEvent) =>
      e.key === 'Enter' ||
      e.key === 'Select' ||
      e.key === ' ' ||
      e.keyCode === 13 ||
      e.keyCode === 23; // Android TV DPAD_CENTER

    const isBackKey = (e: KeyboardEvent) =>
      e.key === 'Escape' ||
      e.key === 'Backspace' ||
      e.key === 'BrowserBack' ||
      e.key === 'GoBack' ||
      e.keyCode === 4 || // Android TV Back
      e.keyCode === 10009 || // Samsung Tizen Back
      e.keyCode === 461; // LG webOS Back

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (showChannelList) {
        if (e.key === 'ArrowDown' || e.key === 'ChannelDown') {
          e.preventDefault();
          setFocusedIndex((i) => (channels.length ? (i + 1) % channels.length : 0));
        } else if (e.key === 'ArrowUp' || e.key === 'ChannelUp') {
          e.preventDefault();
          setFocusedIndex((i) => (channels.length ? (i - 1 + channels.length) % channels.length : 0));
        } else if (isOkKey(e)) {
          e.preventDefault();
          const chosen = channels[focusedIndex];
          if (chosen) {
            onSelectChannel(chosen.id);
          }
          closeChannelList();
        } else if (isBackKey(e)) {
          e.preventDefault();
          closeChannelList();
        }
        return;
      }

      // When overlay is closed
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
        return;
      }
      if (e.key === 'ChannelUp') {
        e.preventDefault();
        onNext();
        return;
      }
      if (e.key === 'ChannelDown') {
        e.preventDefault();
        onPrev();
        return;
      }

      // Only intercept OK / Up / Down when not actively pressing another sidebar button
      const insidePlayer = target === containerRef.current || target === document.body || target === document.documentElement || (target && containerRef.current?.contains(target) && tag !== 'BUTTON');
      if (!insidePlayer && !isFullscreen) return;

      if (isOkKey(e)) {
        e.preventDefault();
        openChannelList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onNext();
        revealOsd();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        onPrev();
        revealOsd();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      dir={language === 'ckb' ? 'rtl' : 'ltr'}
      onMouseMove={() => !showChannelList && revealOsd()}
      onTouchStart={() => !showChannelList && revealOsd()}
      onClick={() => {
        if (!showChannelList) {
          revealOsd();
        }
      }}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10 focus:border-[#D99B26]/70 focus:outline-none select-none group"
    >
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted={muted}
        className="w-full h-full object-contain bg-black"
      />

      {/* Buffering overlay */}
      {loading && !error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 pointer-events-none gap-2">
          <Loader2 className="w-9 h-9 text-[#D99B26] animate-spin" />
          <span className="text-sm text-[#E2E8F0]">{channel.name}</span>
        </div>
      )}

      {/* Error state with Retry & Channel List — clean z-20 card with zero overlap */}
      {error && !showChannelList && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0F14]/94 px-5 py-4 text-center gap-3">
          <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-white max-w-full">
            <AlertCircle className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <span className="font-mono-tabular text-xs bg-[#D99B26] text-[#0B0F14] px-1.5 py-0.5 rounded shrink-0">
              {String(channel.number).padStart(2, '0')}
            </span>
            <span className="truncate">{channel.name}</span>
          </div>
          <p className="text-xs sm:text-sm text-[#94A3B8] max-w-xs leading-relaxed">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRetryTick((n) => n + 1);
              }}
              className="h-9 px-4 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{t.retry}</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openChannelList();
              }}
              className="h-9 px-4 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <List className="w-3.5 h-3.5" />
              <span>{t.okListBtn}</span>
            </button>
          </div>
        </div>
      )}

      {/* Smart TV OK Button Sequential Channel List Overlay */}
      {showChannelList && (
        <div
          className="absolute inset-0 z-20 flex bg-black/45"
          onClick={(e) => {
            e.stopPropagation();
            closeChannelList();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full w-[78%] max-w-[340px] bg-[#0B0F14]/94 backdrop-blur-md border-e border-white/15 flex flex-col shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <List className="w-4 h-4 text-[#D99B26] shrink-0" />
                  <span className="truncate">{t.channelListOverlayTitle}</span>
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate">{t.closeOverlayHint}</div>
              </div>
              <button
                type="button"
                onClick={closeChannelList}
                aria-label="Close"
                className="w-8 h-8 rounded-md bg-white/8 hover:bg-white/15 text-[#CBD5E1] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {channels.map((ch, idx) => {
                const isFocused = idx === focusedIndex;
                const isPlaying = ch.id === channel.id;
                return (
                  <button
                    key={ch.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setFocusedIndex(idx)}
                    onClick={() => {
                      onSelectChannel(ch.id);
                      closeChannelList();
                    }}
                    className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-start transition-all min-h-[48px] ${
                      isFocused
                        ? 'bg-[#D99B26] text-[#0B0F14] font-bold ring-2 ring-[#F5C55C]'
                        : isPlaying
                        ? 'bg-white/12 text-white font-semibold'
                        : 'text-[#E2E8F0] hover:bg-white/8'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`font-mono-tabular text-xs font-bold w-7 h-7 rounded flex items-center justify-center shrink-0 ${
                          isFocused
                            ? 'bg-[#0B0F14] text-[#F5C55C]'
                            : 'bg-white/10 text-[#CBD5E1]'
                        }`}
                      >
                        {String(ch.number).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm truncate">{ch.name}</div>
                        <div
                          className={`text-[11px] truncate ${
                            isFocused ? 'text-[#0B0F14]/75' : 'text-[#94A3B8]'
                          }`}
                        >
                          {t.categories[ch.category]} · {ch.quality}
                        </div>
                      </div>
                    </div>
                    {isPlaying && (
                      <span
                        className={`text-[10px] font-bold uppercase shrink-0 ${
                          isFocused ? 'text-[#0B0F14]' : 'text-[#F5C55C]'
                        }`}
                      >
                        {t.liveBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Top OSD Bar: Channel info + Live Day/Date/Time */}
      <div
        className={`absolute inset-x-0 top-0 p-3 sm:p-4 bg-gradient-to-b from-black/85 via-black/40 to-transparent flex items-start justify-between gap-4 transition-opacity duration-200 ${
          !showChannelList && !error && showOsd ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono-tabular text-sm font-bold text-[#0B0F14] bg-[#D99B26] px-2 py-0.5 rounded shrink-0">
            {String(channel.number).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <div className="font-display text-lg md:text-xl font-bold text-white truncate">
              {channel.name}
            </div>
            <div className="flex items-center gap-2 text-xs text-[#CBD5E1]">
              <span className="inline-flex items-center gap-1 text-[#F87171] font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                {t.liveBadge}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t.categories[channel.category]}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{channel.quality}</span>
            </div>
          </div>
        </div>

        <div className="text-end shrink-0 hidden sm:block">
          <div className="font-mono-tabular text-base font-bold text-white">{clock.timeStr}</div>
          <div className="text-xs text-[#CBD5E1]">
            {clock.dayName} · <span className="font-mono-tabular">{clock.dateStr}</span>
          </div>
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 p-2.5 sm:p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-center justify-between gap-2 transition-opacity duration-200 ${
          !showChannelList && !error && showOsd ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openChannelList();
            }}
            aria-label={t.okListBtn}
            className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <List className="w-4 h-4 shrink-0" />
            <span>{t.okListBtn}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label={t.prevChannel}
            className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {language === 'ckb' ? <SkipForward className="w-4 h-4" /> : <SkipBack className="w-4 h-4" />}
            <span className="hidden sm:inline">{t.prevChannel}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            aria-label={t.nextChannel}
            className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span className="hidden sm:inline">{t.nextChannel}</span>
            {language === 'ckb' ? <SkipBack className="w-4 h-4" /> : <SkipForward className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleMute();
            }}
            aria-label="Toggle mute"
            className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
            aria-label={t.fullscreen}
            className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{t.fullscreen}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
