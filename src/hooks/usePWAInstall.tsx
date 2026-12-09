import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(navigator.userAgent));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalledSafe);
    };

    function handleAppInstalledSafe() {
      handleInstalled();
    }
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
      setIsInstalled(true);
    }
    return outcome;
  };

  return {
    canPrompt: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS: isIOS && !isInstalled,
    install,
  };
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canPrompt, isIOS, isInstalled, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) return null;

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canPrompt) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        className={`${
          compact ? 'w-full h-10 px-3 justify-center' : 'h-10 px-3'
        } rounded-lg bg-gradient-to-r from-cyan-500/18 via-indigo-500/18 to-fuchsia-500/18 hover:from-cyan-500/28 hover:to-fuchsia-500/28 border border-cyan-400/35 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0`}
        title="Install MARISEL-X ULTRA App Edition"
      >
        <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
        <span className={compact ? 'inline' : 'hidden lg:inline'}>
          {canPrompt ? 'Install App' : 'Get App'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="max-w-lg w-full bg-[#0B1120] border border-indigo-400/30 rounded-2xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl border border-indigo-400/35 bg-[#070B14] flex items-center justify-center shrink-0">
                  <MariselLogo className="w-9 h-9" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold spectrum-text">
                    MARISEL-X ULTRA · App Edition
                  </h3>
                  <p className="text-xs text-slate-400">
                    Install as a standalone mobile or desktop app with offline shell & home shortcuts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close app install guide"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {appUrl && (
              <div className="p-3 rounded-xl bg-[#070B14] border border-white/[0.08] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-mono uppercase text-slate-400">Direct App URL</p>
                  <p className="text-xs font-mono text-cyan-300 truncate">{appUrl}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="h-8 px-3 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-xs font-medium text-indigo-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className={`p-3.5 rounded-xl bg-[#070B14] border ${isIOS ? 'border-cyan-400/40' : 'border-white/[0.08]'} space-y-1.5`}>
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{isIOS ? 'iPhone & iPad (Safari)' : 'Android & iOS Mobile'}</span>
                </p>
                {isIOS ? (
                  <p className="text-slate-400 leading-relaxed">
                    Tap <Share className="w-3.5 h-3.5 inline text-sky-400 mx-0.5" /> <strong>Share</strong> in Safari, then choose <strong>Add to Home Screen</strong>.
                  </p>
                ) : (
                  <p className="text-slate-400 leading-relaxed">
                    Open in Chrome/Edge (outside preview frame) and tap <strong>Menu → Install App / Add to Home Screen</strong>.
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#070B14] border border-white/[0.08] space-y-1.5">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Laptop className="w-3.5 h-3.5 text-violet-400" />
                  <span>Windows / macOS Desktop</span>
                </p>
                <p className="text-slate-400 leading-relaxed">
                  Click the <strong>Install</strong> icon in your Chrome or Edge address bar to launch in a dedicated app window.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-slate-400">
              <span className="flex items-center gap-1.5 text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Includes Shortcuts: Chats · AI Studio · Music · Pairing
              </span>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-3 py-1.5 rounded-lg bg-[#121A2F] hover:bg-[#1B2645] text-slate-200 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode active — cached app shell, dev utilities, and local views remain available.</span>
    </div>
  );
}

export function MariselLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" fill="none" className={className} aria-label="MARISEL-X ULTRA Logo">
      <defs>
        <linearGradient id="mxUiGrad" x1="16" y1="16" x2="112" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="45%" stopColor="#8B5CF6" />
          <stop offset="78%" stopColor="#EC4899" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="mxUiBg" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0C1328" />
          <stop offset="100%" stopColor="#050814" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="url(#mxUiBg)" />
      <rect x="6" y="6" width="116" height="116" rx="24" stroke="url(#mxUiGrad)" strokeOpacity="0.65" strokeWidth="4" />
      <path d="M26 94V34L64 68L102 34V94" stroke="url(#mxUiGrad)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M48 76L80 100M80 76L48 100" stroke="#38BDF8" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

export type AppLang = 'en' | 'fr' | 'es';

export const TRANSLATIONS: Record<
  AppLang,
  {
    slogan: string;
    overview: string;
    whatsappWeb: string;
    appforgeCloud: string;
    communityAcademy: string;
    businessGamesApi: string;
    ultraHub: string;
    toolsStudio: string;
    aiSandbox: string;
    scheduler: string;
    integrations: string;
    pairing: string;
    musicStudio: string;
    movieStudio: string;
    vault: string;
    commands: string;
    aiEngine: string;
    aiCopilot: string;
    broadcastLogs: string;
    settings: string;
    adminPanel: string;
    lockConsole: string;
    search: string;
  }
> = {
  en: {
    slogan: 'One Platform. Every Technology. Infinite Possibilities.',
    overview: 'Dashboard & Overview',
    whatsappWeb: 'WhatsApp Web',
    appforgeCloud: 'AppForge & Cloud',
    communityAcademy: 'Community, Academy & Market',
    businessGamesApi: 'Business, GameZone & APIs',
    ultraHub: 'Ultra Hub & CyberLab',
    toolsStudio: 'Power Tools Suite',
    aiSandbox: 'Marisel AI Studio',
    scheduler: 'Task Scheduler',
    integrations: 'Webhooks & Integrations',
    pairing: 'Bot Studio & Pairing',
    musicStudio: 'Web Music Studio',
    movieStudio: 'Movie & Series Studio',
    vault: 'View-Once Vault',
    commands: 'Commands',
    aiEngine: 'AI Engine Config',
    aiCopilot: 'AI Dev Copilot',
    broadcastLogs: 'Broadcast & Logs',
    settings: 'Marisel ID & Settings',
    adminPanel: 'Admin Panel',
    lockConsole: 'Sign Out',
    search: 'Search',
  },
  fr: {
    slogan: 'Une Plateforme. Toute Technologie. Possibilités Infinies.',
    overview: 'Tableau de Bord',
    whatsappWeb: 'WhatsApp Web',
    appforgeCloud: 'AppForge & Cloud',
    communityAcademy: 'Communauté, Académie & Marché',
    businessGamesApi: 'Business, Jeux & APIs',
    ultraHub: 'Ultra Hub & CyberLab',
    toolsStudio: 'Suite Outils Dev',
    aiSandbox: 'Studio IA Marisel',
    scheduler: 'Planificateur',
    integrations: 'Webhooks & Intégrations',
    pairing: 'Studio Bot & Connexion',
    musicStudio: 'Studio Musique',
    movieStudio: 'Cinéma & Séries',
    vault: 'Coffre Vue Unique',
    commands: 'Commandes',
    aiEngine: 'Moteur IA',
    aiCopilot: 'Copilote Dev IA',
    broadcastLogs: 'Diffusion & Journaux',
    settings: 'Marisel ID & Paramètres',
    adminPanel: 'Panneau Admin',
    lockConsole: 'Déconnexion',
    search: 'Rechercher',
  },
  es: {
    slogan: 'Una Plataforma. Cada Tecnología. Posibilidades Infinitas.',
    overview: 'Panel Principal',
    whatsappWeb: 'WhatsApp Web',
    appforgeCloud: 'AppForge y Cloud',
    communityAcademy: 'Comunidad, Academia y Tienda',
    businessGamesApi: 'Negocios, Juegos y APIs',
    ultraHub: 'Ultra Hub y CyberLab',
    toolsStudio: 'Herramientas Dev',
    aiSandbox: 'Estudio IA Marisel',
    scheduler: 'Programador de Tareas',
    integrations: 'Webhooks e Integraciones',
    pairing: 'Bot Studio y Conexión',
    musicStudio: 'Estudio Musical',
    movieStudio: 'Cine y Series',
    vault: 'Bóveda Una Vista',
    commands: 'Comandos',
    aiEngine: 'Motor de IA',
    aiCopilot: 'Copiloto Dev IA',
    broadcastLogs: 'Difusión y Registros',
    settings: 'Marisel ID y Ajustes',
    adminPanel: 'Panel Admin',
    lockConsole: 'Cerrar Sesión',
    search: 'Buscar',
  },
};
