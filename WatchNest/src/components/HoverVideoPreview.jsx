import React, { useEffect, useRef, useState } from 'react';
import { getHoverPreviewVideoUrl } from '../utils/media';

const formatTime = (seconds = 0) => {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function HoverVideoPreview({
  thumbnailUrl,
  videoUrl,
  alt = '',
  duration = 0,
  badgeClassName = 'bottom-2 right-2 text-[11px]',
  imgClassName = 'w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300',
  resumeRatio = 0,
  children = null,
}) {
  const intentTimerRef = useRef(null);
  const videoRef = useRef(null);
  const hoveringRef = useRef(false);
  const [shouldMount, setShouldMount] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [useRawFallback, setUseRawFallback] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  const previewSrc = useRawFallback ? videoUrl : getHoverPreviewVideoUrl(videoUrl);

  const stopPreview = () => {
    hoveringRef.current = false;
    if (intentTimerRef.current) {
      window.clearTimeout(intentTimerRef.current);
      intentTimerRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
    }
    setShouldMount(false);
    setIsPlaying(false);
    setProgress(0);
    setElapsed(0);
  };

  useEffect(() => {
    return () => {
      if (intentTimerRef.current) {
        window.clearTimeout(intentTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!shouldMount || !videoRef.current || !previewSrc) return;
    const videoEl = videoRef.current;
    videoEl.muted = true;
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }
  }, [shouldMount, previewSrc]);

  const handlePointerEnter = (e) => {
    if (e.pointerType !== 'mouse' || !videoUrl || prefersReducedMotion()) return;
    hoveringRef.current = true;
    setUseRawFallback(false);
    if (intentTimerRef.current) {
      window.clearTimeout(intentTimerRef.current);
    }
    intentTimerRef.current = window.setTimeout(() => {
      if (hoveringRef.current) {
        setShouldMount(true);
      }
    }, 250);
  };

  const handleTimeUpdate = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const total = videoEl.duration || Number(duration) || 0;
    const current = videoEl.currentTime || 0;
    setElapsed(current);
    setProgress(total > 0 ? Math.min(1, Math.max(0, current / total)) : 0);
  };

  const handleError = () => {
    if (!useRawFallback && videoUrl && previewSrc !== videoUrl) {
      setUseRawFallback(true);
      setIsPlaying(false);
      return;
    }
    stopPreview();
  };

  const badgeLabel = isPlaying
    ? formatTime(elapsed)
    : Number(duration) > 0
      ? formatTime(duration)
      : '';

  return (
    <div
      onPointerEnter={handlePointerEnter}
      onPointerLeave={stopPreview}
      onClick={stopPreview}
      className="relative w-full h-full aspect-video bg-black overflow-hidden"
    >
      <img src={thumbnailUrl || '/placeholder.png'} alt={alt} className={imgClassName} />
      {shouldMount && previewSrc && (
        <video
          ref={videoRef}
          src={previewSrc}
          muted
          playsInline
          loop
          preload="none"
          onPlaying={() => setIsPlaying(true)}
          onTimeUpdate={handleTimeUpdate}
          onError={handleError}
          className={`pointer-events-none absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-200 ${
            isPlaying ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
      {resumeRatio > 0 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 inset-x-0 h-[3px] bg-white/25 transition-opacity duration-200 ${
            isPlaying ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div
            className="h-full w-full bg-gradient-to-r from-[#FF2E54] to-[#FF7A45] shadow-[0_0_8px_rgba(255,46,84,0.65)] origin-left"
            style={{ transform: `scaleX(${Math.min(1, Math.max(0, resumeRatio))})` }}
          />
        </div>
      )}
      {shouldMount && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-0 inset-x-0 h-[2.5px] bg-white/15 transition-opacity duration-200 ${
            isPlaying ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className="h-full w-full bg-[#00F0FF] origin-left transition-transform duration-150"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      )}
      {badgeLabel && (
        <span
          className={`pointer-events-none absolute px-1.5 py-0.5 font-mono font-medium tabular-nums rounded bg-black/80 text-white border border-white/10 ${badgeClassName}`}
        >
          {badgeLabel}
        </span>
      )}
      {children}
    </div>
  );
}
