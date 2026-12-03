import { useState, useEffect, useRef, type FormEvent } from 'react';
import {
  Film,
  Play,
  Download,
  Search,
  Clapperboard,
  Star,
  FastForward,
  Moon,
  Sun,
  Share2,
  Check,
  Music,
  Bookmark,
  PictureInPicture2,
  Maximize2,
  Info,
  Camera,
  Repeat,
  Flag,
  X,
} from 'lucide-react';

interface MovieItem {
  id: string;
  imdbId?: string;
  title: string;
  year?: string;
  rating?: string;
  genre: string;
  director?: string;
  cast?: string;
  posterUrl: string;
  synopsis: string;
  videoUrl: string;
  downloadUrl: string;
  quality?: string;
  runtime?: string;
  isFullFeature?: boolean;
  awards?: string;
  country?: string;
}

interface SceneBookmark {
  id: string;
  movieId: string;
  timeSec: number;
  label: string;
}

interface MovieStudioTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

const FALLBACK_POSTER = '/src/assets/images/cinema_scifi_poster.jpg';
const WATCHLIST_STORAGE_KEY = 'marisel_movie_watchlist_v1';
const BOOKMARKS_STORAGE_KEY = 'marisel_movie_bookmarks_v1';

const CINEMA_CATEGORIES = [
  { label: 'Featured', query: '' },
  { label: 'Sci-Fi', query: 'sci-fi' },
  { label: 'Space', query: 'space' },
  { label: 'Horror', query: 'nosferatu' },
  { label: 'Animation', query: 'bunny' },
  { label: 'Action', query: 'action' },
  { label: 'Thriller', query: 'thriller' },
];

type GradingPreset = 'natural' | 'imax' | 'anamorphic' | 'noir' | 'nightvision';

const GRADING_FILTERS: Record<GradingPreset, { label: string; css: string }> = {
  natural: { label: 'Natural', css: 'none' },
  imax: { label: 'IMAX Contrast', css: 'contrast(1.18) saturate(1.16) brightness(1.03)' },
  anamorphic: { label: 'Anamorphic', css: 'contrast(1.12) saturate(0.92) hue-rotate(-8deg)' },
  noir: { label: 'Silver Noir', css: 'grayscale(1) contrast(1.32) brightness(1.02)' },
  nightvision: { label: 'Night Optic', css: 'sepia(1) hue-rotate(85deg) saturate(1.8) contrast(1.15)' },
};

export function MovieStudioTab({ apiFetch }: MovieStudioTabProps) {
  const [query, setQuery] = useState('');
  const [movies, setMovies] = useState<MovieItem[]>([]);
  const [watchlist, setWatchlist] = useState<MovieItem[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as MovieItem[]) : [];
    } catch {
      return [];
    }
  });
  const [bookmarks, setBookmarks] = useState<SceneBookmark[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SceneBookmark[]) : [];
    } catch {
      return [];
    }
  });

  const [viewMode, setViewMode] = useState<'catalog' | 'watchlist'>('catalog');
  const [loading, setLoading] = useState(false);
  const [activeMovie, setActiveMovie] = useState<MovieItem | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [downloadQuality, setDownloadQuality] = useState<'1080p' | '720p' | '480p'>('1080p');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [grading, setGrading] = useState<GradingPreset>('natural');
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    void handleSearchMovies('');
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(watchlist));
    } catch {
      // Ignore quota errors
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
    } catch {
      // Ignore quota errors
    }
  }, [bookmarks]);

  // Keyboard shortcuts when In-Web Cinema Player is active
  useEffect(() => {
    if (!activeMovie) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const vid = videoRef.current;
      if (!vid) return;

      if (e.key === ' ') {
        e.preventDefault();
        if (vid.paused) vid.play().catch(() => {});
        else vid.pause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        vid.currentTime = Math.min(vid.duration || vid.currentTime + 10, vid.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        vid.currentTime = Math.max(0, vid.currentTime - 10);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          vid.requestFullscreen?.().catch(() => {});
        }
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        vid.muted = !vid.muted;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMovie]);

  const handleVideoTimeUpdate = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (loopA !== null && loopB !== null && loopB > loopA && vid.currentTime >= loopB) {
      vid.currentTime = loopA;
    }
  };

  const handleSearchMovies = async (searchQuery: string) => {
    setLoading(true);
    setError(null);
    setViewMode('catalog');
    try {
      const res = await apiFetch<{ movies: MovieItem[] }>(
        `/api/media/search-movies?q=${encodeURIComponent(searchQuery)}`
      );
      setMovies(res.movies || []);
      if (!res.movies || res.movies.length === 0) {
        setError(`No movies found matching "${searchQuery}".`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Movie search failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFormSearch = (e: FormEvent) => {
    e.preventDefault();
    void handleSearchMovies(query.trim());
  };

  const handleOpenCinema = async (movie: MovieItem) => {
    setActiveMovie(movie);
    setPlaybackSpeed(1);
    setLoopA(null);
    setLoopB(null);
    setError(null);
    if (videoRef.current) {
      videoRef.current.src = movie.videoUrl;
      videoRef.current.play().catch(() => {});
    }
    if (movie.imdbId) {
      setDetailsLoading(true);
      try {
        const res = await apiFetch<{ details: Partial<MovieItem> | null }>(
          `/api/media/movie-details?id=${encodeURIComponent(movie.imdbId)}`
        );
        if (res.details) {
          setActiveMovie((prev) => (prev && prev.id === movie.id ? { ...prev, ...res.details } : prev));
        }
      } catch {
        // Keep base metadata silently
      } finally {
        setDetailsLoading(false);
      }
    }
  };

  const handleCloseCinema = () => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    setActiveMovie(null);
    setCinemaMode(false);
    setLoopA(null);
    setLoopB(null);
  };

  const handleCaptureFrame = () => {
    const vid = videoRef.current;
    if (!vid || !activeMovie || vid.videoWidth === 0) {
      setError('Start playback before capturing a frame snapshot.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = vid.videoWidth;
      canvas.height = vid.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.filter = GRADING_FILTERS[grading].css;
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      const cleanTitle = activeMovie.title.replace(/[^\w\s.-]/g, '_');
      a.download = `${cleanTitle}_frame_${Math.floor(vid.currentTime)}s.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setNotice(`Captured high-res cinema frame at ${formatSec(vid.currentTime)}.`);
      setTimeout(() => setNotice(null), 3000);
    } catch {
      setError('Unable to export frame from this stream.');
    }
  };

  const handleAddBookmark = () => {
    const vid = videoRef.current;
    if (!vid || !activeMovie) return;
    const t = Math.floor(vid.currentTime);
    const entry: SceneBookmark = {
      id: `${activeMovie.id}_${Date.now()}`,
      movieId: activeMovie.id,
      timeSec: t,
      label: `Scene @ ${formatSec(t)}`,
    };
    setBookmarks((prev) => [entry, ...prev]);
    setNotice(`Bookmarked ${entry.label}.`);
    setTimeout(() => setNotice(null), 2500);
  };

  const handleTogglePiP = async () => {
    const vid = videoRef.current;
    if (!vid) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (vid.requestPictureInPicture) {
        await vid.requestPictureInPicture();
      }
    } catch {
      setError('Picture-in-Picture is not supported on this browser.');
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleWatchlist = (movie: MovieItem) => {
    setWatchlist((prev) => {
      const exists = prev.some((m) => m.id === movie.id);
      if (exists) {
        setNotice(`Removed "${movie.title}" from Watchlist.`);
        setTimeout(() => setNotice(null), 2500);
        return prev.filter((m) => m.id !== movie.id);
      }
      setNotice(`Saved "${movie.title}" to Watchlist.`);
      setTimeout(() => setNotice(null), 2500);
      return [movie, ...prev];
    });
  };

  const handleDirectDownload = async (movie: MovieItem) => {
    setDownloadingId(movie.id);
    try {
      const cleanTitle = movie.title.replace(/[^\w\s.-]/g, '_');
      const filename = `${cleanTitle} (${movie.year || '2025'})_${downloadQuality}.mp4`;

      const downloadLink = document.createElement('a');
      downloadLink.href = movie.downloadUrl;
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

  const handleSendToWhatsApp = async (movie: MovieItem) => {
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/api/commands/run', {
        method: 'POST',
        body: JSON.stringify({ command: `movie ${movie.title}` }),
      });
      setNotice(`Sent "${movie.title}" dossier to connected WhatsApp bot.`);
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dispatch movie to WhatsApp.');
    }
  };

  const handleExtractAudio = (movie: MovieItem) => {
    const cleanTitle = movie.title.replace(/[^\w\s.-]/g, '_');
    const filename = `${cleanTitle}_Soundtrack.mp3`;
    let rawUrl = movie.videoUrl;
    try {
      if (movie.videoUrl.startsWith('/api/media/stream-video?url=')) {
        rawUrl = decodeURIComponent(movie.videoUrl.replace('/api/media/stream-video?url=', ''));
      }
    } catch {
      // Keep as is
    }
    const audioUrl = `/api/media/download-audio?url=${encodeURIComponent(rawUrl)}&title=${encodeURIComponent(cleanTitle)}&artist=Soundtrack`;

    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setNotice(`Extracting soundtrack MP3 for "${movie.title}".`);
    setTimeout(() => setNotice(null), 4000);
  };

  const formatSec = (s: number) => {
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  };

  const displayedMovies = viewMode === 'watchlist' ? watchlist : movies;
  const activeBookmarks = activeMovie
    ? bookmarks.filter((b) => b.movieId === activeMovie.id)
    : [];

  return (
    <div className={`space-y-6 ${cinemaMode ? 'bg-black/95 p-4 rounded-2xl transition-colors' : ''}`}>
      {/* Studio Banner */}
      <section className="spatial-surface rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
              <Clapperboard className="w-3.5 h-3.5" />
              <span>Verified Range-Proxied MP4 Feature Films · Real-Time Optical Grading & Frame Capture</span>
            </p>
            <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
              Movie & Series Cinema Studio
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Watch verified full-length films and global cinema releases in-browser with live optical color grading, A/B scene loops, frame snapshot export, IMDb dossiers, and direct MP4 downloads.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-[#05080F] p-1 rounded-lg border border-white/[0.08] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('catalog')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'catalog' ? 'bg-[#162133] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Catalog ({movies.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('watchlist')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'watchlist' ? 'bg-emerald-600/25 text-emerald-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Watchlist ({watchlist.length})</span>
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
              placeholder="Search any film, genre, or cinema title (e.g. Tears of Steel, Space, Matrix, Nosferatu)..."
              className="w-full h-11 bg-[#05080F] border border-white/[0.09] rounded-lg pl-11 pr-4 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? 'Searching...' : 'Search Cinema'}</span>
          </button>
        </form>

        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs font-medium text-slate-500 mr-1">Genres:</span>
          {CINEMA_CATEGORIES.map((cat) => (
            <button
              key={cat.label}
              type="button"
              onClick={() => {
                setQuery(cat.query);
                void handleSearchMovies(cat.query);
              }}
              className="px-3 py-1 rounded-lg text-xs font-medium bg-[#111927] hover:bg-emerald-500/10 hover:border-emerald-500/30 border border-white/[0.07] text-slate-300 hover:text-emerald-300 transition-colors cursor-pointer"
            >
              {cat.label}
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

      {/* In-Web Optical Cinema Player */}
      {activeMovie && (
        <section className="rounded-xl bg-[#05080F] border border-emerald-500/35 overflow-hidden shadow-2xl">
          <div className="p-4 bg-[#0B111C] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="px-2 py-0.5 rounded bg-emerald-600/20 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-medium shrink-0">
                {activeMovie.quality || 'HD'}
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white truncate">{activeMovie.title}</h3>
                <p className="text-xs text-slate-400 truncate font-mono">
                  {activeMovie.year} · {activeMovie.genre} · {activeMovie.runtime || 'Feature'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCaptureFrame}
                className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] text-xs font-medium text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                title="Capture PNG Frame Still"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Snapshot</span>
              </button>
              <button
                type="button"
                onClick={handleAddBookmark}
                className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] text-xs font-medium text-sky-300 flex items-center gap-1.5 cursor-pointer"
                title="Bookmark Current Scene"
              >
                <Flag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mark Scene</span>
              </button>
              <button
                type="button"
                onClick={() => void handleTogglePiP()}
                className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">PiP</span>
              </button>
              <button
                type="button"
                onClick={() => videoRef.current?.requestFullscreen?.().catch(() => {})}
                className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                title="Fullscreen (F)"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCinemaMode(!cinemaMode)}
                className={`h-9 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  cinemaMode ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-[#111927] text-slate-300 hover:text-white'
                }`}
              >
                {cinemaMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{cinemaMode ? 'Lights On' : 'Theater'}</span>
              </button>
              <button
                type="button"
                onClick={handleCloseCinema}
                className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-red-500/20 text-xs font-medium text-slate-300 hover:text-red-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <div className="relative aspect-video bg-black flex items-center justify-center">
            <video
              ref={videoRef}
              src={activeMovie.videoUrl}
              controls
              autoPlay
              onTimeUpdate={handleVideoTimeUpdate}
              style={{ filter: GRADING_FILTERS[grading].css }}
              className="w-full h-full max-h-[580px] object-contain"
            />
          </div>

          {/* Optical Grading + A/B Loop + Playback Controls */}
          <div className="p-4 bg-[#0B111C] border-t border-white/[0.08] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">Optics:</span>
                {(Object.keys(GRADING_FILTERS) as GradingPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGrading(preset)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      grading === preset ? 'bg-emerald-600 text-white' : 'bg-[#111927] text-slate-400 hover:text-white'
                    }`}
                  >
                    {GRADING_FILTERS[preset].label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 text-sky-400" />
                <button
                  type="button"
                  onClick={() => setLoopA(videoRef.current ? videoRef.current.currentTime : 0)}
                  className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                    loopA !== null ? 'bg-sky-600 text-white' : 'bg-[#111927] text-slate-300 hover:text-white'
                  }`}
                >
                  {loopA !== null ? `A: ${formatSec(loopA)}` : 'Set A'}
                </button>
                <button
                  type="button"
                  onClick={() => setLoopB(videoRef.current ? videoRef.current.currentTime : null)}
                  className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                    loopB !== null ? 'bg-sky-600 text-white' : 'bg-[#111927] text-slate-300 hover:text-white'
                  }`}
                >
                  {loopB !== null ? `B: ${formatSec(loopB)}` : 'Set B'}
                </button>
                {(loopA !== null || loopB !== null) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoopA(null);
                      setLoopB(null);
                    }}
                    className="px-2 py-1 rounded text-[11px] bg-[#111927] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear Loop
                  </button>
                )}
              </div>
            </div>

            {activeBookmarks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                <span className="text-[11px] text-slate-400">Saved Scenes:</span>
                {activeBookmarks.map((bm) => (
                  <span
                    key={bm.id}
                    className="inline-flex items-center gap-1 bg-[#111927] border border-white/[0.08] rounded px-2 py-0.5 text-[11px] font-mono text-sky-300"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          videoRef.current.currentTime = bm.timeSec;
                          videoRef.current.play().catch(() => {});
                        }
                      }}
                      className="hover:underline cursor-pointer"
                    >
                      {bm.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBookmarks((prev) => prev.filter((x) => x.id !== bm.id))}
                      className="text-slate-500 hover:text-white cursor-pointer"
                      aria-label="Remove bookmark"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-400 flex items-center gap-1 mr-1">
                  <FastForward className="w-3.5 h-3.5 text-emerald-400" />
                  Speed:
                </span>
                {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => handleSpeedChange(spd)}
                    className={`px-2 py-0.5 rounded text-xs font-mono font-medium transition-colors cursor-pointer ${
                      playbackSpeed === spd ? 'bg-emerald-600 text-white' : 'bg-[#111927] text-slate-400 hover:text-white'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
                <span className="text-[11px] text-slate-500 hidden xl:inline ml-2">
                  Space Play · ←/→ ±10s · F Fullscreen · M Mute
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={downloadQuality}
                  onChange={(e) => setDownloadQuality(e.target.value as '1080p' | '720p' | '480p')}
                  className="h-9 px-2.5 rounded-lg bg-[#05080F] border border-white/[0.1] text-xs text-slate-200 font-mono focus:outline-none"
                >
                  <option value="1080p">1080p HD</option>
                  <option value="720p">720p</option>
                  <option value="480p">480p</option>
                </select>

                <button
                  type="button"
                  onClick={() => void handleDirectDownload(activeMovie)}
                  disabled={downloadingId === activeMovie.id}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExtractAudio(activeMovie)}
                  className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Audio MP3</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSendToWhatsApp(activeMovie)}
                  className="h-9 px-3 rounded-lg bg-[#111927] hover:bg-[#172235] border border-white/[0.08] text-slate-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Send to Bot</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2 text-slate-300 leading-relaxed">
                <span className="text-slate-500 text-[11px] font-medium block mb-1">
                  Synopsis {detailsLoading ? '(Loading IMDb dossier...)' : ''}
                </span>
                {activeMovie.synopsis}
              </div>
              <div className="space-y-1.5 text-slate-400 bg-[#05080F] p-3 rounded-lg border border-white/[0.06]">
                <div><strong className="text-slate-200">Director:</strong> {activeMovie.director || 'N/A'}</div>
                <div><strong className="text-slate-200">Cast:</strong> {activeMovie.cast || 'N/A'}</div>
                <div><strong className="text-slate-200">Rating:</strong> <span className="font-mono text-amber-300">{activeMovie.rating || 'N/A'}</span></div>
                {activeMovie.awards && <div><strong className="text-slate-200">Awards:</strong> {activeMovie.awards}</div>}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Movies Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Film className="w-4 h-4 text-emerald-400" />
            <span>
              {viewMode === 'watchlist'
                ? `Saved Watchlist (${displayedMovies.length})`
                : `Cinema Catalog (${displayedMovies.length} titles)`}
            </span>
          </h2>
          <span className="text-xs text-slate-400 font-mono">Stream in Web · Direct MP4</span>
        </div>

        {loading ? (
          <div className="py-20 text-center space-y-3">
            <div className="w-8 h-8 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Verifying cinema streams and metadata...</p>
          </div>
        ) : displayedMovies.length === 0 ? (
          <div className="py-16 text-center rounded-xl spatial-surface text-xs text-slate-400">
            {viewMode === 'watchlist'
              ? 'Your watchlist is empty. Bookmark any film card to save it here.'
              : 'No movies found. Try searching another title.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {displayedMovies.map((movie) => {
              const saved = watchlist.some((w) => w.id === movie.id);
              return (
                <div
                  key={movie.id}
                  className="group rounded-xl spatial-surface p-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="relative aspect-[2/3] rounded-lg overflow-hidden bg-[#05080F] border border-white/[0.06]">
                      <img
                        src={movie.posterUrl || FALLBACK_POSTER}
                        alt={movie.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_POSTER;
                        }}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />

                      <button
                        type="button"
                        onClick={() => void handleOpenCinema(movie)}
                        className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition-all cursor-pointer shadow-2xl"
                      >
                        <Play className="w-5 h-5 ml-0.5" />
                      </button>

                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 text-[10px] font-mono font-medium text-amber-300 border border-white/[0.1] flex items-center gap-1">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                        {movie.rating || 'HD'}
                      </span>

                      <button
                        type="button"
                        onClick={() => toggleWatchlist(movie)}
                        title={saved ? 'Remove from Watchlist' : 'Save to Watchlist'}
                        className={`absolute top-2 right-2 p-1.5 rounded border transition-colors cursor-pointer ${
                          saved
                            ? 'bg-emerald-600 text-white border-emerald-400/50'
                            : 'bg-black/75 text-slate-300 hover:text-white border-white/[0.1]'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${saved ? 'fill-white' : ''}`} />
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-white text-sm line-clamp-1" title={movie.title}>
                          {movie.title}
                        </h3>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {movie.year || '2025'}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-400 font-medium mt-0.5 truncate">{movie.genre}</p>
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-1.5 leading-relaxed">
                        {movie.synopsis}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenCinema(movie)}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {movie.imdbId ? <Info className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      <span>Watch</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDirectDownload(movie)}
                        disabled={downloadingId === movie.id}
                        title="Direct MP4 Download"
                        className="h-8 px-2.5 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-200 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer border border-white/[0.07]"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span>MP4</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleSendToWhatsApp(movie)}
                        title="Send Movie Dossier to WhatsApp"
                        className="h-8 w-8 rounded-lg bg-[#111927] hover:bg-[#172235] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
