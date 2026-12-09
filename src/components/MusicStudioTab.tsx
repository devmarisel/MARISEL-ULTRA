import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  Music,
  Download,
  Play,
  Pause,
  Search,
  Disc,
  Volume2,
  VolumeX,
  Repeat,
  Sliders,
  Send,
  Check,
  Activity,
  SkipBack,
  SkipForward,
  Shuffle,
  FileText,
  ListMusic,
  X,
  Heart,
  Clock,
} from 'lucide-react';

interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  durationSec: number;
  coverUrl: string;
  streamUrl: string;
  downloadUrl: string;
  year?: string;
  isFullTrack?: boolean;
  source?: string;
  trackPrice?: string;
}

interface MusicStudioTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

const FALLBACK_COVER = '/assets/images/music_studio_cover.jpg';
const FAVORITES_STORAGE_KEY = 'marisel_music_favorites_v1';

const GENRE_FILTERS = [
  { label: 'Trending', query: 'Top Global Hits' },
  { label: 'Afrobeats', query: 'Afrobeats' },
  { label: 'Hip-Hop / Rap', query: 'Chart: Hip-Hop' },
  { label: 'Amapiano', query: 'Amapiano' },
  { label: 'Pop Hits', query: 'Chart: Pop Hits' },
  { label: 'R&B / Soul', query: 'Chart: R&B' },
  { label: 'Electronic', query: 'Chart: Electronic' },
  { label: 'Reggae', query: 'Chart: Reggae' },
  { label: 'Lo-Fi Chill', query: 'Lofi chill beats' },
];

type EqPreset = 'flat' | 'bass' | 'vocal' | '8d' | 'custom';
type VisualizerMode = 'orbital' | 'bars' | 'wave';

export function MusicStudioTab({ apiFetch }: MusicStudioTabProps) {
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [favorites, setFavorites] = useState<MusicTrack[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as MusicTrack[]) : [];
    } catch {
      return [];
    }
  });
  const [searching, setSearching] = useState(false);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [showQueue, setShowQueue] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);

  // Futuristic Audio DSP state
  const [activeEq, setActiveEq] = useState<EqPreset>('bass');
  const [bassDb, setBassDb] = useState(7.5);
  const [midDb, setMidDb] = useState(1.5);
  const [airDb, setAirDb] = useState(2.5);
  const [vizMode, setVizMode] = useState<VisualizerMode>('orbital');
  const [playbackRate, setPlaybackRate] = useState(1);
  const [preservePitch, setPreservePitch] = useState(true);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [bufferingId, setBufferingId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'full' | 'favorites'>('all');

  // Lyrics panel state
  const [lyricsTrack, setLyricsTrack] = useState<MusicTrack | null>(null);
  const [lyricsText, setLyricsText] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsMessage, setLyricsMessage] = useState<string | null>(null);

  // Audio & Web Audio DSP nodes
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bassFilterRef = useRef<BiquadFilterNode | null>(null);
  const vocalFilterRef = useRef<BiquadFilterNode | null>(null);
  const airFilterRef = useRef<BiquadFilterNode | null>(null);
  const pannerRef = useRef<StereoPannerNode | null>(null);
  const panIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    void handleSearchQuery('Top Global Hits');
    return () => {
      if (panIntervalRef.current) window.clearInterval(panIntervalRef.current);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore quota errors
    }
  }, [favorites]);

  // Sleep Timer countdown
  useEffect(() => {
    if (sleepRemainingSec <= 0) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          audioRef.current?.pause();
          setIsPlaying(false);
          setSleepMinutes(0);
          setNotice('Sleep timer completed — playback paused.');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec]);

  // Playback tempo & pitch preservation
  useEffect(() => {
    const audio = audioRef.current as (HTMLAudioElement & { preservesPitch?: boolean }) | null;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    if ('preservesPitch' in audio) {
      audio.preservesPitch = preservePitch;
    }
  }, [playbackRate, preservePitch, currentTrack]);

  // Apply 3-Band Web Audio DSP & 8D Spatial Pan
  useEffect(() => {
    const bass = bassFilterRef.current;
    const vocal = vocalFilterRef.current;
    const air = airFilterRef.current;
    const panner = pannerRef.current;

    if (panIntervalRef.current) {
      window.clearInterval(panIntervalRef.current);
      panIntervalRef.current = null;
    }

    if (bass && vocal && air && panner) {
      const ctx = audioContextRef.current;
      const now = ctx ? ctx.currentTime : 0;

      bass.gain.setTargetAtTime(bassDb, now, 0.08);
      vocal.gain.setTargetAtTime(midDb, now, 0.08);
      air.gain.setTargetAtTime(airDb, now, 0.08);

      if (activeEq === '8d') {
        let phase = 0;
        panIntervalRef.current = window.setInterval(() => {
          phase += 0.08;
          if (pannerRef.current && audioContextRef.current) {
            pannerRef.current.pan.setTargetAtTime(
              Math.sin(phase) * 0.85,
              audioContextRef.current.currentTime,
              0.05
            );
          }
        }, 60);
      } else {
        panner.pan.setTargetAtTime(0, now, 0.08);
      }
    }
  }, [activeEq, bassDb, midDb, airDb]);

  // Web Audio Visualizer & DSP Graph Initialization
  useEffect(() => {
    if (!audioRef.current || !canvasRef.current) return;

    const setupAudioGraph = () => {
      try {
        if (!audioContextRef.current && audioRef.current) {
          const AudioContextClass =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioContextClass) return;
          const ctx = new AudioContextClass();

          const source = ctx.createMediaElementSource(audioRef.current);
          const bass = ctx.createBiquadFilter();
          bass.type = 'lowshelf';
          bass.frequency.value = 120;
          bass.gain.value = bassDb;

          const vocal = ctx.createBiquadFilter();
          vocal.type = 'peaking';
          vocal.frequency.value = 2400;
          vocal.Q.value = 1.1;
          vocal.gain.value = midDb;

          const air = ctx.createBiquadFilter();
          air.type = 'highshelf';
          air.frequency.value = 9500;
          air.gain.value = airDb;

          const panner = ctx.createStereoPanner();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;

          source.connect(bass);
          bass.connect(vocal);
          vocal.connect(air);
          air.connect(panner);
          panner.connect(analyser);
          analyser.connect(ctx.destination);

          audioContextRef.current = ctx;
          bassFilterRef.current = bass;
          vocalFilterRef.current = vocal;
          airFilterRef.current = air;
          pannerRef.current = panner;
          analyserRef.current = analyser;
        }
        if (audioContextRef.current?.state === 'suspended') {
          void audioContextRef.current.resume();
        }
      } catch {
        // Fallback gracefully if browser restricts AudioContext
      }
    };

    const renderSpectrum = () => {
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;
      if (!canvas || !analyser) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const bufferLength = analyser.frequencyBinCount;
      const freqData = new Uint8Array(bufferLength);
      const waveData = new Uint8Array(bufferLength);
      let rotation = 0;

      const draw = () => {
        animationFrameRef.current = requestAnimationFrame(draw);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (vizMode === 'wave') {
          analyser.getByteTimeDomainData(waveData);
          ctx.lineWidth = 2;
          const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
          grad.addColorStop(0, '#10b981');
          grad.addColorStop(0.5, '#38bdf8');
          grad.addColorStop(1, '#34d399');
          ctx.strokeStyle = grad;
          ctx.beginPath();
          const sliceWidth = canvas.width / bufferLength;
          let x = 0;
          for (let i = 0; i < bufferLength; i++) {
            const v = waveData[i] / 128.0;
            const y = (v * canvas.height) / 2;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
            x += sliceWidth;
          }
          ctx.stroke();
          return;
        }

        analyser.getByteFrequencyData(freqData);

        if (vizMode === 'orbital') {
          rotation += 0.008;
          const cx = canvas.width / 2;
          const cy = canvas.height / 2;
          const baseRadius = Math.min(cx, cy) * 0.42;
          const spokes = 64;

          ctx.strokeStyle = 'rgba(16, 185, 129, 0.25)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
          ctx.stroke();

          for (let i = 0; i < spokes; i++) {
            const amp = freqData[i % bufferLength] / 255;
            const angle = rotation + (i / spokes) * Math.PI * 2;
            const len = 4 + amp * (Math.min(cx, cy) * 0.45);
            const x1 = cx + Math.cos(angle) * baseRadius;
            const y1 = cy + Math.sin(angle) * baseRadius;
            const x2 = cx + Math.cos(angle) * (baseRadius + len);
            const y2 = cy + Math.sin(angle) * (baseRadius + len);

            ctx.strokeStyle = i % 2 === 0 ? '#10b981' : '#38bdf8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }

          // Horizontal symmetry waveform inside center
          const halfW = canvas.width * 0.34;
          for (let i = 0; i < 32; i++) {
            const amp = freqData[i * 2] / 255;
            const barH = Math.max(2, amp * canvas.height * 0.48);
            const pxLeft = cx - baseRadius - 24 - i * 8;
            const pxRight = cx + baseRadius + 24 + i * 8;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
            if (pxLeft > cx - halfW - 140) {
              ctx.fillRect(pxLeft, cy - barH / 2, 4, barH);
            }
            if (pxRight < cx + halfW + 140) {
              ctx.fillRect(pxRight, cy - barH / 2, 4, barH);
            }
          }
          return;
        }

        // Harmonic Bars mode
        const barWidth = (canvas.width / bufferLength) * 2.1;
        let x = 0;
        for (let i = 0; i < bufferLength; i++) {
          const barHeight = Math.max(3, (freqData[i] / 255) * canvas.height * 0.92);
          const gradient = ctx.createLinearGradient(0, canvas.height, 0, 0);
          gradient.addColorStop(0, '#10b981');
          gradient.addColorStop(0.55, '#38bdf8');
          gradient.addColorStop(1, '#34d399');

          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, Math.max(2, barWidth - 2), barHeight, [2, 2, 0, 0]);
          ctx.fill();
          x += barWidth;
        }
      };

      draw();
    };

    if (isPlaying) {
      setupAudioGraph();
      renderSpectrum();
    } else if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isPlaying, vizMode]);

  const applyEqPreset = (preset: Exclude<EqPreset, 'custom'>) => {
    setActiveEq(preset);
    if (preset === 'flat') {
      setBassDb(0);
      setMidDb(0);
      setAirDb(0);
    } else if (preset === 'bass') {
      setBassDb(8.5);
      setMidDb(1.5);
      setAirDb(2.5);
    } else if (preset === 'vocal') {
      setBassDb(-2);
      setMidDb(7);
      setAirDb(4);
    } else if (preset === '8d') {
      setBassDb(5);
      setMidDb(2.5);
      setAirDb(5);
    }
  };

  const handleSetSleepTimer = (mins: number) => {
    setSleepMinutes(mins);
    setSleepRemainingSec(mins * 60);
    if (mins > 0) {
      setNotice(`Sleep timer set for ${mins} minutes.`);
      setTimeout(() => setNotice(null), 2500);
    }
  };

  const handleSearchQuery = async (searchQuery: string) => {
    setSearching(true);
    setError(null);
    setFilterMode('all');
    try {
      const res = await apiFetch<{ tracks: MusicTrack[] }>(
        `/api/media/search-music?q=${encodeURIComponent(searchQuery)}`
      );
      const list = res.tracks || [];
      setTracks(list);
      setQueue(list);
      if (list.length === 0) {
        setError(`No music tracks found for "${searchQuery}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Music search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleFormSearch = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    void handleSearchQuery(query.trim());
  };

  const handlePlayTrack = (track: MusicTrack) => {
    if (currentTrack?.id === track.id) {
      if (isPlaying) {
        audioRef.current?.pause();
        setIsPlaying(false);
        setBufferingId(null);
      } else {
        audioRef.current?.play().catch(() => {});
        setIsPlaying(true);
      }
      return;
    }

    setCurrentTrack(track);
    setBufferingId(track.id);
    setIsPlaying(true);
    setError(null);
    if (audioRef.current) {
      audioRef.current.src = track.streamUrl;
      audioRef.current.volume = isMuted ? 0 : volume;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {
        setBufferingId(null);
        setError(`Unable to stream "${track.title}". Try downloading MP3 directly.`);
        setIsPlaying(false);
      });
    }
  };

  const handleNextTrack = () => {
    const activeList = queue.length > 0 ? queue : tracks;
    if (activeList.length === 0) return;
    if (isShuffle) {
      const randomIdx = Math.floor(Math.random() * activeList.length);
      handlePlayTrack(activeList[randomIdx]);
      return;
    }
    const idx = currentTrack ? activeList.findIndex((t) => t.id === currentTrack.id) : -1;
    const nextIdx = idx >= 0 && idx + 1 < activeList.length ? idx + 1 : 0;
    handlePlayTrack(activeList[nextIdx]);
  };

  const handlePrevTrack = () => {
    const activeList = queue.length > 0 ? queue : tracks;
    if (activeList.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 4) {
      audioRef.current.currentTime = 0;
      return;
    }
    const idx = currentTrack ? activeList.findIndex((t) => t.id === currentTrack.id) : 0;
    const prevIdx = idx > 0 ? idx - 1 : activeList.length - 1;
    handlePlayTrack(activeList[prevIdx]);
  };

  const toggleFavorite = (track: MusicTrack) => {
    setFavorites((prev) => {
      const exists = prev.some((t) => t.id === track.id);
      if (exists) {
        setNotice(`Removed "${track.title}" from Favorites.`);
        setTimeout(() => setNotice(null), 2200);
        return prev.filter((t) => t.id !== track.id);
      }
      setNotice(`Saved "${track.title}" to Favorites.`);
      setTimeout(() => setNotice(null), 2200);
      return [track, ...prev];
    });
  };

  const handleAddToQueue = (track: MusicTrack) => {
    setQueue((prev) => {
      if (prev.some((item) => item.id === track.id)) return prev;
      return [...prev, track];
    });
    setNotice(`Added "${track.title}" to Up-Next Queue.`);
    setTimeout(() => setNotice(null), 2500);
  };

  const handleFetchLyrics = async (track: MusicTrack) => {
    setLyricsTrack(track);
    setLyricsLoading(true);
    setLyricsText(null);
    setLyricsMessage(null);
    try {
      const res = await apiFetch<{ lyrics: string | null; message?: string }>(
        `/api/media/lyrics?artist=${encodeURIComponent(track.artist)}&title=${encodeURIComponent(track.title)}`
      );
      if (res.lyrics) {
        setLyricsText(res.lyrics);
      } else {
        setLyricsMessage(res.message || 'Lyrics not available for this recording.');
      }
    } catch {
      setLyricsMessage('Unable to fetch lyrics right now.');
    } finally {
      setLyricsLoading(false);
    }
  };

  const handleTimeUpdate = () => {
    if (!audioRef.current) return;
    setCurrentTime(audioRef.current.currentTime);
    setDuration(audioRef.current.duration || 0);
  };

  const handleSeek = (newTime: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (audioRef.current) {
      audioRef.current.volume = newVol;
    }
  };

  const handleDirectDownload = async (track: MusicTrack) => {
    setDownloadingId(track.id);
    try {
      const cleanTitle = track.title.replace(/[^\w\s.-]/g, '_');
      const cleanArtist = track.artist.replace(/[^\w\s.-]/g, '_');
      const filename = `${cleanArtist} - ${cleanTitle}.mp3`;

      const downloadLink = document.createElement('a');
      downloadLink.href = track.downloadUrl;
      downloadLink.download = filename;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);

      setNotice(`Downloading "${filename}" directly inside your browser.`);
      setTimeout(() => setNotice(null), 4000);
    } catch {
      setError('Download failed. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSendToWhatsApp = async (track: MusicTrack) => {
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/api/commands/run', {
        method: 'POST',
        body: JSON.stringify({ command: `play ${track.artist} - ${track.title}` }),
      });
      setNotice(`Dispatched "${track.title}" by ${track.artist} to connected WhatsApp bot.`);
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dispatch track to WhatsApp.');
    }
  };

  const formatSeconds = (sec: number) => {
    if (isNaN(sec) || sec <= 0) return '0:00';
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const fullTracksCount = tracks.filter((t) => t.isFullTrack).length;
  const displayedTracks =
    filterMode === 'favorites'
      ? favorites
      : filterMode === 'full'
        ? tracks.filter((t) => t.isFullTrack)
        : tracks;

  return (
    <div className="space-y-6 pb-28">
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleTimeUpdate}
        onCanPlay={() => setBufferingId(null)}
        onPlaying={() => setBufferingId(null)}
        onWaiting={() => {
          if (currentTrack) setBufferingId(currentTrack.id);
        }}
        onEnded={() => {
          if (!isLooping) {
            handleNextTrack();
          }
        }}
        loop={isLooping}
      />

      {/* Spatial Audio Studio Header */}
      <section className="spatial-surface rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5" />
              <span>Live Global Charts · Full-Length MP3 Engine · Spatial DSP</span>
            </p>
            <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
              Web Music Studio
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Stream current global & Afrobeats chart hits in full length with real-time 3-band Web Audio DSP, orbital spatial spectrum, speed/pitch shift, live lyrics, and instant MP3 downloads.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-[#05080F] p-1 rounded-lg border border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'all' ? 'bg-[#162133] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All ({tracks.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('full')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'full' ? 'bg-emerald-600/25 text-emerald-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Full Masters ({fullTracksCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('favorites')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === 'favorites' ? 'bg-emerald-600/25 text-emerald-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              Favorites ({favorites.length})
            </button>
            <button
              type="button"
              onClick={() => setShowQueue(!showQueue)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showQueue ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>Queue ({queue.length})</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleFormSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any artist, track, album, or genre..."
              className="w-full h-11 bg-[#05080F] border border-white/[0.09] rounded-lg pl-11 pr-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            <span>{searching ? 'Searching...' : 'Search Music'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs font-medium text-slate-500 mr-1">Stations & Genres:</span>
          {GENRE_FILTERS.map((genre) => (
            <button
              key={genre.label}
              type="button"
              onClick={() => {
                setQuery(genre.query);
                void handleSearchQuery(genre.query);
              }}
              className="px-3 py-1 rounded-lg text-xs font-medium bg-[#111927] hover:bg-emerald-500/10 hover:border-emerald-500/30 border border-white/[0.07] text-slate-300 hover:text-emerald-300 transition-colors cursor-pointer"
            >
              {genre.label}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/25 text-xs text-red-300 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-200 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Acoustic DSP Deck & Spatial Visualizer */}
      {currentTrack && (
        <section className="p-5 rounded-xl bg-[#0B111C] border border-emerald-500/30 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={currentTrack.coverUrl || FALLBACK_COVER}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_COVER;
                }}
                className="w-12 h-12 rounded-lg object-cover border border-white/[0.1] shrink-0"
              />
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                  <Activity className="w-3.5 h-3.5" />
                  <span>
                    {bufferingId === currentTrack.id
                      ? 'Resolving Full-Length MP3...'
                      : isPlaying
                        ? 'Spatial Audio DSP Active'
                        : 'Track Loaded'}
                  </span>
                </span>
                <h3 className="text-sm font-semibold text-white truncate">{currentTrack.title}</h3>
                <p className="text-xs text-slate-400 truncate">
                  {currentTrack.artist} · {currentTrack.isFullTrack ? 'Full Track' : 'Chart Preview'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 bg-[#05080F] p-1 rounded-lg border border-white/[0.08]">
                {(['orbital', 'bars', 'wave'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setVizMode(mode)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                      vizMode === mode ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleFetchLyrics(currentTrack)}
                className="h-8 px-3 rounded-lg text-xs font-medium bg-[#111927] hover:bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Lyrics</span>
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={920}
            height={110}
            className="w-full h-[110px] rounded-lg bg-[#05080F] border border-white/[0.06]"
          />

          {/* Parametric 3-Band EQ + Tempo/Pitch + Sleep Timer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-white/[0.06] items-center">
            <div className="lg:col-span-6 grid grid-cols-3 gap-3">
              <div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                  <span>Bass 120Hz</span>
                  <span className="text-emerald-400">{bassDb > 0 ? `+${bassDb}` : bassDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={bassDb}
                  onChange={(e) => {
                    setActiveEq('custom');
                    setBassDb(Number(e.target.value));
                  }}
                  className="w-full h-1 bg-white/[0.1] rounded accent-emerald-500 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                  <span>Vocal 2.4kHz</span>
                  <span className="text-emerald-400">{midDb > 0 ? `+${midDb}` : midDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={midDb}
                  onChange={(e) => {
                    setActiveEq('custom');
                    setMidDb(Number(e.target.value));
                  }}
                  className="w-full h-1 bg-white/[0.1] rounded accent-emerald-500 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                  <span>Air 9.5kHz</span>
                  <span className="text-emerald-400">{airDb > 0 ? `+${airDb}` : airDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={airDb}
                  onChange={(e) => {
                    setActiveEq('custom');
                    setAirDb(Number(e.target.value));
                  }}
                  className="w-full h-1 bg-white/[0.1] rounded accent-emerald-500 cursor-pointer"
                />
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-wrap items-center justify-end gap-2">
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Sliders className="w-3 h-3 text-emerald-400" />
              </span>
              {(['flat', 'bass', 'vocal', '8d'] as const).map((eq) => (
                <button
                  key={eq}
                  type="button"
                  onClick={() => applyEqPreset(eq)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    activeEq === eq
                      ? 'bg-emerald-600 text-white'
                      : 'bg-[#111927] text-slate-400 hover:text-white border border-white/[0.06]'
                  }`}
                >
                  {eq === 'bass' ? 'Sub Bass' : eq === '8d' ? '8D Orbit' : eq === 'vocal' ? 'Vocal' : 'Flat'}
                </button>
              ))}

              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
                title="Playback Speed / Tempo"
                className="h-7 px-2 rounded bg-[#05080F] border border-white/[0.09] text-[11px] font-mono text-slate-200 focus:outline-none"
              >
                <option value={0.8}>0.8x Slowed</option>
                <option value={1}>1.0x Normal</option>
                <option value={1.15}>1.15x Boost</option>
                <option value={1.25}>1.25x Fast</option>
              </select>

              <button
                type="button"
                onClick={() => setPreservePitch(!preservePitch)}
                className={`h-7 px-2 rounded text-[11px] font-medium border cursor-pointer ${
                  preservePitch
                    ? 'bg-[#111927] border-white/[0.08] text-slate-300'
                    : 'bg-sky-500/20 border-sky-500/35 text-sky-300'
                }`}
                title="Toggle tape pitch shift when speed changes"
              >
                {preservePitch ? 'Lock Pitch' : 'Tape Pitch'}
              </button>

              <div className="flex items-center gap-1">
                <Clock className="w-3 h-3 text-slate-400" />
                <select
                  value={sleepMinutes}
                  onChange={(e) => handleSetSleepTimer(Number(e.target.value))}
                  title="Sleep Timer"
                  className="h-7 px-2 rounded bg-[#05080F] border border-white/[0.09] text-[11px] font-mono text-slate-200 focus:outline-none"
                >
                  <option value={0}>Timer Off</option>
                  <option value={15}>15m</option>
                  <option value={30}>30m</option>
                  <option value={60}>60m</option>
                </select>
                {sleepRemainingSec > 0 && (
                  <span className="text-[11px] font-mono text-emerald-400">
                    {formatSeconds(sleepRemainingSec)}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Lyrics Reader Panel */}
      {lyricsTrack && (
        <section className="p-5 rounded-xl spatial-surface space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Lyrics · {lyricsTrack.title}
              </h3>
              <p className="text-xs text-slate-400">{lyricsTrack.artist}</p>
            </div>
            <button
              type="button"
              onClick={() => setLyricsTrack(null)}
              className="p-1.5 rounded-lg bg-[#111927] text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {lyricsLoading ? (
            <p className="text-xs text-slate-400 py-4">Fetching synchronized lyrics...</p>
          ) : lyricsText ? (
            <pre className="text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-72 overflow-y-auto bg-[#05080F] p-4 rounded-lg border border-white/[0.06]">
              {lyricsText}
            </pre>
          ) : (
            <p className="text-xs text-slate-400 py-2">{lyricsMessage}</p>
          )}
        </section>
      )}

      {/* Up-Next Queue Panel */}
      {showQueue && queue.length > 0 && (
        <section className="p-5 rounded-xl spatial-surface space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Up-Next Playback Queue ({queue.length})</h3>
            <button
              type="button"
              onClick={() => setShowQueue(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Hide
            </button>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-60 overflow-y-auto">
            {queue.slice(0, 20).map((item, idx) => {
              const active = currentTrack?.id === item.id;
              return (
                <div key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => handlePlayTrack(item)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer flex-1"
                  >
                    <span className="font-mono text-slate-500 w-5">{idx + 1}.</span>
                    <span className={`truncate font-medium ${active ? 'text-emerald-400' : 'text-slate-200'}`}>
                      {item.title}
                    </span>
                    <span className="text-slate-500 truncate hidden sm:inline">· {item.artist}</span>
                  </button>
                  <span className="font-mono text-slate-500 shrink-0">
                    {formatSeconds(item.durationSec)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tracks Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Disc className="w-4 h-4 text-emerald-400" />
            <span>
              {filterMode === 'favorites'
                ? `Saved Favorites (${displayedTracks.length})`
                : `Catalogue Results (${displayedTracks.length})`}
            </span>
          </h2>
          <span className="text-xs text-slate-400 font-mono">
            {fullTracksCount} Full Masters · {Math.max(0, tracks.length - fullTracksCount)} Previews
          </span>
        </div>

        {searching ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Searching global music libraries...</p>
          </div>
        ) : displayedTracks.length === 0 ? (
          <div className="py-16 text-center rounded-xl spatial-surface text-xs text-slate-400">
            {filterMode === 'favorites'
              ? 'No saved favorite tracks yet. Click the heart icon on any track to save it.'
              : 'No music found matching your search. Try another artist or switch filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {displayedTracks.map((track) => {
              const isThisPlaying = currentTrack?.id === track.id && isPlaying;
              const isFav = favorites.some((f) => f.id === track.id);
              return (
                <div
                  key={track.id}
                  className={`group rounded-xl spatial-surface p-4 space-y-3 flex flex-col justify-between ${
                    isThisPlaying ? 'border-emerald-500/50' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="relative aspect-square rounded-lg overflow-hidden bg-[#05080F] border border-white/[0.06]">
                      <img
                        src={track.coverUrl || FALLBACK_COVER}
                        alt={track.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_COVER;
                        }}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                      <button
                        type="button"
                        onClick={() => handlePlayTrack(track)}
                        className={`absolute inset-0 m-auto w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xl ${
                          isThisPlaying
                            ? 'bg-emerald-500 text-white scale-100'
                            : 'bg-black/75 hover:bg-emerald-600 text-white opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                        }`}
                      >
                        {isThisPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleFavorite(track)}
                        title={isFav ? 'Remove from Favorites' : 'Save to Favorites'}
                        className={`absolute top-2 right-2 p-1.5 rounded border transition-colors cursor-pointer ${
                          isFav
                            ? 'bg-emerald-600 text-white border-emerald-400/50'
                            : 'bg-black/75 text-slate-300 hover:text-white border-white/[0.1]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${isFav ? 'fill-white' : ''}`} />
                      </button>
                    </div>

                    <div>
                      <h3 className="font-semibold text-white text-sm line-clamp-1" title={track.title}>
                        {track.title}
                      </h3>
                      <p className="text-xs text-slate-400 line-clamp-1 mt-0.5" title={track.artist}>
                        {track.artist}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono line-clamp-1 mt-1">
                        {track.isFullTrack ? `Full Master · ${formatSeconds(track.durationSec)}` : '30s Preview'} · {track.genre}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handlePlayTrack(track)}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isThisPlaying
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-[#111927] hover:bg-[#172235] text-slate-200'
                      }`}
                    >
                      {isThisPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{isThisPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleFetchLyrics(track)}
                        title="View Song Lyrics"
                        className="h-8 w-8 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddToQueue(track)}
                        title="Add to Up-Next Queue"
                        className="h-8 w-8 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <ListMusic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDirectDownload(track)}
                        disabled={downloadingId === track.id}
                        title="Download MP3 directly"
                        className="h-8 px-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>MP3</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendToWhatsApp(track)}
                        title="Send song to WhatsApp chat"
                        className="h-8 w-8 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Bottom Music Player Dock */}
      {currentTrack && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-[#070B12]/95 backdrop-blur-xl border-t border-emerald-500/25 px-4 md:px-8 py-3 shadow-2xl">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 md:w-1/4">
              <img
                src={currentTrack.coverUrl || FALLBACK_COVER}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = FALLBACK_COVER;
                }}
                className="w-11 h-11 rounded-lg object-cover border border-white/[0.1] shrink-0"
              />
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-white truncate">{currentTrack.title}</h4>
                <p className="text-xs text-slate-400 truncate">{currentTrack.artist}</p>
              </div>
            </div>

            <div className="flex-1 max-w-2xl flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsShuffle(!isShuffle)}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isShuffle ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Shuffle"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handlePrevTrack}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
                  title="Previous track"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handlePlayTrack(currentTrack)}
                  className="w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleNextTrack}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white cursor-pointer"
                  title="Next track"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsLooping(!isLooping)}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    isLooping ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                  }`}
                  title="Repeat track"
                >
                  <Repeat className="w-4 h-4" />
                </button>
              </div>

              <div className="w-full flex items-center gap-2.5 text-[11px] font-mono text-slate-400">
                <span>{formatSeconds(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={currentTime}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  className="flex-1 h-1 bg-white/[0.1] rounded-lg accent-emerald-500 cursor-pointer"
                />
                <span>{formatSeconds(duration)}</span>
              </div>
            </div>

            <div className="hidden md:flex items-center justify-end gap-3 md:w-1/4">
              <button
                type="button"
                onClick={() => setIsMuted(!isMuted)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="w-24 h-1 bg-white/[0.1] rounded-lg accent-emerald-500 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => void handleDirectDownload(currentTrack)}
                className="h-7 px-2 rounded bg-emerald-600/20 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                title="Download current track MP3"
              >
                MP3
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
