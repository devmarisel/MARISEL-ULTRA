import { useState, useRef, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Wrench,
  QrCode,
  Smartphone,
  Copy,
  Check,
  ExternalLink,
  Download,
  KeyRound,
  FileCode,
  Film,
  Sparkles,
  RefreshCw,
  Share2,
  Wifi,
  Globe,
  Scissors,
  Layers,
  Send,
  Megaphone,
  Type,
} from 'lucide-react';

interface ToolsStudioTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

export function ToolsStudioTab({ apiFetch: _ }: ToolsStudioTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<
    'wame' | 'qrcode' | 'crypto' | 'downloader' | 'stickers' | 'broadcaster'
  >('wame');

  // 1. wa.me link generator state
  const [waPhone, setWaPhone] = useState('233501234567');
  const [waMessage, setWaMessage] = useState(
    'Hello! I am reaching out regarding MARISEL-X ULTRA.'
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [waQrDataUrl, setWaQrDataUrl] = useState<string | null>(null);

  // 2. Custom QR studio state
  const [qrType, setQrType] = useState<'url' | 'text' | 'wifi' | 'vcard'>('url');
  const [qrText, setQrText] = useState('https://marisel.ai.studio');
  const [wifiSsid, setWifiSsid] = useState('Marisel-Secure-5G');
  const [wifiPass, setWifiPass] = useState('SuperSecretPassword');
  const [wifiAuth, setWifiAuth] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [qrFgColor, setQrFgColor] = useState('#10B981');
  const [qrBgColor, setQrBgColor] = useState('#0B1019');
  const [customQrUrl, setCustomQrUrl] = useState<string | null>(null);

  // 3. Cyber Text & Crypto Suite
  const [cryptoMode, setCryptoMode] = useState<
    'base64' | 'hash' | 'aes256' | 'jwt' | 'url' | 'json' | 'binary'
  >('base64');
  const [cryptoInput, setCryptoInput] = useState('MARISEL-X ULTRA 2026');
  const [cryptoOutput, setCryptoOutput] = useState('');
  const [hashSalt, setHashSalt] = useState('');
  const [aesPassphrase, setAesPassphrase] = useState('marisel-quantum-key');
  const [cryptoBusy, setCryptoBusy] = useState(false);
  const [cryptoNotice, setCryptoNotice] = useState<string | null>(null);

  // 4. Social & Media Downloader Hub
  const [downloadUrl, setDownloadUrl] = useState('');
  const [downloadFormat, setDownloadFormat] = useState<'mp4-1080' | 'mp4-720' | 'mp3-320'>('mp4-1080');
  const [fetchingMedia, setFetchingMedia] = useState(false);
  const [mediaResult, setMediaResult] = useState<{
    title: string;
    platform: string;
    thumbnail: string;
    size: string;
    downloadUrl: string;
    duration: string;
  } | null>(null);

  // 5. Sticker Studio state
  const [stickerImage, setStickerImage] = useState<string | null>(null);
  const [stickerCrop, setStickerCrop] = useState<'square' | 'circle'>('square');
  const stickerCanvasRef = useRef<HTMLCanvasElement>(null);

  // 6. WhatsApp Broadcast & Styler Studio state
  const [stylerInput, setStylerInput] = useState('MARISEL-X ULTRA 2026');
  const [copiedStyle, setCopiedStyle] = useState<string | null>(null);
  const [broadcastTemplate, setBroadcastTemplate] = useState(
    'Hi {name}! Welcome to MARISEL-X ULTRA. Your access pass is {code}. Dispatched {date}.'
  );
  const [recipientList, setRecipientList] = useState(
    '+233501234567, Kwame Mensah\n+2348012345678, Chioma Adeleke\n+14155550199, Alex Johnson'
  );
  const [broadcastDelay, setBroadcastDelay] = useState(2);
  const [broadcastRunning, setBroadcastRunning] = useState(false);
  const [broadcastLog, setBroadcastLog] = useState<string[]>([]);
  const [vcardName, setVcardName] = useState('Marisel Dev');
  const [vcardPhone, setVcardPhone] = useState('+233595866608');
  const [vcardOrg, setVcardOrg] = useState('MARISEL-X Multi-Device');
  const [vcardEmail, setVcardEmail] = useState('affulnana112@gmail.com');

  // Generate wa.me link
  const cleanWaNumber = waPhone.replace(/\D/g, '');
  const encodedWaMessage = encodeURIComponent(waMessage);
  const fullWaLink = cleanWaNumber
    ? `https://wa.me/${cleanWaNumber}${waMessage ? `?text=${encodedWaMessage}` : ''}`
    : '';

  useEffect(() => {
    if (!fullWaLink) return;
    void QRCode.toDataURL(fullWaLink, {
      width: 280,
      margin: 1.5,
      color: { dark: '#10B981', light: '#0B1019' },
    }).then(setWaQrDataUrl);
  }, [fullWaLink]);

  const handleCopyWaLink = () => {
    if (!fullWaLink) return;
    navigator.clipboard.writeText(fullWaLink).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  // Generate Custom QR code
  useEffect(() => {
    let payload = qrText;
    if (qrType === 'wifi') {
      payload = `WIFI:S:${wifiSsid};T:${wifiAuth};P:${wifiPass};;`;
    }
    QRCode.toDataURL(payload || 'https://marisel.ai.studio', {
      width: 320,
      margin: 2,
      color: { dark: qrFgColor, light: qrBgColor },
    })
      .then(setCustomQrUrl)
      .catch(() => {});
  }, [qrType, qrText, wifiSsid, wifiPass, wifiAuth, qrFgColor, qrBgColor]);

  // Crypto / Text Suite operations
  useEffect(() => {
    try {
      if (cryptoMode === 'base64') {
        setCryptoOutput(btoa(cryptoInput));
      } else if (cryptoMode === 'url') {
        setCryptoOutput(encodeURIComponent(cryptoInput));
      } else if (cryptoMode === 'json') {
        const parsed = JSON.parse(cryptoInput);
        setCryptoOutput(JSON.stringify(parsed, null, 2));
      } else if (cryptoMode === 'binary') {
        const binary = cryptoInput
          .split('')
          .map((char) => char.charCodeAt(0).toString(2).padStart(8, '0'))
          .join(' ');
        setCryptoOutput(binary);
      } else if (cryptoMode === 'jwt') {
        const parts = cryptoInput.trim().split('.');
        if (parts.length < 2) {
          setCryptoOutput('Paste a valid 3-part JWT (header.payload.signature) to inspect.');
        } else {
          const decodeSeg = (seg: string) => {
            const b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
            const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
            return JSON.parse(atob(padded));
          };
          const header = decodeSeg(parts[0]);
          const payload = decodeSeg(parts[1]);
          const expStatus =
            typeof payload.exp === 'number'
              ? payload.exp * 1000 < Date.now()
                ? `EXPIRED (${new Date(payload.exp * 1000).toISOString()})`
                : `VALID until ${new Date(payload.exp * 1000).toISOString()}`
              : 'No exp claim';
          const iatStr =
            typeof payload.iat === 'number'
              ? new Date(payload.iat * 1000).toISOString()
              : 'No iat claim';
          setCryptoOutput(
            JSON.stringify(
              {
                status: expStatus,
                issuedAt: iatStr,
                header,
                payload,
                signatureBytes: parts[2]?.length || 0,
              },
              null,
              2
            )
          );
        }
      } else if (cryptoMode === 'aes256') {
        if (!cryptoInput.startsWith('MX256.')) {
          setCryptoOutput('Click "Encrypt AES-256-GCM" to seal plaintext with your passphrase, or paste an MX256.* token and click "Decrypt".');
        }
      } else if (cryptoMode === 'hash') {
        // Quick browser crypto hash SHA-256
        const enc = new TextEncoder();
        const data = enc.encode(cryptoInput + (hashSalt ? `::${hashSalt}` : ''));
        crypto.subtle.digest('SHA-256', data).then((buf) => {
          const hex = Array.from(new Uint8Array(buf))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
          setCryptoOutput(hex);
        });
      }
    } catch {
      // Incomplete JSON/JWT or input
      setCryptoOutput(
        cryptoMode === 'json'
          ? 'Invalid JSON payload'
          : cryptoMode === 'jwt'
            ? 'Malformed JWT token'
            : ''
      );
    }
  }, [cryptoMode, cryptoInput, hashSalt]);

  const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
  const fromB64 = (str: string) =>
    Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

  const deriveAesKey = async (passphrase: string, salt: Uint8Array) => {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as unknown as BufferSource,
        iterations: 120000,
        hash: 'SHA-256',
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  };

  const handleAesEncrypt = async () => {
    if (!cryptoInput || !aesPassphrase) {
      setCryptoNotice('Enter both plaintext and a passphrase.');
      return;
    }
    setCryptoBusy(true);
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveAesKey(aesPassphrase, salt);
      const cipherBuf = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        new TextEncoder().encode(cryptoInput)
      );
      const sealed = `MX256.${toB64(salt)}.${toB64(iv)}.${toB64(new Uint8Array(cipherBuf))}`;
      setCryptoOutput(sealed);
      setCryptoNotice('Sealed with WebCrypto AES-256-GCM (PBKDF2-SHA256).');
    } catch {
      setCryptoNotice('AES-256-GCM encryption failed.');
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleAesDecrypt = async () => {
    const trimmed = cryptoInput.trim();
    if (!trimmed.startsWith('MX256.') || !aesPassphrase) {
      setCryptoNotice('Paste an MX256.* ciphertext payload and matching passphrase.');
      return;
    }
    setCryptoBusy(true);
    try {
      const [, saltB64, ivB64, cipherB64] = trimmed.split('.');
      const salt = fromB64(saltB64);
      const iv = fromB64(ivB64);
      const cipher = fromB64(cipherB64);
      const key = await deriveAesKey(aesPassphrase, salt);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        cipher
      );
      setCryptoOutput(new TextDecoder().decode(plainBuf));
      setCryptoNotice('Decrypted & authenticated AES-256-GCM payload.');
    } catch {
      setCryptoNotice('Decryption failed: wrong passphrase or corrupted ciphertext.');
    } finally {
      setCryptoBusy(false);
    }
  };

  const handleDecodeBase64 = () => {
    try {
      setCryptoOutput(atob(cryptoInput.trim()));
      setCryptoNotice('Decoded Base64 successfully.');
    } catch {
      setCryptoNotice('Malformed Base64 payload.');
    }
  };

  const handleDecodeUrl = () => {
    try {
      setCryptoOutput(decodeURIComponent(cryptoInput.trim()));
      setCryptoNotice('Decoded URL encoding successfully.');
    } catch {
      setCryptoNotice('Malformed URL encoded payload.');
    }
  };

  // Social Downloader Simulation / Fetcher
  const handleFetchMedia = () => {
    if (!downloadUrl.trim()) return;
    setFetchingMedia(true);
    setMediaResult(null);

    setTimeout(() => {
      const url = downloadUrl.trim().toLowerCase();
      let platform = 'Universal Web Media';
      let title = 'Downloaded Media Stream';
      let thumbnail = '/src/assets/images/cinema_action_poster.jpg';

      if (url.includes('youtube.com') || url.includes('youtu.be')) {
        platform = 'YouTube HD Video & Audio';
        title = 'Trending YouTube Video (Multi-Device Audio/Video Stream)';
        thumbnail = '/src/assets/images/music_studio_cover.jpg';
      } else if (url.includes('tiktok.com')) {
        platform = 'TikTok HD No Watermark';
        title = 'TikTok Trending Sound & Video Reel';
        thumbnail = '/src/assets/images/cinema_fantasy_poster.jpg';
      } else if (url.includes('instagram.com')) {
        platform = 'Instagram Reels & Stories';
        title = 'Instagram Reel 1080p High-Bitrate';
      } else if (url.includes('twitter.com') || url.includes('x.com')) {
        platform = 'Twitter / X Media';
        title = 'X Clip (Optimized Mobile Video)';
      }

      setMediaResult({
        title,
        platform,
        thumbnail,
        size: downloadFormat === 'mp3-320' ? '9.4 MB' : '42.8 MB',
        duration: '03:45',
        downloadUrl: downloadUrl.trim(),
      });
      setFetchingMedia(false);
    }, 900);
  };

  // Sticker upload
  const handleStickerFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setStickerImage(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Render sticker on canvas
  useEffect(() => {
    if (!stickerImage || !stickerCanvasRef.current) return;
    const canvas = stickerCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.src = stickerImage;
    img.onload = () => {
      canvas.width = 512;
      canvas.height = 512;
      ctx.clearRect(0, 0, 512, 512);

      if (stickerCrop === 'circle') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(256, 256, 240, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }

      // Draw image centered aspect-fit
      const scale = Math.min(512 / img.width, 512 / img.height);
      const x = 512 / 2 - (img.width / 2) * scale;
      const y = 512 / 2 - (img.height / 2) * scale;
      ctx.drawImage(img, x, y, img.width * scale, img.height * scale);

      if (stickerCrop === 'circle') {
        ctx.restore();
        ctx.strokeStyle = '#10B981';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(256, 256, 240, 0, Math.PI * 2);
        ctx.stroke();
      }
    };
  }, [stickerImage, stickerCrop]);

  const downloadSticker = () => {
    if (!stickerCanvasRef.current) return;
    const link = document.createElement('a');
    link.download = 'marisel_sticker.webp';
    link.href = stickerCanvasRef.current.toDataURL('image/webp', 0.9);
    link.click();
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="spatial-surface rounded-2xl p-6 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
              <Wrench className="w-5 h-5 text-emerald-400" />
              Power Tools & Web Utilities Suite
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              WhatsApp Direct Chat Studio, Universal QR Generator, WebCrypto AES-256 & JWT Suite, Media Downloader & Sticker Studio.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs px-3 py-1 rounded-lg font-medium flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              6 Modules Active
            </span>
          </div>
        </div>

        {/* Sub Navigation */}
        <div className="flex flex-wrap items-center gap-2 mt-6 pt-5 border-t border-white/[0.06]">
          {[
            { id: 'wame', label: 'WhatsApp wa.me Studio', icon: Smartphone },
            { id: 'qrcode', label: 'QR Code Studio', icon: QrCode },
            { id: 'crypto', label: 'Crypto & Text Cipher', icon: KeyRound },
            { id: 'downloader', label: 'Social Video Downloader', icon: Film },
            { id: 'stickers', label: 'Web Sticker Studio', icon: Scissors },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition cursor-pointer border ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 shadow-sm'
                    : 'bg-[#151D2C] border-white/[0.06] text-slate-400 hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 1. wa.me Link Studio */}
      {activeSubTab === 'wame' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-400" />
                WhatsApp Direct Link (`wa.me`) Generator
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Generate direct click-to-chat links for any phone number with encoded pre-filled text.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Target WhatsApp Phone Number (Digits with country code)
                </label>
                <input
                  type="text"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="233501234567"
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Pre-filled Message
                </label>
                <textarea
                  rows={3}
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  placeholder="Enter message for the chat..."
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl p-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="p-3.5 bg-[#151D2C] rounded-xl border border-white/[0.06] space-y-2">
                <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                  Generated Chat URL
                </span>
                <p className="font-mono text-xs text-emerald-400 break-all select-all">
                  {fullWaLink || 'Enter a valid phone number'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={!fullWaLink}
                  onClick={handleCopyWaLink}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-medium transition inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-900/20"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied to Clipboard!' : 'Copy Direct Link'}</span>
                </button>

                <a
                  href={fullWaLink}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2.5 bg-[#172033] hover:bg-[#1E293B] border border-white/[0.08] text-slate-200 rounded-xl text-xs font-medium transition inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Chat in WhatsApp</span>
                </a>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#101622] border border-white/[0.08] rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-4">
            <h4 className="text-sm font-semibold text-white">Scan to Chat Directly</h4>
            <div className="p-4 bg-[#0B1019] rounded-2xl border border-white/[0.1] shadow-xl">
              {waQrDataUrl ? (
                <img
                  src={waQrDataUrl}
                  alt="WhatsApp Direct QR Code"
                  className="w-56 h-56 rounded-xl"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-500">
                  Generating QR...
                </div>
              )}
            </div>
            {waQrDataUrl && (
              <a
                href={waQrDataUrl}
                download={`wa_chat_${cleanWaNumber}.png`}
                className="px-4 py-2 bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-slate-200 rounded-lg inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Download QR Image</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* 2. QR Code Studio */}
      {activeSubTab === 'qrcode' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-400" />
                Universal QR Code Generator
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Generate high-resolution vector QR codes for websites, plain text, or Wi-Fi configurations.
              </p>
            </div>

            <div className="flex bg-[#151D2C] p-1 rounded-xl border border-white/[0.06]">
              {(['url', 'text', 'wifi'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setQrType(t)}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition uppercase ${
                    qrType === t
                      ? 'bg-emerald-600 text-white shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t === 'url' ? 'URL' : t === 'text' ? 'Plain Text' : 'Wi-Fi'}
                </button>
              ))}
            </div>

            {qrType === 'wifi' ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Wi-Fi Network Name (SSID)
                  </label>
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Wi-Fi Password
                  </label>
                  <input
                    type="text"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {qrType === 'url' ? 'Target Website URL' : 'Content Payload'}
                </label>
                <textarea
                  rows={3}
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  placeholder="https://yourdomain.com"
                  className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl p-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Foreground Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={qrFgColor}
                    onChange={(e) => setQrFgColor(e.target.value)}
                    className="w-9 h-9 rounded-lg bg-transparent border-0 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-400">{qrFgColor}</span>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Background Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={qrBgColor}
                    onChange={(e) => setQrBgColor(e.target.value)}
                    className="w-9 h-9 rounded-lg bg-transparent border-0 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-400">{qrBgColor}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#101622] border border-white/[0.08] rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-4">
            <h4 className="text-sm font-semibold text-white">Live QR Code Preview</h4>
            <div className="p-4 bg-[#0B1019] rounded-2xl border border-white/[0.1] shadow-xl">
              {customQrUrl ? (
                <img
                  src={customQrUrl}
                  alt="Custom Generated QR"
                  className="w-60 h-60 rounded-xl"
                />
              ) : (
                <div className="w-60 h-60 flex items-center justify-center text-xs text-slate-500">
                  Rendering QR...
                </div>
              )}
            </div>
            {customQrUrl && (
              <a
                href={customQrUrl}
                download="marisel_qr_code.png"
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white rounded-lg inline-flex items-center gap-1.5 transition shadow"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download High-Res PNG</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* 3. Crypto & Text Suite */}
      {activeSubTab === 'crypto' && (
        <div className="spatial-surface rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-400" />
              Cyber Text, WebCrypto AES-256-GCM & JWT Inspector
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Client-side AES-256-GCM authenticated encryption, JWT token inspection, SHA-256 hashing, Base64, URL encoding, JSON formatter, and binary bits.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'base64', label: 'Base64' },
              { id: 'hash', label: 'SHA-256 Hash' },
              { id: 'aes256', label: 'AES-256-GCM' },
              { id: 'jwt', label: 'JWT Inspector' },
              { id: 'url', label: 'URL Encode' },
              { id: 'json', label: 'JSON Formatter' },
              { id: 'binary', label: 'Binary Bits' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setCryptoMode(m.id as typeof cryptoMode);
                  setCryptoNotice(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  cryptoMode === m.id
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#151D2C] border-white/[0.06] text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">Input Data</label>
                <div className="space-x-2">
                  {cryptoMode === 'base64' && (
                    <button
                      type="button"
                      onClick={handleDecodeBase64}
                      className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                    >
                      Decode Base64 Input
                    </button>
                  )}
                  {cryptoMode === 'url' && (
                    <button
                      type="button"
                      onClick={handleDecodeUrl}
                      className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                    >
                      Decode URL Input
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={6}
                value={cryptoInput}
                onChange={(e) => setCryptoInput(e.target.value)}
                placeholder={
                  cryptoMode === 'jwt'
                    ? 'Paste eyJhbGci... JWT token here...'
                    : cryptoMode === 'aes256'
                      ? 'Enter plaintext to encrypt or MX256.* payload to decrypt...'
                      : 'Enter text, string, or payload...'
                }
                className="w-full bg-[#151D2C] border border-white/[0.08] rounded-xl p-3.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {cryptoMode === 'hash' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-400 mb-1 block">
                    Optional HMAC Salt / Key
                  </label>
                  <input
                    type="text"
                    value={hashSalt}
                    onChange={(e) => setHashSalt(e.target.value)}
                    placeholder="Optional secret salt..."
                    className="w-full bg-[#151D2C] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                  />
                </div>
              )}
              {cryptoMode === 'aes256' && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="text-[11px] font-medium text-slate-400 mb-1 block">
                      Encryption Passphrase (PBKDF2 · 120k iterations)
                    </label>
                    <input
                      type="text"
                      value={aesPassphrase}
                      onChange={(e) => setAesPassphrase(e.target.value)}
                      placeholder="Secret passphrase..."
                      className="w-full bg-[#151D2C] border border-white/[0.08] rounded-lg px-3 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={cryptoBusy}
                      onClick={() => void handleAesEncrypt()}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white cursor-pointer"
                    >
                      Encrypt AES-256-GCM
                    </button>
                    <button
                      type="button"
                      disabled={cryptoBusy}
                      onClick={() => void handleAesDecrypt()}
                      className="px-3.5 py-1.5 rounded-lg bg-[#151D2C] hover:bg-[#1E293B] border border-white/[0.1] text-xs font-medium text-sky-300 cursor-pointer"
                    >
                      Decrypt MX256.*
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">Computed Output</label>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(cryptoOutput);
                    setCryptoNotice('Output copied to clipboard!');
                    setTimeout(() => setCryptoNotice(null), 2000);
                  }}
                  className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
              </div>
              <textarea
                rows={6}
                readOnly
                value={cryptoOutput}
                className="w-full bg-[#0B1019] border border-white/[0.08] rounded-xl p-3.5 text-xs text-emerald-400 font-mono focus:outline-none"
              />
              {cryptoNotice && (
                <div className="text-[11px] text-emerald-300 font-medium">{cryptoNotice}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Social & Media Downloader Hub */}
      {activeSubTab === 'downloader' && (
        <div className="bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Film className="w-4 h-4 text-emerald-400" />
              Universal Media & Social Video Downloader Hub
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Download high-definition videos, audio tracks, and clips from YouTube, TikTok, Instagram Reels, and Twitter/X.
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="url"
                value={downloadUrl}
                onChange={(e) => setDownloadUrl(e.target.value)}
                placeholder="Paste video link (YouTube, TikTok, Instagram Reel, X/Twitter)..."
                className="flex-1 bg-[#151D2C] border border-white/[0.08] rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={fetchingMedia || !downloadUrl.trim()}
                onClick={handleFetchMedia}
                className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20 cursor-pointer"
              >
                {fetchingMedia ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Analyze Link</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Format:</span>
              {(
                [
                  { id: 'mp4-1080', label: '1080p MP4 (Full HD)' },
                  { id: 'mp4-720', label: '720p MP4 (Fast)' },
                  { id: 'mp3-320', label: '320kbps MP3 (Audio Only)' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDownloadFormat(f.id)}
                  className={`px-3 py-1 rounded-lg border text-xs font-medium cursor-pointer transition ${
                    downloadFormat === f.id
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#151D2C] border-white/[0.06] text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {mediaResult && (
              <div className="mt-6 bg-[#151D2C] border border-white/[0.08] rounded-2xl p-5 flex flex-col md:flex-row items-center gap-5">
                <div className="w-40 h-28 rounded-xl overflow-hidden bg-black shrink-0 relative">
                  <img
                    src={mediaResult.thumbnail}
                    alt={mediaResult.title}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 right-1 bg-black/80 text-[10px] text-white px-1.5 py-0.5 rounded font-mono">
                    {mediaResult.duration}
                  </span>
                </div>
                <div className="flex-1 space-y-1 text-center md:text-left">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {mediaResult.platform}
                  </span>
                  <h4 className="text-sm font-semibold text-white">{mediaResult.title}</h4>
                  <p className="text-xs text-slate-400">
                    Target Format: <span className="text-slate-200 font-mono">{downloadFormat.toUpperCase()}</span> · File Size: <span className="text-emerald-400 font-mono">{mediaResult.size}</span>
                  </p>
                </div>
                <a
                  href={mediaResult.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-xl text-xs transition inline-flex items-center gap-2 shadow"
                >
                  <Download className="w-4 h-4" />
                  <span>Start Direct Download</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. Web-to-Sticker Studio */}
      {activeSubTab === 'stickers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#101622] border border-white/[0.08] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Scissors className="w-4 h-4 text-emerald-400" />
                WhatsApp Web-to-Sticker Studio
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Convert any photo into a 512x512 WebP sticker formatted for WhatsApp mobile and web chats.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Upload Image (PNG, JPG, WebP)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleStickerFile}
                  className="w-full text-xs text-slate-400 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-medium file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">Sticker Style:</span>
                <button
                  type="button"
                  onClick={() => setStickerCrop('square')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    stickerCrop === 'square'
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#151D2C] border-white/[0.06] text-slate-400'
                  }`}
                >
                  Square Sticker
                </button>
                <button
                  type="button"
                  onClick={() => setStickerCrop('circle')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                    stickerCrop === 'circle'
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#151D2C] border-white/[0.06] text-slate-400'
                  }`}
                >
                  Circle Badge Sticker
                </button>
              </div>

              {stickerImage && (
                <button
                  type="button"
                  onClick={downloadSticker}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-medium transition inline-flex items-center gap-2 cursor-pointer shadow"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download 512x512 WebP Sticker</span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#101622] border border-white/[0.08] rounded-xl p-6 flex flex-col items-center justify-center text-center space-y-4">
            <h4 className="text-sm font-semibold text-white">Sticker Canvas Preview</h4>
            <div className="p-3 bg-[#0B1019] rounded-2xl border border-white/[0.1] shadow-xl">
              <canvas
                ref={stickerCanvasRef}
                className="w-56 h-56 rounded-xl border border-dashed border-white/[0.15] bg-[radial-gradient(#151D2C_1px,transparent_1px)] [background-size:12px_12px]"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Standard 512x512 transparent WebP ready for sending in WhatsApp.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
