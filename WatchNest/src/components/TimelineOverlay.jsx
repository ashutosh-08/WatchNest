import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatedEmoji } from './AnimatedEmoji'

const MAX_ACTIVE_REACTIONS = 10
const MAX_REACTIONS_PER_SEC = 3

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function TimelineOverlay({
  containerRef,
  videoId,
  reactions = [],
  duration = 0,
  overlayEnabled = true,
  localBurst = null,
}) {
  const [activeReactions, setActiveReactions] = useState([])
  const [isPaused, setIsPaused] = useState(false)
  const [progressEl, setProgressEl] = useState(null)

  const firedIdsRef = useRef(new Set())
  const lastTimeRef = useRef(null)
  const reactionSpawnTimesRef = useRef([])
  const reactionsRef = useRef(reactions)
  const overlayEnabledRef = useRef(overlayEnabled)
  const seqRef = useRef(0)

  reactionsRef.current = reactions
  overlayEnabledRef.current = overlayEnabled

  const spawnReaction = useCallback((emoji, seedId = null) => {
    if (!emoji || !overlayEnabledRef.current || prefersReducedMotion()) return
    const now = Date.now()
    const recent = reactionSpawnTimesRef.current.filter((t) => now - t < 1000)
    if (recent.length >= MAX_REACTIONS_PER_SEC) {
      reactionSpawnTimesRef.current = recent
      return
    }
    recent.push(now)
    reactionSpawnTimesRef.current = recent

    const key = `r-${++seqRef.current}-${seedId || now}`
    const rightPct = 2 + Math.random() * 12
    const swayA = Math.round(Math.random() * 12 - 6)
    const swayB = Math.round(Math.random() * 14 - 7)
    setActiveReactions((prev) => {
      const next = [...prev, { key, emoji, rightPct, swayA, swayB }]
      return next.length > MAX_ACTIVE_REACTIONS
        ? next.slice(next.length - MAX_ACTIVE_REACTIONS)
        : next
    })
  }, [])

  useEffect(() => {
    if (!overlayEnabled) {
      firedIdsRef.current.clear()
      lastTimeRef.current = null
      reactionSpawnTimesRef.current = []
      setActiveReactions([])
    }
  }, [overlayEnabled])

  useEffect(() => {
    firedIdsRef.current.clear()
    lastTimeRef.current = null
    reactionSpawnTimesRef.current = []
    setActiveReactions([])
  }, [videoId])

  useEffect(() => {
    if (!localBurst) return
    if (localBurst.id) firedIdsRef.current.add(String(localBurst.id))
    if (Array.isArray(localBurst.dedupeIds)) {
      localBurst.dedupeIds.forEach((entry) => {
        if (entry) firedIdsRef.current.add(String(entry))
      })
    }
    if (localBurst.suppressSpawn || !overlayEnabledRef.current) return
    spawnReaction(localBurst.emoji, localBurst.id)
  }, [localBurst, spawnReaction])

  useEffect(() => {
    if (!overlayEnabled) {
      setProgressEl(null)
      return undefined
    }

    const wrapper = containerRef?.current
    if (!wrapper) return undefined

    let activeVideoEl = null

    const clearForSeek = () => {
      firedIdsRef.current.clear()
      lastTimeRef.current = null
      reactionSpawnTimesRef.current = []
      setActiveReactions([])
    }

    const handlePlay = () => setIsPaused(false)
    const handlePause = () => setIsPaused(true)

    const handleTimeUpdate = () => {
      if (!activeVideoEl || !overlayEnabledRef.current) return
      const currentTime = Number(activeVideoEl.currentTime)
      if (!Number.isFinite(currentTime)) return

      const prevTime = lastTimeRef.current
      if (prevTime === null) {
        lastTimeRef.current = currentTime
        return
      }

      const delta = currentTime - prevTime
      if (delta < 0 || delta > 1.5) {
        lastTimeRef.current = currentTime
        return
      }

      lastTimeRef.current = currentTime
      if (activeVideoEl.paused || activeVideoEl.ended || activeVideoEl.seeking) return

      const reactionList = reactionsRef.current
      if (Array.isArray(reactionList) && reactionList.length > 0) {
        for (const item of reactionList) {
          const ts = Number(item?.timestampSec)
          if (!Number.isFinite(ts)) continue
          if (ts > prevTime && ts <= currentTime) {
            const idKey = item?._id ? String(item._id) : ''
            if (idKey && firedIdsRef.current.has(idKey)) continue
            if (idKey) firedIdsRef.current.add(idKey)
            spawnReaction(item.emoji, idKey)
          }
        }
      }
    }

    const detach = () => {
      if (!activeVideoEl) return
      activeVideoEl.removeEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.removeEventListener('seeking', clearForSeek)
      activeVideoEl.removeEventListener('play', handlePlay)
      activeVideoEl.removeEventListener('pause', handlePause)
      activeVideoEl.removeEventListener('ended', handlePause)
      activeVideoEl = null
    }

    const attach = () => {
      const nextProgress = wrapper.querySelector('.plyr__progress')
      setProgressEl(nextProgress || null)

      const nextVideo = wrapper.querySelector('video')
      if (nextVideo === activeVideoEl) return
      detach()
      if (!nextVideo) return
      activeVideoEl = nextVideo
      setIsPaused(Boolean(activeVideoEl.paused))
      activeVideoEl.addEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.addEventListener('seeking', clearForSeek)
      activeVideoEl.addEventListener('play', handlePlay)
      activeVideoEl.addEventListener('pause', handlePause)
      activeVideoEl.addEventListener('ended', handlePause)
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
    }
  }, [containerRef, videoId, overlayEnabled, spawnReaction])

  const hotspotDots = useMemo(() => {
    if (!overlayEnabled) return []
    const safeDuration = Number(duration)
    if (!Number.isFinite(safeDuration) || safeDuration <= 0 || !Array.isArray(reactions)) {
      return []
    }
    const bins = new Map()
    for (const item of reactions) {
      const ts = Number(item?.timestampSec)
      if (!Number.isFinite(ts) || ts < 0 || ts > safeDuration) continue
      const binIndex = Math.max(0, Math.min(49, Math.floor((ts / safeDuration) * 50)))
      bins.set(binIndex, (bins.get(binIndex) || 0) + 1)
    }
    return Array.from(bins.entries()).map(([bin, count]) => ({
      bin,
      leftPct: Math.max(1, Math.min(99, (bin / 49) * 100)),
      size: count >= 3 ? 6 : 4,
      opacity: Math.min(0.95, 0.45 + count * 0.15),
    }))
  }, [reactions, duration, overlayEnabled])

  if (!overlayEnabled) return null

  const animState = isPaused ? 'paused' : 'running'

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden z-[2]"
      >
        {activeReactions.map((item) => (
          <div
            key={item.key}
            className="wn-reaction-float pointer-events-none absolute bottom-12 select-none"
            style={{
              right: `${item.rightPct}%`,
              animationPlayState: animState,
              '--wn-sway-a': `${item.swayA}px`,
              '--wn-sway-b': `${item.swayB}px`,
            }}
            onAnimationEnd={() =>
              setActiveReactions((prev) => prev.filter((entry) => entry.key !== item.key))
            }
          >
            <AnimatedEmoji emoji={item.emoji} size={30} />
          </div>
        ))}
      </div>

      {progressEl &&
        hotspotDots.length > 0 &&
        createPortal(
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-2 z-[1]">
            {hotspotDots.map((dot) => (
              <span
                key={dot.bin}
                className="absolute bottom-0 rounded-full bg-white"
                style={{
                  left: `${dot.leftPct}%`,
                  width: `${dot.size}px`,
                  height: `${dot.size}px`,
                  opacity: dot.opacity,
                  transform: 'translate(-50%, 25%)',
                }}
              />
            ))}
          </div>,
          progressEl
        )}
    </>
  )
}
