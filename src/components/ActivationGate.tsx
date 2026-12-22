import { useState } from 'react';
import { Copy, Check, Globe, ShieldCheck, Smartphone, Tv, Monitor, Clock, MessageCircle, MessageSquare, Phone } from 'lucide-react';
import type { Language, SubscriptionStatus } from '../shared/tvTypes.ts';
import type { TvTranslations } from '../tv/i18n.ts';
import type { LiveClockData } from '../tv/useLiveClock.ts';

const CINEMA_HERO = '/src/assets/images/tv_hero_cinema_1797964018503.jpg';
const ACTIVATION_PHONE_DISPLAY = '07701056497';
const ACTIVATION_PHONE_INTL = '9647701056497';

interface ActivationGateProps {
  t: TvTranslations;
  language: Language;
  clock: LiveClockData;
  deviceCode: string;
  deviceType: 'mobile' | 'tv' | 'desktop';
  status: 'none' | SubscriptionStatus;
  initialName: string;
  wsConnected: boolean;
  onToggleLanguage: () => void;
  onOpenAdmin: () => void;
  onSubmitRequest: (name: string, kind: 'mobile' | 'tv' | 'desktop') => void;
}

export function ActivationGate({
  t,
  language,
  clock,
  deviceCode,
  deviceType,
  status,
  initialName,
  wsConnected,
  onToggleLanguage,
  onOpenAdmin,
  onSubmitRequest,
}: ActivationGateProps) {
  const [name, setName] = useState(initialName);
  const [selectedType, setSelectedType] = useState<'mobile' | 'tv' | 'desktop'>(deviceType);
  const [copied, setCopied] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);
  const [sent, setSent] = useState(Boolean(initialName));

  const deviceTypeLabelText =
    selectedType === 'tv' ? t.deviceTv : selectedType === 'desktop' ? t.deviceDesktop : t.deviceMobile;
  const activationMessage =
    language === 'ckb'
      ? [
          `سڵاو، تکایە ئەم ئامێرەم بۆ چالاک بکە لە ${t.brand}:`,
          `کۆد: ${deviceCode}`,
          name.trim() ? `ناو: ${name.trim()}` : null,
          `ئامێر: ${deviceTypeLabelText}`,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `Hello, please activate my device on ${t.brand}:`,
          `Code: ${deviceCode}`,
          name.trim() ? `Name: ${name.trim()}` : null,
          `Device: ${deviceTypeLabelText}`,
        ]
          .filter(Boolean)
          .join('\n');
  const encodedMsg = encodeURIComponent(activationMessage);
  const whatsappUrl = `https://wa.me/${ACTIVATION_PHONE_INTL}?text=${encodedMsg}`;
  const smsUrl = `sms:${ACTIVATION_PHONE_DISPLAY}?body=${encodedMsg}`;
  const telUrl = `tel:${ACTIVATION_PHONE_DISPLAY}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(deviceCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyPhone = () => {
    navigator.clipboard?.writeText(ACTIVATION_PHONE_DISPLAY).catch(() => {});
    setPhoneCopied(true);
    window.setTimeout(() => setPhoneCopied(false), 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSubmitRequest(name.trim(), selectedType);
    setSent(true);
  };

  const heading =
    status === 'expired'
      ? t.expiredTitle
      : status === 'suspended'
      ? t.suspendedTitle
      : t.waitingActivationTitle;

  const desc =
    status === 'expired'
      ? t.expiredDesc
      : status === 'suspended'
      ? t.suspendedDesc
      : t.waitingActivationDesc;

  return (
    <div
      dir={language === 'ckb' ? 'rtl' : 'ltr'}
      className="relative min-h-screen w-full overflow-x-hidden bg-[#0B0F14] text-[#F1F5F9] flex flex-col"
    >
      {/* Full-bleed architectural Smart TV cinema background */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={CINEMA_HERO}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(11,15,20,0.92) 0%, rgba(11,15,20,0.82) 55%, rgba(11,15,20,0.72) 100%)',
          }}
        />
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-10 h-16 px-5 md:px-10 border-b border-white/10 bg-[#0B0F14]/65 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
          {t.brand}
        </div>

        {/* Live Day, Date & Clock */}
        <div className="hidden sm:flex items-center gap-2.5 text-sm text-[#E2E8F0]">
          <Clock className="w-4 h-4 text-[#D99B26]" />
          <span className="font-medium">{clock.dayName}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular text-[#CBD5E1]">{clock.dateStr}</span>
          <span className="text-white/25">·</span>
          <span className="font-mono-tabular font-bold text-white">{clock.timeStr}</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="h-9 px-3 rounded-md border border-white/15 hover:border-white/30 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'ckb' ? 'EN' : 'کوردی'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="h-9 px-4 rounded-md bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-[#D99B26]" />
            <span>{t.adminPortal}</span>
          </button>
        </div>
      </header>

      {/* Mobile Clock Bar */}
      <div className="relative z-10 sm:hidden flex items-center justify-center gap-2 py-2.5 text-xs text-[#E2E8F0] border-b border-white/8 bg-[#0B0F14]/55">
        <span>{clock.dayName}</span>
        <span className="text-white/25">·</span>
        <span className="font-mono-tabular">{clock.dateStr}</span>
        <span className="text-white/25">·</span>
        <span className="font-mono-tabular font-bold text-white">{clock.timeStr}</span>
      </div>

      {/* Main Activation Center */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-5 md:p-10">
        <div className="w-full max-w-xl bg-[#111720]/90 backdrop-blur-md border border-white/12 rounded-2xl p-6 md:p-9 space-y-7 animate-fade-in-up">
          <div className="space-y-2 text-center">
            <h1 className="font-display text-2xl md:text-3xl font-extrabold text-white text-balance">
              {heading}
            </h1>
            <p className="text-sm md:text-base text-[#94A3B8] leading-relaxed max-w-md mx-auto">
              {desc}
            </p>
          </div>

          {!wsConnected && (
            <div className="text-center text-xs text-[#F59E0B]">{t.connectionLost}</div>
          )}

          {/* Giant Smart-TV Readable Device Code */}
          <div className="bg-[#0B0F14]/85 border border-white/10 rounded-xl p-5 flex flex-col items-center gap-3">
            <span className="text-xs font-medium text-[#94A3B8]">{t.deviceCodeLabel}</span>
            <div className="font-mono-tabular text-4xl md:text-5xl font-bold tracking-[0.14em] text-[#F5C55C] select-all">
              {deviceCode}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="h-9 px-4 rounded-lg border border-white/15 hover:border-[#D99B26]/60 text-xs font-semibold text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t.copied : t.copyCode}</span>
            </button>
          </div>

          {/* Direct Activation Contact Box */}
          <div className="bg-[#0E1713]/85 border border-[#22C55E]/30 rounded-xl p-4 sm:p-5 space-y-3.5 text-center">
            <div className="space-y-1">
              <div className="text-xs sm:text-sm font-semibold text-[#E2E8F0]">
                {t.contactActivateTitle}
              </div>
              <div
                dir="ltr"
                className="font-mono-tabular text-2xl sm:text-3xl font-extrabold tracking-wider text-[#4ADE80] select-all"
              >
                {ACTIVATION_PHONE_DISPLAY}
              </div>
              <div className="text-[11px] sm:text-xs text-[#94A3B8]">
                {t.contactActivateDesc}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-3 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#06210F] font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>{t.sendWhatsappBtn}</span>
              </a>
              <a
                href={smsUrl}
                className="h-10 px-3 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] text-[#0B0F14] font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>{t.sendSmsBtn}</span>
              </a>
              <a
                href={telUrl}
                className="h-10 px-3 rounded-lg border border-white/15 hover:border-white/30 bg-white/6 text-white font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>{t.callNowBtn}</span>
              </a>
              <button
                type="button"
                onClick={handleCopyPhone}
                className="h-10 px-3 rounded-lg border border-white/15 hover:border-[#4ADE80]/50 bg-white/6 text-[#E2E8F0] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                {phoneCopied ? (
                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{phoneCopied ? t.phoneCopied : t.copyPhoneBtn}</span>
              </button>
            </div>
          </div>

          {/* Customer Name & Device Type Request Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="req-name" className="block text-xs font-medium text-[#CBD5E1]">
                {t.requestNameLabel}
              </label>
              <input
                id="req-name"
                type="text"
                maxLength={50}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSent(false);
                }}
                placeholder={t.requestNamePlaceholder}
                className="w-full h-11 px-4 rounded-lg bg-[#0B0F14]/85 border border-white/14 focus:border-[#D99B26] focus:outline-none text-sm text-white placeholder-[#64748B]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#CBD5E1]">{t.deviceTypeLabel}</div>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'mobile', label: t.deviceMobile, Icon: Smartphone },
                  { id: 'tv', label: t.deviceTv, Icon: Tv },
                  { id: 'desktop', label: t.deviceDesktop, Icon: Monitor },
                ] as const).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedType(id)}
                    className={`h-11 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                      selectedType === id
                        ? 'border-[#D99B26] bg-[#D99B26]/16 text-[#FDE68A]'
                        : 'border-white/10 bg-[#0B0F14]/60 text-[#94A3B8] hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={!name.trim()}
              className="w-full h-12 rounded-lg bg-[#D99B26] hover:bg-[#E5AA36] disabled:opacity-45 text-[#0B0F14] font-bold text-sm transition-colors"
            >
              {t.sendRequest}
            </button>

            {sent && (
              <div className="text-center text-xs text-[#34D399] font-medium">
                {t.requestSent}
              </div>
            )}
          </form>

          <div className="text-center text-xs text-[#64748B] border-t border-white/8 pt-4">
            {t.instantReadyNote}
          </div>
        </div>
      </main>
    </div>
  );
}
