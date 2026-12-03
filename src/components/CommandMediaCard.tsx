import { useEffect, useRef, useState } from 'react';
import { Download, Music, Pause, Play, Volume2 } from 'lucide-react';
import type { CommandMediaAttachment } from '../types';

function formatTrackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function CommandMediaCard({ media }: { media: CommandMediaAttachment }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(media.durationSec || 0);
  const [coverFailed, setCoverFailed] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  useEffect(() => {
    setIsPlaying(false);
    setHasStarted(false);
    setCurrentTime(0);
    setDuration(media.durationSec || 0);
    setCoverFailed(false);
    setAudioError(null);

    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
      el.load();
    }
  }, [media.url, media.durationSec]);

  if (media.type === 'image') {
    return (
      <div className="mt-3 rounded-xl overflow-hidden border border-white/[0.08] bg-[#0B1019] p-3 space-y-2">
        <img
          src={media.url}
          alt={media.title || 'Generated image'}
          className="max-h-72 rounded-lg object-contain mx-auto"
        />
        {media.title && (
          <p className="text-xs text-slate-300 text-center">{media.title}</p>
        )}
      </div>
    );
  }

  const togglePlayPause = async () => {
    const el = audioRef.current;
    if (!el) return;
    setAudioError(null);
    try {
      if (el.paused) {
        await el.play();
        setIsPlaying(true);
        setHasStarted(true);
      } else {
        el.pause();
        setIsPlaying(false);
      }
    } catch {
      setAudioError('Playback was blocked or stream failed to load.');
      setIsPlaying(false);
    }
  };

  const handleSeek = (nextSec: number) => {
    const el = audioRef.current;
    if (!el || !Number.isFinite(nextSec)) return;
    el.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const activeDuration = duration > 0 ? duration : media.durationSec || 0;
  const playActionLabel = isPlaying
    ? 'Pause'
    : hasStarted && currentTime > 0.5
      ? 'Continue'
      : 'Play Song';

  return (
    <div className="mt-3 rounded-xl border border-emerald-500/25 bg-gradient-to-br from-[#0F1724] via-[#0B1019] to-[#090D14] p-4">
      <audio
        ref={audioRef}
        src={media.url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => {
          setIsPlaying(true);
          setHasStarted(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setHasStarted(false);
          setCurrentTime(0);
        }}
        onError={() => {
          setAudioError('Audio stream unavailable.');
          setIsPlaying(false);
        }}
      />

      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
        {/* Artwork with centered interactive Play / Pause button */}
        <div className="relative w-24 h-24 rounded-xl overflow-hidden border border-white/[0.1] bg-[#131B29] shrink-0 group">
          {media.coverUrl && !coverFailed ? (
            <img
              src={media.coverUrl}
              alt={media.title || 'Track artwork'}
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-emerald-400">
              <Music className="w-8 h-8" />
            </div>
          )}
          <button
            type="button"
            onClick={() => void togglePlayPause()}
            aria-label={playActionLabel}
            className="absolute inset-0 bg-black/45 hover:bg-black/55 flex items-center justify-center transition-colors cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </span>
          </button>
        </div>

        {/* Metadata, Seek Bar & Primary Play/Pause/Continue + Download Controls */}
        <div className="flex-1 min-w-0 w-full space-y-2.5">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-white truncate">
              {media.title || 'Resolved Audio Track'}
            </h4>
            <p className="text-xs text-slate-400 truncate mt-0.5">
              {media.artist || 'Unknown Artist'}
              {media.album ? ` · ${media.album}` : ''}
              {' · '}
              <span className="text-emerald-400">
                {media.isFullTrack ? 'Full Song MP3' : '30s Catalog Preview'}
              </span>
              {media.source ? ` · ${media.source}` : ''}
            </p>
          </div>

          {/* Seekable Progress Slider */}
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9">
              {formatTrackTime(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Audio seek position"
              min={0}
              max={activeDuration > 0 ? activeDuration : 100}
              step={0.5}
              value={Math.min(currentTime, activeDuration > 0 ? activeDuration : 100)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="flex-1 accent-emerald-500 h-1.5 bg-white/[0.1] rounded-lg cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-slate-400 w-9 text-right">
              {formatTrackTime(activeDuration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void togglePlayPause()}
              className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{playActionLabel}</span>
                </>
              )}
            </button>

            {media.downloadUrl && (
              <a
                href={media.downloadUrl}
                download
                className="h-10 px-4 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-slate-200 text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Download MP3</span>
              </a>
            )}

            <span className="text-[11px] font-mono text-slate-500 inline-flex items-center gap-1 ml-auto">
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isPlaying ? 'Playing' : hasStarted ? 'Paused' : 'Ready'}</span>
            </span>
          </div>

          {audioError && (
            <p className="text-xs text-red-400">{audioError}</p>
          )}
        </div>
      </div>
    </div>
  );
}
