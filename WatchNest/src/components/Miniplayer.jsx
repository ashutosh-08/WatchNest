import React, { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useMiniplayer } from '../context/MiniplayerContext'
import { clearWatchProgress, saveWatchProgress } from '../utils/watchProgress'
import { formatSecondsToTimestamp } from '../utils/timestamps'

const exitPipIfActive = (videoEl) => {
  if (
    typeof window !== 'undefined' &&
    videoEl &&
    window.document.pictureInPictureElement === videoEl &&
    typeof window.document.exitPictureInPicture === 'function'
  ) {
    window.document.exitPictureInPicture().catch(() => {})
  }
}

export default function Miniplayer() {
  const { pathname } = useLocation()
  const { activeVideo, closeMiniplayer, expandMiniplayer, updateProgress } = useMiniplayer()
  const videoRef = useRef(null)
  const lastSavedAtRef = useRef(0)
  const appliedSeedRef = useRef(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const shouldRender = Boolean(activeVideo && !pathname.startsWith('/watch/'))
  const pipSupported =
    typeof window !== 'undefined' && Boolean(window.document.pictureInPictureEnabled)

  useEffect(() => {
    appliedSeedRef.current = null
    lastSavedAtRef.current = 0
    if (!activeVideo) return
    setIsPlaying(Boolean(activeVideo.isPlaying))
    setIsMuted(Boolean(activeVideo.muted))
    setCurrentTime(Number(activeVideo.currentTime) || 0)
    setDuration(0)
  }, [activeVideo])

  useEffect(() => {
    const videoEl = videoRef.current
    if (!shouldRender || !videoEl || !activeVideo) return undefined

    const persistProgress = (force = false) => {
      const cur = Number(videoEl.currentTime) || 0
      const dur = Number(videoEl.duration) || 0
      if (!Number.isFinite(dur) || dur <= 0) return
      if (videoEl.ended || cur / dur >= 0.95) {
        clearWatchProgress(activeVideo.videoId)
        return
      }
      const now = Date.now()
      if (!force && now - lastSavedAtRef.current < 2000) return
      lastSavedAtRef.current = now
      saveWatchProgress(activeVideo.videoId, cur, dur)
    }

    const applyInitialState = () => {
      if (appliedSeedRef.current === activeVideo.videoId) return
      const dur = Number(videoEl.duration)
      if (videoEl.readyState < 1 || !Number.isFinite(dur) || dur <= 0) return
      appliedSeedRef.current = activeVideo.videoId
      setDuration(dur)
      try {
        videoEl.volume = activeVideo.volume
        videoEl.muted = activeVideo.muted
        videoEl.playbackRate = activeVideo.playbackRate || 1
        const startAt = Math.max(0, Math.min(dur - 0.1, Number(activeVideo.currentTime) || 0))
        if (startAt > 0) videoEl.currentTime = startAt
        setCurrentTime(startAt)
        setIsMuted(Boolean(videoEl.muted))
      } catch {
        void 0
      }
      if (activeVideo.isPlaying) {
        videoEl.play().catch(() => {
          setIsPlaying(false)
        })
      }
    }

    const handleTimeUpdate = () => {
      const cur = Number(videoEl.currentTime) || 0
      setCurrentTime(cur)
      updateProgress(cur, !videoEl.paused)
      persistProgress(false)
    }

    const handlePlay = () => {
      setIsPlaying(true)
      updateProgress(videoEl.currentTime, true)
    }

    const handlePause = () => {
      setIsPlaying(false)
      updateProgress(videoEl.currentTime, false)
      persistProgress(true)
    }

    const handleSeeked = () => {
      const cur = Number(videoEl.currentTime) || 0
      setCurrentTime(cur)
      updateProgress(cur, !videoEl.paused)
      persistProgress(true)
    }

    const handleVolumeChange = () => {
      setIsMuted(Boolean(videoEl.muted || videoEl.volume === 0))
    }

    const handleDurationChange = () => {
      const dur = Number(videoEl.duration)
      if (Number.isFinite(dur) && dur > 0) setDuration(dur)
    }

    videoEl.addEventListener('loadedmetadata', applyInitialState)
    videoEl.addEventListener('timeupdate', handleTimeUpdate)
    videoEl.addEventListener('play', handlePlay)
    videoEl.addEventListener('pause', handlePause)
    videoEl.addEventListener('seeked', handleSeeked)
    videoEl.addEventListener('volumechange', handleVolumeChange)
    videoEl.addEventListener('durationchange', handleDurationChange)

    if (videoEl.readyState >= 1) {
      applyInitialState()
    }

    return () => {
      persistProgress(true)
      exitPipIfActive(videoEl)
      videoEl.removeEventListener('loadedmetadata', applyInitialState)
      videoEl.removeEventListener('timeupdate', handleTimeUpdate)
      videoEl.removeEventListener('play', handlePlay)
      videoEl.removeEventListener('pause', handlePause)
      videoEl.removeEventListener('seeked', handleSeeked)
      videoEl.removeEventListener('volumechange', handleVolumeChange)
      videoEl.removeEventListener('durationchange', handleDurationChange)
    }
  }, [shouldRender, activeVideo, updateProgress])

  const handleTogglePlay = (e) => {
    e.stopPropagation()
    const videoEl = videoRef.current
    if (!videoEl) return
    if (videoEl.paused) {
      videoEl.play().catch(() => {})
    } else {
      videoEl.pause()
    }
  }

  const handleToggleMute = (e) => {
    e.stopPropagation()
    const videoEl = videoRef.current
    if (!videoEl) return
    videoEl.muted = !videoEl.muted
    setIsMuted(Boolean(videoEl.muted))
  }

  const handleTogglePip = (e) => {
    e.stopPropagation()
    const videoEl = videoRef.current
    if (!videoEl) return
    if (window.document.pictureInPictureElement === videoEl) {
      window.document.exitPictureInPicture().catch(() => {})
    } else if (typeof videoEl.requestPictureInPicture === 'function') {
      videoEl.requestPictureInPicture().catch(() => {})
    }
  }

  const handleExpand = () => {
    const videoEl = videoRef.current
    const snapshot = {
      videoId: activeVideo.videoId,
      currentTime: Number(videoEl?.currentTime ?? currentTime) || 0,
      isPlaying: videoEl ? !videoEl.paused : isPlaying,
    }
    exitPipIfActive(videoEl)
    if (videoEl && !videoEl.paused) {
      videoEl.pause()
    }
    expandMiniplayer(snapshot)
  }

  const handleClose = (e) => {
    e.stopPropagation()
    const videoEl = videoRef.current
    if (videoEl) {
      const cur = Number(videoEl.currentTime) || 0
      const dur = Number(videoEl.duration) || 0
      if (Number.isFinite(dur) && dur > 0) {
        if (videoEl.ended || cur / dur >= 0.95) {
          clearWatchProgress(activeVideo.videoId)
        } else {
          saveWatchProgress(activeVideo.videoId, cur, dur)
        }
      }
      exitPipIfActive(videoEl)
      videoEl.pause()
    }
    closeMiniplayer()
  }

  const handleSeekBar = (e) => {
    e.stopPropagation()
    const videoEl = videoRef.current
    if (!videoEl || !duration) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (!rect.width) return
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    videoEl.currentTime = ratio * duration
    setCurrentTime(ratio * duration)
  }

  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0

  return (
    <AnimatePresence>
      {shouldRender && (
        <motion.div
          key={activeVideo.videoId}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="fixed bottom-4 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[380px] z-50 rounded-2xl bg-[#12161C]/95 border border-white/10 backdrop-blur-md shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden"
        >
          <div className="group relative aspect-video w-full bg-black overflow-hidden">
            <video
              ref={videoRef}
              src={activeVideo.videoUrl}
              poster={activeVideo.thumbnail || undefined}
              playsInline
              onClick={handleTogglePlay}
              className="w-full h-full object-contain cursor-pointer"
            />

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/55 opacity-0 group-hover:opacity-100 transition-opacity duration-150" />

            <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              {pipSupported && (
                <button
                  type="button"
                  onClick={handleTogglePip}
                  title="Picture in Picture"
                  aria-label="Picture in Picture"
                  className="h-7 w-7 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-white/90 hover:text-[#00F0FF] transition"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <rect x="3" y="5" width="18" height="14" rx="2" strokeWidth={1.8} />
                    <rect x="12" y="11" width="7" height="5" rx="1" fill="currentColor" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                onClick={handleExpand}
                title="Expand to Watch page"
                aria-label="Expand to Watch page"
                className="h-7 w-7 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-white/90 hover:text-[#00F0FF] transition"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={handleClose}
                title="Close miniplayer"
                aria-label="Close miniplayer"
                className="h-7 w-7 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-white/90 hover:text-[#FF7A45] transition"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="absolute bottom-3 left-2.5 right-2.5 flex items-center justify-between gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="h-7 w-7 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-white transition"
                >
                  {isPlaying ? (
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="h-7 w-7 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 flex items-center justify-center text-white transition"
                >
                  {isMuted ? (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6" />
                    </svg>
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 010 7.07" />
                    </svg>
                  )}
                </button>
              </div>
              <span className="px-2 py-0.5 rounded bg-black/75 font-mono text-[10px] tabular-nums text-white/90">
                {formatSecondsToTimestamp(currentTime)}
                {duration > 0 ? ` / ${formatSecondsToTimestamp(duration)}` : ''}
              </span>
            </div>

            <div
              onClick={handleSeekBar}
              role="slider"
              aria-label="Seek video"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              className="absolute bottom-0 inset-x-0 h-[4px] bg-white/20 cursor-pointer"
            >
              <div
                className="h-full w-full bg-[#39FF14] origin-left"
                style={{ transform: `scaleX(${progressRatio})` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleExpand}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/[0.04] transition-colors"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{activeVideo.title}</p>
              {activeVideo.channelName && (
                <p className="text-[11px] text-white/55 truncate mt-0.5">
                  {activeVideo.channelName}
                </p>
              )}
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00F0FF] shrink-0">
              Expand
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
