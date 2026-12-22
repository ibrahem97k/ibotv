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
} from 'lucide-react';
import type { Language, TvChannel } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';
import type { LiveClockData } from '../tv/useLiveClock.ts';

interface VideoPlayerProps {
  channel: TvChannel;
  clock: LiveClockData;
  t: TvTranslations;
  language: Language;
  onPrev: () => void;
  onNext: () => void;
  onBack?: () => void;
}

export function VideoPlayer({ channel, clock, t, language, onPrev, onNext }: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showOsd, setShowOsd] = useState(true);
  const [retryTick, setRetryTick] = useState(0);

  const revealOsd = () => {
    setShowOsd(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setShowOsd(false), 3800);
  };

  useEffect(() => {
    revealOsd();
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [channel.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setLoading(true);
    setError(null);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const url = channel.streamUrl.trim();
    const isHls = url.toLowerCase().includes('.m3u8');

    const handleCanPlay = () => {
      setLoading(false);
      setError(null);
      video.play().catch(() => {
        // Fallback: retry muted if browser autoplay blocks unmuted playback
        video.muted = true;
        setMuted(true);
        video.play().catch(() => {});
      });
    };

    const handleError = () => {
      setLoading(false);
      setError(t.channelError);
    };

    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleError);

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
      });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        handleCanPlay();
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setError(t.channelError);
            setLoading(false);
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            hls.destroy();
            setError(t.channelError);
            setLoading(false);
          }
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl') || !isHls) {
      video.src = url;
      video.load();
    } else {
      setLoading(false);
      setError(t.channelError);
    }

    return () => {
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleError);
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [channel.streamUrl, channel.id, retryTick, t.channelError]);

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

  // Keyboard shortcuts for Smart TV remote inside player
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key === 'ChannelUp') {
        onNext();
      } else if (e.key === 'ChannelDown') {
        onPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div
      ref={containerRef}
      dir={language === 'ckb' ? 'rtl' : 'ltr'}
      onMouseMove={revealOsd}
      onTouchStart={revealOsd}
      onClick={revealOsd}
      className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-white/10 select-none group"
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

      {/* Error state with Retry */}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0F14]/90 p-6 text-center gap-4">
          <AlertCircle className="w-10 h-10 text-[#F59E0B]" />
          <div className="space-y-1 max-w-sm">
            <div className="text-base font-bold text-white">{channel.name}</div>
            <p className="text-sm text-[#94A3B8]">{error}</p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setRetryTick((n) => n + 1);
            }}
            className="h-10 px-5 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] font-bold text-sm inline-flex items-center gap-2 transition-colors"
          >
            <RotateCw className="w-4 h-4" />
            <span>{t.retry}</span>
          </button>
        </div>
      )}

      {/* Top OSD Bar: Channel info + Live Day/Date/Time */}
      <div
        className={`absolute inset-x-0 top-0 p-4 bg-gradient-to-b from-black/85 via-black/40 to-transparent flex items-start justify-between gap-4 transition-opacity duration-200 ${
          showOsd || error ? 'opacity-100' : 'opacity-0 pointer-events-none'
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
        className={`absolute inset-x-0 bottom-0 p-3 md:p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 ${
          showOsd ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label={t.prevChannel}
            className="h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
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
            className="h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span className="hidden sm:inline">{t.nextChannel}</span>
            {language === 'ckb' ? <SkipBack className="w-4 h-4" /> : <SkipForward className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleMute();
            }}
            aria-label="Toggle mute"
            className="h-10 w-10 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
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
            className="h-10 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{t.fullscreen}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
