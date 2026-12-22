import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Language } from './shared/tvTypes.ts';
import { TV_TRANSLATIONS } from './tv/i18n.ts';
import { useLiveClock } from './tv/useLiveClock.ts';
import { useTvClient } from './tv/useTvClient.ts';
import { ActivationGate } from './components/ActivationGate.tsx';
import { TvViewer } from './components/TvViewer.tsx';
import { AdminAuthModal } from './components/AdminAuthModal.tsx';
import { AdminPanel } from './components/AdminPanel.tsx';

const LANG_KEY = 'ib_tv_lang';

export default function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'en' ? 'en' : 'ckb';
  });
  const [view, setView] = useState<'tv' | 'admin'>('tv');
  const [showAuthModal, setShowAuthModal] = useState(false);

  const client = useTvClient();
  const clock = useLiveClock(language);
  const t = TV_TRANSLATIONS[language];

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ckb' ? 'rtl' : 'ltr';
    localStorage.setItem(LANG_KEY, language);
  }, [language]);

  const toggleLanguage = () => setLanguage((l) => (l === 'ckb' ? 'en' : 'ckb'));

  const handleOpenAdmin = () => {
    client.refreshAdminStatus();
    if (client.adminAuthenticated) {
      setView('admin');
      client.refreshAdminOverview();
    } else {
      setShowAuthModal(true);
    }
  };

  if (view === 'admin' && client.adminAuthenticated) {
    return (
      <AdminPanel
        t={t}
        language={language}
        clock={clock}
        devices={client.adminDevices}
        subscriptions={client.adminSubscriptions}
        channels={client.adminChannels}
        sources={client.adminSources}
        stats={client.adminStats}
        onToggleLanguage={toggleLanguage}
        onBackToTv={() => setView('tv')}
        onLogout={async () => {
          await client.adminLogout();
          setView('tv');
        }}
        onRequest={client.adminRequest}
      />
    );
  }

  if (client.loadingDevice && !client.deviceState) {
    return (
      <div className="min-h-screen w-full bg-[#0B0F14] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#D99B26] animate-spin" />
      </div>
    );
  }

  const authorized = Boolean(client.deviceState?.authorized);

  return (
    <>
      {authorized && client.deviceState ? (
        <TvViewer
          deviceState={client.deviceState}
          clock={clock}
          t={t}
          language={language}
          onToggleLanguage={toggleLanguage}
          onOpenAdmin={handleOpenAdmin}
          onWatchingChange={client.reportWatchingChannel}
          channelsSyncNotice={client.channelsSyncNotice}
        />
      ) : (
        <ActivationGate
          t={t}
          language={language}
          clock={clock}
          deviceCode={client.deviceCode}
          deviceType={client.deviceType}
          status={client.deviceState?.status ?? 'none'}
          initialName={client.requestedName}
          wsConnected={client.wsConnected}
          onToggleLanguage={toggleLanguage}
          onOpenAdmin={handleOpenAdmin}
          onSubmitRequest={client.submitDeviceRequest}
        />
      )}

      {showAuthModal && (
        <AdminAuthModal
          t={t}
          language={language}
          status={client.adminStatus}
          onClose={() => setShowAuthModal(false)}
          onLogin={async (u, p) => {
            const res = await client.adminLogin(u, p);
            if (res.ok) {
              setShowAuthModal(false);
              setView('admin');
            }
            return res;
          }}
          onSetup={async (u, p) => {
            const res = await client.adminSetup(u, p);
            if (res.ok) {
              setShowAuthModal(false);
              setView('admin');
            }
            return res;
          }}
        />
      )}
    </>
  );
}
