import React, { useEffect, useId, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { buildSmoothSvgPath, clampBucket } from '../utils/heatmap'

const formatPeakTimestamp = (secondsInput = 0) => {
  const safe = Math.max(0, Math.round(Number(secondsInput) || 0))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = String(safe % 60).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${secs}`
  }
  return `${mins}:${secs}`
}

export default function MostReplayedHeatmap({
  containerRef,
  heatmapData,
  duration = 0,
  active = true,
}) {
  const [progressEl, setProgressEl] = useState(null)
  const [isVisible, setIsVisible] = useState(false)
  const [hoverBucket, setHoverBucket] = useState(null)
  const [hoverPercent, setHoverPercent] = useState(50)
  const [observedDuration, setObservedDuration] = useState(0)
  const gradientId = useId()

  const hasData = Boolean(active && heatmapData?.hasData && Array.isArray(heatmapData?.buckets))

  const { areaPath, strokePath } = useMemo(() => {
    if (!hasData) return { areaPath: '', strokePath: '' }
    return buildSmoothSvgPath(heatmapData.buckets, 1000, 38)
  }, [hasData, heatmapData])

  useEffect(() => {
    if (!hasData) {
      setProgressEl(null)
      setIsVisible(false)
      setHoverBucket(null)
      setObservedDuration(0)
      return undefined
    }

    const wrapper = containerRef?.current
    if (!wrapper) return undefined

    let currentProgress = null
    let currentControls = null
    let currentVideo = null

    const syncDuration = () => {
      if (!currentVideo) return
      const nextDuration = Number(currentVideo.duration)
      if (Number.isFinite(nextDuration) && nextDuration > 0) {
        setObservedDuration(nextDuration)
      }
    }

    const handleControlsEnter = () => setIsVisible(true)
    const handleControlsLeave = () => {
      setIsVisible(false)
      setHoverBucket(null)
    }

    const handleProgressMove = (e) => {
      if (!currentProgress) return
      const rect = currentProgress.getBoundingClientRect()
      if (!rect.width) return
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
      setIsVisible(true)
      setHoverPercent(ratio * 100)
      setHoverBucket(clampBucket(Math.floor(ratio * 100)))
    }

    const handleProgressLeave = () => {
      setHoverBucket(null)
    }

    const detach = () => {
      if (currentControls) {
        currentControls.removeEventListener('pointerenter', handleControlsEnter)
        currentControls.removeEventListener('pointerleave', handleControlsLeave)
      }
      if (currentProgress) {
        currentProgress.removeEventListener('pointermove', handleProgressMove)
        currentProgress.removeEventListener('pointerleave', handleProgressLeave)
      }
      if (currentVideo) {
        currentVideo.removeEventListener('loadedmetadata', syncDuration)
        currentVideo.removeEventListener('durationchange', syncDuration)
      }
      currentControls = null
      currentProgress = null
      currentVideo = null
    }

    const attach = () => {
      const nextProgress = wrapper.querySelector('.plyr__progress')
      const nextControls = wrapper.querySelector('.plyr__controls')
      const nextVideo = wrapper.querySelector('video')
      if (
        nextProgress === currentProgress &&
        nextControls === currentControls &&
        nextVideo === currentVideo
      ) {
        return
      }
      detach()
      currentProgress = nextProgress
      currentControls = nextControls
      currentVideo = nextVideo
      setProgressEl(nextProgress || null)

      if (currentControls) {
        currentControls.addEventListener('pointerenter', handleControlsEnter, { passive: true })
        currentControls.addEventListener('pointerleave', handleControlsLeave, { passive: true })
      }
      if (currentProgress) {
        currentProgress.addEventListener('pointermove', handleProgressMove, { passive: true })
        currentProgress.addEventListener('pointerleave', handleProgressLeave, { passive: true })
      }
      if (currentVideo) {
        currentVideo.addEventListener('loadedmetadata', syncDuration)
        currentVideo.addEventListener('durationchange', syncDuration)
        syncDuration()
      }
    }

    attach()
    const observer =
      typeof window !== 'undefined' && typeof window.MutationObserver !== 'undefined'
        ? new window.MutationObserver(() => attach())
        : null
    observer?.observe(wrapper, { childList: true, subtree: true })

    return () => {
      observer?.disconnect()
      detach()
      setProgressEl(null)
      setIsVisible(false)
      setHoverBucket(null)
    }
  }, [containerRef, hasData])

  if (!hasData || !progressEl || !areaPath) return null

  const peakBucket = Number(heatmapData?.peakBucket ?? -1)
  const peakRatio = Number.isFinite(Number(heatmapData?.peakRatio))
    ? Number(heatmapData.peakRatio)
    : peakBucket >= 0
      ? peakBucket / 99
      : 0
  const effectiveDuration = Number(duration) > 0 ? Number(duration) : observedDuration
  const peakTimestamp =
    effectiveDuration > 0 ? formatPeakTimestamp(Math.round(peakRatio * effectiveDuration)) : ''
  const showPeakPill =
    isVisible && hoverBucket !== null && peakBucket >= 0 && Math.abs(hoverBucket - peakBucket) <= 6
  const clampedLeft = Math.max(14, Math.min(86, hoverPercent))

  return createPortal(
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute left-0 right-0 bottom-full h-[38px] z-[1] origin-bottom transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none motion-reduce:scale-y-100 ${
        isVisible ? 'opacity-100 scale-y-100' : 'opacity-0 scale-y-0'
      }`}
    >
      {showPeakPill && (
        <div
          className="pointer-events-none absolute bottom-full mb-1.5 flex items-center gap-1.5 bg-black/75 backdrop-blur-sm text-white text-[11px] font-medium px-2.5 py-1 rounded-md shadow-lg border border-white/10 whitespace-nowrap"
          style={{ left: `${clampedLeft}%`, transform: 'translateX(-50%)' }}
        >
          {peakTimestamp && <span className="tabular-nums text-white/95">{peakTimestamp}</span>}
          <span>Most replayed</span>
        </div>
      )}
      <svg
        viewBox="0 0 1000 38"
        preserveAspectRatio="none"
        className="w-full h-full block overflow-visible"
        style={{ filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.45))' }}
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.42)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.14)" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={strokePath}
          fill="none"
          stroke="rgba(255, 255, 255, 0.90)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>,
    progressEl
  )
}
