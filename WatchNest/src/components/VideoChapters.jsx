import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { formatSecondsToTimestamp } from '../utils/timestamps'

const parseVttTime = (raw = '') => {
  const match = String(raw).trim().match(/(\d{1,}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/)
  if (!match) return NaN
  const hh = Number(match[1] || 0)
  const mm = Number(match[2] || 0)
  const ss = Number(match[3] || 0)
  const ms = Number(String(match[4] || '0').slice(0, 3).padEnd(3, '0'))
  return hh * 3600 + mm * 60 + ss + ms / 1000
}

const parseVttTextToCues = (vttText, vttUrl) => {
  const blocks = String(vttText || '')
    .split(/\r?\n\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean)

  const cues = []
  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const timeLine = lines.find((l) => l.includes('-->'))
    if (!timeLine) continue
    const [startRaw, endRaw] = timeLine.split('-->').map((s) => s.trim())
    const start = parseVttTime(startRaw)
    const end = parseVttTime(endRaw)
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue
    const imageLine = lines.find((l) => !l.includes('-->') && !/^WEBVTT/i.test(l))
    if (!imageLine) continue
    const [rawUrl, rawCoords] = imageLine.split('#xywh=')
    let spriteUrl = rawUrl
    try {
      spriteUrl = new window.URL(rawUrl, vttUrl).toString()
    } catch {
      spriteUrl = rawUrl
    }
    const [x = 0, y = 0, w = 0, h = 0] = (rawCoords || '').split(',').map(Number)
    cues.push({ start, end, spriteUrl, x, y, w, h })
  }
  return cues
}

export function useActiveChapterIndex(containerRef, chapters = [], enabled = false) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [progressEl, setProgressEl] = useState(null)
  const [observedDuration, setObservedDuration] = useState(0)
  const chaptersRef = useRef(chapters)
  chaptersRef.current = chapters

  const hasChapters = Boolean(enabled && Array.isArray(chapters) && chapters.length >= 2)

  useEffect(() => {
    setActiveIndex(0)
  }, [chapters, enabled])

  useEffect(() => {
    if (!hasChapters) {
      setProgressEl(null)
      setObservedDuration(0)
      return undefined
    }

    const wrapper = containerRef?.current
    if (!wrapper) return undefined

    let activeVideoEl = null

    const syncDuration = () => {
      if (!activeVideoEl) return
      const nextDur = Number(activeVideoEl.duration)
      if (Number.isFinite(nextDur) && nextDur > 0) {
        setObservedDuration(nextDur)
      }
    }

    const syncActiveChapter = () => {
      if (!activeVideoEl) return
      const list = chaptersRef.current
      if (!Array.isArray(list) || list.length < 2) return
      const cur = Number(activeVideoEl.currentTime) || 0
      let nextIdx = 0
      for (let i = list.length - 1; i >= 0; i--) {
        if (cur >= Number(list[i]?.startSec || 0)) {
          nextIdx = i
          break
        }
      }
      setActiveIndex((prev) => (prev === nextIdx ? prev : nextIdx))
    }

    const detach = () => {
      if (!activeVideoEl) return
      activeVideoEl.removeEventListener('timeupdate', syncActiveChapter)
      activeVideoEl.removeEventListener('seeked', syncActiveChapter)
      activeVideoEl.removeEventListener('loadedmetadata', syncDuration)
      activeVideoEl.removeEventListener('durationchange', syncDuration)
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
      activeVideoEl.addEventListener('timeupdate', syncActiveChapter)
      activeVideoEl.addEventListener('seeked', syncActiveChapter)
      activeVideoEl.addEventListener('loadedmetadata', syncDuration)
      activeVideoEl.addEventListener('durationchange', syncDuration)
      syncDuration()
      syncActiveChapter()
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
  }, [containerRef, hasChapters])

  return { activeIndex, progressEl, observedDuration, hasChapters }
}

export function VideoChaptersTrigger({
  chapters = [],
  activeIndex = 0,
  duration = 0,
  observedDuration = 0,
  progressEl = null,
  isOpen = true,
  onToggleOpen,
}) {
  const effectiveDuration = Number(duration) > 0 ? Number(duration) : observedDuration

  const notchPositions = useMemo(() => {
    if (!Array.isArray(chapters) || chapters.length < 2) return []
    if (!Number.isFinite(effectiveDuration) || effectiveDuration <= 0) return []
    return chapters
      .slice(1)
      .filter((ch) => Number(ch.startSec) > 0 && Number(ch.startSec) < effectiveDuration)
      .map((ch) => ({
        key: ch.startSec,
        leftPct: (Number(ch.startSec) / effectiveDuration) * 100,
      }))
  }, [chapters, effectiveDuration])

  if (!Array.isArray(chapters) || chapters.length < 2) return null

  const activeChapter = chapters[activeIndex] || chapters[0]

  return (
    <>
      <div className="relative z-10 mt-2.5">
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 px-3.5 py-1.5 text-xs transition-colors"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#39FF14]" />
          <span className="text-white/55 shrink-0">Chapters</span>
          <span className="text-white/25 shrink-0">•</span>
          <span className="font-semibold text-white truncate">{activeChapter.title}</span>
          <span className="font-mono tabular-nums text-[#00F0FF] shrink-0">
            ({formatSecondsToTimestamp(activeChapter.startSec)})
          </span>
          <svg
            viewBox="0 0 16 16"
            className={`h-3.5 w-3.5 shrink-0 text-white/60 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
      </div>

      {progressEl &&
        notchPositions.length > 0 &&
        createPortal(
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1]">
            {notchPositions.map((notch) => (
              <span
                key={notch.key}
                className="absolute top-1/2 -translate-y-1/2 w-[2px] h-3 bg-[#080A0C]/95 rounded-full"
                style={{ left: `${notch.leftPct}%` }}
              />
            ))}
          </div>,
          progressEl
        )}
    </>
  )
}

export function VideoChaptersPanel({
  chapters = [],
  activeIndex = 0,
  cues = [],
  vttUrl = '',
  fallbackThumbnail = '',
  isOpen = true,
  onClose,
  onSeek,
}) {
  const [fetchedCues, setFetchedCues] = useState([])
  const [spriteDims, setSpriteDims] = useState({})

  const effectiveCues = useMemo(() => {
    if (Array.isArray(cues) && cues.length > 0) return cues
    return fetchedCues
  }, [cues, fetchedCues])

  useEffect(() => {
    if (Array.isArray(cues) && cues.length > 0) return undefined
    if (!vttUrl) {
      setFetchedCues([])
      return undefined
    }
    let cancelled = false
    window
      .fetch(vttUrl)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!cancelled && text) {
          setFetchedCues(parseVttTextToCues(text, vttUrl))
        }
      })
      .catch(() => {
        if (!cancelled) setFetchedCues([])
      })
    return () => {
      cancelled = true
    }
  }, [cues, vttUrl])

  useEffect(() => {
    const urls = Array.from(
      new Set(effectiveCues.map((c) => c?.spriteUrl).filter(Boolean))
    )
    if (urls.length === 0) return undefined

    let cancelled = false
    urls.forEach((url) => {
      if (spriteDims[url]) return
      const img = new window.Image()
      img.onload = () => {
        if (cancelled) return
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          setSpriteDims((prev) =>
            prev[url]
              ? prev
              : {
                  ...prev,
                  [url]: { width: img.naturalWidth, height: img.naturalHeight },
                }
          )
        }
      }
      img.src = url
    })

    return () => {
      cancelled = true
    }
  }, [effectiveCues, spriteDims])

  const findCueForTime = (sec) => {
    if (!effectiveCues.length) return null
    const exact = effectiveCues.find((c) => sec >= c.start && sec < c.end)
    if (exact) return exact
    let best = effectiveCues[0]
    let bestDist = Math.abs(best.start - sec)
    for (let i = 1; i < effectiveCues.length; i++) {
      const dist = Math.abs(effectiveCues[i].start - sec)
      if (dist < bestDist) {
        best = effectiveCues[i]
        bestDist = dist
      }
    }
    return best
  }

  if (!Array.isArray(chapters) || chapters.length < 2) return null

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="bg-[#12161C] border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] overflow-hidden"
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <h3 className="font-display font-bold text-base text-white">Chapters</h3>
              <span className="text-xs text-white/45 tabular-nums">{chapters.length}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chapters panel"
              className="h-7 w-7 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto p-2 space-y-1">
            {chapters.map((chapter, index) => {
              const isActive = index === activeIndex
              const cue = findCueForTime(Number(chapter.startSec) || 0)
              const dims = cue?.spriteUrl ? spriteDims[cue.spriteUrl] : null
              const canRenderSprite = Boolean(
                cue &&
                  dims &&
                  cue.w > 0 &&
                  cue.h > 0 &&
                  dims.width >= cue.w &&
                  dims.height >= cue.h
              )

              let spriteStyle = null
              if (canRenderSprite) {
                const W = dims.width
                const H = dims.height
                const { x, y, w, h } = cue
                const posX = W > w ? (x / (W - w)) * 100 : 0
                const posY = H > h ? (y / (H - h)) * 100 : 0
                spriteStyle = {
                  backgroundImage: `url(${cue.spriteUrl})`,
                  backgroundRepeat: 'no-repeat',
                  backgroundSize: `${(W / w) * 100}% ${(H / h) * 100}%`,
                  backgroundPosition: `${posX}% ${posY}%`,
                }
              }

              return (
                <button
                  key={`${chapter.startSec}-${chapter.title}`}
                  type="button"
                  onClick={() => onSeek?.(Number(chapter.startSec) || 0)}
                  className={`w-full flex items-center gap-3 p-2 rounded-xl text-left transition-colors border-l-2 ${
                    isActive
                      ? 'bg-white/[0.08] border-[#39FF14]'
                      : 'border-transparent hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="w-24 shrink-0 aspect-video rounded-lg overflow-hidden bg-[#080A0C] border border-white/10">
                    {spriteStyle ? (
                      <div className="w-full h-full" style={spriteStyle} />
                    ) : (
                      <img
                        src={fallbackThumbnail || '/placeholder.png'}
                        alt=""
                        className="w-full h-full object-cover object-center"
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-xs sm:text-sm font-medium line-clamp-2 ${
                        isActive ? 'text-white' : 'text-white/85'
                      }`}
                    >
                      {chapter.title}
                    </p>
                    <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-[#00F0FF]/12 text-[#00F0FF] font-mono text-[11px] font-semibold tabular-nums">
                      {formatSecondsToTimestamp(chapter.startSec)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
