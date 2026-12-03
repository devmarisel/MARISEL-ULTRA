import { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';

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
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setDeferredPrompt(null);
    return outcome;
  };

  return {
    canPrompt: Boolean(deferredPrompt) && !isInstalled,
    isInstalled,
    isIOS: isIOS && !isInstalled,
    install,
  };
}

export function PWAInstallButton() {
  const { canPrompt, isIOS, isInstalled, install } = usePWAInstall();
  const [showIosHint, setShowIosHint] = useState(false);

  if (isInstalled || (!canPrompt && !isIOS)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canPrompt) void install();
          else setShowIosHint(true);
        }}
        className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] border border-emerald-500/35 text-xs font-medium text-emerald-300 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
        title="Install MARISEL-X ULTRA App"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">Install App</span>
      </button>

      {showIosHint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="max-w-sm w-full bg-[#0B111C] border border-white/[0.12] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Install MARISEL-X ULTRA on iOS</h3>
              <button
                type="button"
                onClick={() => setShowIosHint(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Tap the <Share className="w-3.5 h-3.5 inline text-sky-400 mx-0.5" /> Share button in Safari, then choose <strong>Add to Home Screen</strong>.
            </p>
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
      <span>Offline mode active — local utilities, dev tools, and cached modules remain available.</span>
    </div>
  );
}

export function MariselLogo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" fill="none" className={className} aria-label="MARISEL-X ULTRA Logo">
      <defs>
        <linearGradient id="mxUiGrad" x1="16" y1="16" x2="112" y2="112" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id="mxUiBg" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B1322" />
          <stop offset="100%" stopColor="#05080F" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill="url(#mxUiBg)" />
      <rect x="6" y="6" width="116" height="116" rx="24" stroke="url(#mxUiGrad)" strokeOpacity="0.45" strokeWidth="4" />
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
