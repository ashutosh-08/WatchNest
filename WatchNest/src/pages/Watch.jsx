import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AnimatedEmoji, AnimatedEmojiText, CURATED_EMOJIS } from '../components/AnimatedEmoji'
import HoverVideoPreview from '../components/HoverVideoPreview'
import MostReplayedHeatmap from '../components/MostReplayedHeatmap'
import PlayerControlsPortal from '../components/PlayerControlsPortal'
import TimelineOverlay from '../components/TimelineOverlay'
import TimelineInteractionBar from '../components/TimelineInteractionBar'
import TimestampText from '../components/TimestampText'
import {
  VideoChaptersPanel,
  VideoChaptersTrigger,
  useActiveChapterIndex,
} from '../components/VideoChapters'
import {
  formatSecondsToTimestamp,
  parseDeepLinkTime,
} from '../utils/timestamps'
import { videoService, commentService, subscriptionService, likeService, playlistService } from '../services/api.service'
import api from '../utils/api'
import { timeToBucket } from '../utils/heatmap'
import { getOptimizedThumbnail } from '../utils/media'
import {
  clearWatchProgress,
  getResumeRatio,
  getWatchProgress,
  saveWatchProgress,
} from '../utils/watchProgress'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useMiniplayer } from '../context/MiniplayerContext'
import Plyr from 'plyr'

const COMMENT_EMOJIS = ['😀', '😂', '😍', '🔥', '👏', '👍', '❤️', '🎉', '😎', '🤩', '🙌', '💯']
const PAGE_LOAD_INSTANCE_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
const VIEW_INCREMENT_GUARD = new Set()

const parseVttTimeToSeconds = (raw = '') => {
  const text = String(raw || '').trim()
  const match = text.match(/(\d{1,}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?/)
  if (!match) return NaN

  const hh = Number(match[1] || 0)
  const mm = Number(match[2] || 0)
  const ss = Number(match[3] || 0)
  const msRaw = String(match[4] || '0').slice(0, 3).padEnd(3, '0')
  const ms = Number(msRaw)

  if (![hh, mm, ss, ms].every(Number.isFinite)) return NaN
  return hh * 3600 + mm * 60 + ss + ms / 1000
}

const parseVttToCues = (text = '', vttUrl = '') => {
  const blocks = String(text)
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)

  const parsed = []
  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    const timing = lines.find((line) => line.includes('-->'))
    if (!timing) continue
    const [startRaw, endRaw] = timing.split('-->').map((s) => s.trim())
    const start = parseVttTimeToSeconds(startRaw)
    const end = parseVttTimeToSeconds(endRaw)
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue

    const imageLine = lines.find((line) => !line.includes('-->') && !/^WEBVTT/i.test(line))
    if (!imageLine) continue
    const [rawUrl, rawCoords] = imageLine.split('#xywh=')
    let url = rawUrl || ''
    try {
      url = new URL(rawUrl, vttUrl).toString()
    } catch {
      url = rawUrl
    }
    const [x = '0', y = '0', w = '160', h = '90'] = String(rawCoords || '')
      .split(',')
      .map((item) => item.trim())
    parsed.push({
      start,
      end,
      url,
      x: Number(x) || 0,
      y: Number(y) || 0,
      w: Number(w) || 160,
      h: Number(h) || 90,
    })
  }
  return parsed
}

const sanitizeCues = (input = []) =>
  Array.isArray(input)
    ? input
        .map((cue) => ({
          start: Number(cue?.start) || 0,
          end: Number(cue?.end) || 0,
          url: cue?.url || '',
          x: Number(cue?.x) || 0,
          y: Number(cue?.y) || 0,
          w: Number(cue?.w) || 160,
          h: Number(cue?.h) || 90,
        }))
        .filter((cue) => cue.url && cue.end >= cue.start)
        .sort((a, b) => a.start - b.start)
    : []

const StoryboardVideoPlayer = React.memo(function StoryboardVideoPlayer({
  mediaKey,
  src,
  vttUrl,
  poster,
  cues = [],
  durationSec = 0,
  onFirstPlay
}) {
  const playerShellRef = useRef(null)
  const videoRef = useRef(null)
  const playerRef = useRef(null)
  const hasPlayedRef = useRef(false)
  const onFirstPlayRef = useRef(onFirstPlay)
  const [resolvedCues, setResolvedCues] = useState([])
  const [hoverPreview, setHoverPreview] = useState({ visible: false, left: 0, top: null, cue: null, time: 0 })
  const [overlayHost, setOverlayHost] = useState(null)

  useEffect(() => {
    hasPlayedRef.current = false
  }, [src, mediaKey])

  useEffect(() => {
    onFirstPlayRef.current = onFirstPlay
  }, [onFirstPlay])

  useEffect(() => {
    let active = true
    const directCues = sanitizeCues(cues)
    const normalizedVttUrl = typeof vttUrl === 'string' ? vttUrl.trim() : ''

    if (directCues.length > 0) {
      setResolvedCues(directCues)
      return () => {
        active = false
      }
    }

    if (!normalizedVttUrl) {
      setResolvedCues([])
      return () => {
        active = false
      }
    }

    fetch(normalizedVttUrl)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (!active) return
        const parsed = parseVttToCues(text, normalizedVttUrl).sort((a, b) => a.start - b.start)
        setResolvedCues(parsed)
      })
      .catch((error) => {
        if (!active) return
        console.error('Failed parsing storyboard VTT on client:', error)
        setResolvedCues([])
      })

    return () => {
      active = false
    }
  }, [cues, vttUrl, mediaKey])

  const formatHoverTime = useCallback((secondsInput) => {
    const safe = Math.max(0, Math.floor(Number(secondsInput) || 0))
    const h = Math.floor(safe / 3600)
    const m = Math.floor((safe % 3600) / 60)
    const s = safe % 60
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    return `${m}:${String(s).padStart(2, '0')}`
  }, [])

  useEffect(() => {
    const videoEl = videoRef.current
    if (!videoEl || !src) return

    let cancelled = false
    let player = null

    const handlePlay = () => {
      if (hasPlayedRef.current) return
      hasPlayedRef.current = true
      onFirstPlayRef.current?.()
    }

    const updateOverlayHost = () => {
      if (cancelled) return
      setOverlayHost(player?.elements?.container || playerShellRef.current || null)
    }

    const updateOverlayHostOnFsChange = () => {
      updateOverlayHost()
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(updateOverlayHost)
      }
    }

    const handleDocumentFullscreenChange = () => {
      updateOverlayHostOnFsChange()
    }

    const rafId = window.requestAnimationFrame(() => {
      if (cancelled || !videoRef.current) return

      if (playerRef.current) {
        playerRef.current.destroy()
        playerRef.current = null
      }

      try {
        player = new Plyr(videoRef.current, {
          controls: ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'settings', 'fullscreen'],
          tooltips: { controls: true, seek: true },
          invertTime: false,
          toggleInvert: false,
        })
      } catch (error) {
        console.error('Plyr init failed:', error)
        return
      }

      if (cancelled) {
        player.destroy()
        player = null
        return
      }

      player.on('play', handlePlay)
      player.on('ready', updateOverlayHost)
      player.on('enterfullscreen', updateOverlayHostOnFsChange)
      player.on('exitfullscreen', updateOverlayHostOnFsChange)
      document.addEventListener('fullscreenchange', handleDocumentFullscreenChange)
      document.addEventListener('webkitfullscreenchange', handleDocumentFullscreenChange)
      playerRef.current = player
      updateOverlayHost()
    })

    return () => {
      cancelled = true
      window.cancelAnimationFrame(rafId)
      document.removeEventListener('fullscreenchange', handleDocumentFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleDocumentFullscreenChange)
      if (player) {
        player.off('play', handlePlay)
        player.off('ready', updateOverlayHost)
        player.off('enterfullscreen', updateOverlayHostOnFsChange)
        player.off('exitfullscreen', updateOverlayHostOnFsChange)
        player.destroy()
      }
      if (playerRef.current === player || !player) {
        playerRef.current = null
      }
      setOverlayHost(null)
    }
  }, [src, mediaKey])

  const applyPreviewAtRatio = useCallback((ratio, layout = {}) => {
    if (resolvedCues.length === 0) return

    const safeRatio = Math.min(1, Math.max(0, ratio))
    const cueIndex = Math.min(
      resolvedCues.length - 1,
      Math.max(0, Math.floor(safeRatio * (resolvedCues.length - 1)))
    )
    const cue = resolvedCues[cueIndex]
    if (!cue) return

    const videoEl = videoRef.current
    const duration =
      Number(playerRef.current?.duration) ||
      Number(videoEl?.duration) ||
      Number(durationSec) ||
      Number(resolvedCues[resolvedCues.length - 1]?.end || 0)
    const cueStartTime = Number(cue?.start)
    const hoverTime = Number.isFinite(cueStartTime)
      ? cueStartTime
      : duration > 0
        ? safeRatio * duration
        : 0
    const cueWidth = Number(cue?.w) || 160
    const cueHeight = Number(cue?.h) || 90
    const rawLeft = Number(layout?.leftPx)
    const rawHostWidth = Number(layout?.hostWidthPx)
    const rawProgressTop = Number(layout?.progressTopPx)

    let safeLeft = Number.isFinite(rawLeft) ? rawLeft : 0
    if (Number.isFinite(rawHostWidth) && rawHostWidth > 0) {
      const minLeft = cueWidth / 2 + 8
      const maxLeft = Math.max(minLeft, rawHostWidth - cueWidth / 2 - 8)
      safeLeft = Math.min(Math.max(safeLeft, minLeft), maxLeft)
    }

    const safeTop = Number.isFinite(rawProgressTop)
      ? Math.max(8, rawProgressTop - cueHeight - 14)
      : null

    setHoverPreview({
      visible: true,
      left: safeLeft,
      top: safeTop,
      cue,
      time: hoverTime,
    })
  }, [resolvedCues, durationSec])

  useEffect(() => {
    const hostEl = overlayHost || playerShellRef.current
    if (!hostEl || resolvedCues.length === 0) return
    const progressEl = playerRef.current?.elements?.container?.querySelector('.plyr__progress')

    const hidePreview = () => {
      setHoverPreview((prev) => (prev.visible ? { ...prev, visible: false } : prev))
    }

    if (progressEl) {
      const isInsideProgress = (clientX, clientY, rect) =>
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom

      const handleProgressMove = (event) => {
        const hostRect = hostEl.getBoundingClientRect()
        const progressRect = progressEl.getBoundingClientRect()
        if (
          hostRect.width <= 0 ||
          hostRect.height <= 0 ||
          progressRect.width <= 0 ||
          !isInsideProgress(event.clientX, event.clientY, progressRect)
        ) {
          hidePreview()
          return
        }

        const localProgressX = Math.min(Math.max(event.clientX - progressRect.left, 0), progressRect.width)
        const ratio = localProgressX / Math.max(1, progressRect.width)
        const previewLeft = (progressRect.left - hostRect.left) + localProgressX
        const progressTop = progressRect.top - hostRect.top

        applyPreviewAtRatio(ratio, {
          leftPx: previewLeft,
          progressTopPx: progressTop,
          hostWidthPx: hostRect.width,
        })
      }

      const handleDocumentPointerMove = (event) => {
        const progressRect = progressEl.getBoundingClientRect()
        if (progressRect.width <= 0 || !isInsideProgress(event.clientX, event.clientY, progressRect)) {
          hidePreview()
        }
      }

      progressEl.addEventListener('mousemove', handleProgressMove)
      progressEl.addEventListener('pointermove', handleProgressMove)
      progressEl.addEventListener('mouseenter', handleProgressMove)
      progressEl.addEventListener('mouseleave', hidePreview)
      progressEl.addEventListener('pointerleave', hidePreview)
      hostEl.addEventListener('mouseleave', hidePreview)
      hostEl.addEventListener('pointerleave', hidePreview)
      document.addEventListener('pointermove', handleDocumentPointerMove)
      window.addEventListener('blur', hidePreview)

      return () => {
        progressEl.removeEventListener('mousemove', handleProgressMove)
        progressEl.removeEventListener('pointermove', handleProgressMove)
        progressEl.removeEventListener('mouseenter', handleProgressMove)
        progressEl.removeEventListener('mouseleave', hidePreview)
        progressEl.removeEventListener('pointerleave', hidePreview)
        hostEl.removeEventListener('mouseleave', hidePreview)
        hostEl.removeEventListener('pointerleave', hidePreview)
        document.removeEventListener('pointermove', handleDocumentPointerMove)
        window.removeEventListener('blur', hidePreview)
      }
    }

    const handleHostMove = (event) => {
      const hostRect = hostEl.getBoundingClientRect()
      if (hostRect.width <= 0 || hostRect.height <= 0) {
        hidePreview()
        return
      }
      if (
        event.clientX < hostRect.left ||
        event.clientX > hostRect.right ||
        event.clientY < hostRect.top ||
        event.clientY > hostRect.bottom
      ) {
        hidePreview()
        return
      }

      const progressRect = progressEl?.getBoundingClientRect?.()
      let ratio = 0
      let previewLeft = 0
      if (progressRect && progressRect.width > 0) {
        const minY = progressRect.top - 24
        const maxY = progressRect.bottom + 24
        if (event.clientY < minY || event.clientY > maxY) {
          hidePreview()
          return
        }
        const localProgressX = Math.min(Math.max(event.clientX - progressRect.left, 0), progressRect.width)
        ratio = localProgressX / Math.max(1, progressRect.width)
        previewLeft = (progressRect.left - hostRect.left) + localProgressX
      } else {
        const localX = Math.min(Math.max(event.clientX - hostRect.left, 0), hostRect.width)
        const localY = Math.min(Math.max(event.clientY - hostRect.top, 0), hostRect.height)
        if (localY < hostRect.height - 120) {
          hidePreview()
          return
        }
        ratio = localX / Math.max(1, hostRect.width)
        previewLeft = localX
      }

      applyPreviewAtRatio(ratio, {
        leftPx: previewLeft,
        hostWidthPx: hostRect.width,
      })
    }

    hostEl.addEventListener('mousemove', handleHostMove)
    hostEl.addEventListener('pointermove', handleHostMove)
    hostEl.addEventListener('mouseenter', handleHostMove)
    hostEl.addEventListener('mouseleave', hidePreview)
    hostEl.addEventListener('pointerleave', hidePreview)
    document.addEventListener('mousemove', handleHostMove)
    document.addEventListener('mouseleave', hidePreview)
    window.addEventListener('blur', hidePreview)

    return () => {
      hostEl.removeEventListener('mousemove', handleHostMove)
      hostEl.removeEventListener('pointermove', handleHostMove)
      hostEl.removeEventListener('mouseenter', handleHostMove)
      hostEl.removeEventListener('mouseleave', hidePreview)
      hostEl.removeEventListener('pointerleave', hidePreview)
      document.removeEventListener('mousemove', handleHostMove)
      document.removeEventListener('mouseleave', hidePreview)
      window.removeEventListener('blur', hidePreview)
    }
  }, [mediaKey, resolvedCues, applyPreviewAtRatio, overlayHost])

  return (
    <div
      key={mediaKey}
      ref={playerShellRef}
      className="relative w-full bg-black overflow-visible"
    >
      <video
        ref={videoRef}
        className="plyr-react w-full h-[480px] bg-black"
        crossOrigin="anonymous"
        playsInline
        controls
        poster={poster || undefined}
      >
        <source src={src || ''} type="video/mp4" />
        {vttUrl ? <track kind="metadata" src={vttUrl} default /> : null}
      </video>
      {(resolvedCues.length > 0 && (overlayHost || playerShellRef.current))
        ? createPortal(
            <div
              data-storyboard-fallback="1"
              className="absolute pointer-events-none z-[999]"
              style={{
                left: `${hoverPreview.left}px`,
                ...(Number.isFinite(hoverPreview.top)
                  ? { top: `${hoverPreview.top}px` }
                  : { bottom: '64px' }),
                transform: 'translateX(-50%)',
                opacity: hoverPreview.visible ? 1 : 0,
              }}
            >
              <div
                className="border border-white/35 rounded-md shadow-[0_12px_26px_rgba(0,0,0,0.5)] bg-black"
                style={{
                  width: `${hoverPreview.cue?.w || 160}px`,
                  height: `${hoverPreview.cue?.h || 90}px`,
                  backgroundImage: hoverPreview.cue?.url ? `url(${hoverPreview.cue.url})` : 'none',
                  backgroundRepeat: 'no-repeat',
                  backgroundPosition: `-${hoverPreview.cue?.x || 0}px -${hoverPreview.cue?.y || 0}px`,
                }}
              />
              <div className="mt-1 text-center text-[11px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                {formatHoverTime(hoverPreview.time)}
              </div>
            </div>,
            overlayHost || playerShellRef.current
          )
        : null}
    </div>
  )
})

export default function Watch(){
  const {id} = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const deepLinkSec = parseDeepLinkTime(searchParams.get('t'))
  const { user, isAuthenticated, loading: authLoading } = useAuth()
  const toast = useToast()
  const { openMiniplayer, peekHandoff, consumeHandoff } = useMiniplayer()
  const [video,setVideo] = useState(null)
  const [videoLiked, setVideoLiked] = useState(false)
  const [videoLikesCount, setVideoLikesCount] = useState(0)
  const [togglingVideoLike, setTogglingVideoLike] = useState(false)
  const [likingCommentIds, setLikingCommentIds] = useState([])
  const [showPlaylistModal, setShowPlaylistModal] = useState(false)
  const [userPlaylists, setUserPlaylists] = useState([])
  const [loadingPlaylists, setLoadingPlaylists] = useState(false)
  const [playlistModalError, setPlaylistModalError] = useState('')
  const [togglingPlaylistIds, setTogglingPlaylistIds] = useState([])
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('')
  const [creatingPlaylist, setCreatingPlaylist] = useState(false)
  const [storyboard, setStoryboard] = useState(null)
  const [heatmapData, setHeatmapData] = useState(null)
  const [timelineReactions, setTimelineReactions] = useState([])
  const [localBurst, setLocalBurst] = useState(null)
  const [overlayEnabled, setOverlayEnabled] = useState(() => {
    try {
      return window.localStorage.getItem('wn_timeline_overlay_enabled') !== 'false'
    } catch {
      return true
    }
  })
  const [comments, setComments] = useState([])
  const [loading,setLoading]=useState(true)
  const [fetchError, setFetchError] = useState('')
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const [composerFocused, setComposerFocused] = useState(false)
  const [likeBurstKey, setLikeBurstKey] = useState(0)
  const [likeDirection, setLikeDirection] = useState(1)
  const [subscribeBurstKey, setSubscribeBurstKey] = useState(0)
  const [emojiBurst, setEmojiBurst] = useState(null)
  const [shareCopied, setShareCopied] = useState(false)
  const [chaptersPanelOpen, setChaptersPanelOpen] = useState(true)
  const [showSharePopover, setShowSharePopover] = useState(false)
  const [shareAtCurrentTime, setShareAtCurrentTime] = useState(false)
  const [shareCurrentSec, setShareCurrentSec] = useState(0)
  const sharePopoverRef = useRef(null)
  const [justSavedPlaylist, setJustSavedPlaylist] = useState(false)
  const [ambientEnabled, setAmbientEnabled] = useState(() => {
    try {
      return window.localStorage.getItem('wn_ambient_mode') !== 'false'
    } catch {
      return true
    }
  })
  const [isTheaterMode, setIsTheaterMode] = useState(() => {
    try {
      return window.localStorage.getItem('wn_theater_mode') === 'true'
    } catch {
      return false
    }
  })
  const [ambientHasLiveFrame, setAmbientHasLiveFrame] = useState(false)
  const playerWrapperRef = useRef(null)
  const ambientCanvasRef = useRef(null)
  const [commentText, setCommentText] = useState('')
  const [showEmojiPicker, setShowEmojiPicker] = useState(false)
  const [submittingComment, setSubmittingComment] = useState(false)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [ownerSubscribersCount, setOwnerSubscribersCount] = useState(0)
  const [subscribing, setSubscribing] = useState(false)
  const [recommendedVideos, setRecommendedVideos] = useState([])
  const [loadingRecommended, setLoadingRecommended] = useState(true)
  const [spark, setSpark] = useState(null)
  const [showBountyToast, setShowBountyToast] = useState(false)
  const [bountyPulse, setBountyPulse] = useState(false)
  const [bountyProgress, setBountyProgress] = useState(0)
  const subscribeButtonRef = useRef(null)
  const bountyBarRef = useRef(null)
  const incrementViewIfNeeded = useCallback(() => {
    if (!id) return

    const guardKey = `${PAGE_LOAD_INSTANCE_ID}:${id}`
    if (VIEW_INCREMENT_GUARD.has(guardKey)) return
    VIEW_INCREMENT_GUARD.add(guardKey)

    videoService
      .incrementViews(id)
      .then((res) => {
        const serverViews = Number(res?.data?.data?.views)
        setVideo((prev) => {
          if (!prev) return prev
          if (Number.isFinite(serverViews)) {
            return { ...prev, views: serverViews }
          }
          return { ...prev, views: Number(prev.views || 0) + 1 }
        })
      })
      .catch((error) => {
        console.error('Failed to increment views:', error)
      })
  }, [id])

  const getAvatarSrc = (avatar, name = 'User') => {
    if (avatar) return avatar
    const initials = name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U'
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='100%' height='100%' fill='#e2e8f0'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='24' font-family='Arial, sans-serif' fill='#334155'>${initials}</text></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }

  const resolveOwnerData = (entity) => {
    if (!entity) return {}
    const owner = entity.owner
    const ownerLooksLikeProfile =
      owner && typeof owner === 'object' && (owner.fullName || owner.username || owner.avatar)

    if (ownerLooksLikeProfile) return owner
    return entity.ownerDetails || {}
  }

  const resolveMediaUrl = (value) => {
    if (!value) return ''
    if (typeof value === 'string') return value
    if (typeof value === 'object') {
      return value.secure_url || value.url || value.location || ''
    }
    return ''
  }

  const formatCompactViews = (views = 0) => {
    if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M views`
    if (views >= 1000) return `${(views / 1000).toFixed(1)}K views`
    return `${views} views`
  }

  useEffect(()=>{
    let isActive = true

    const fetchData = async ()=>{
      setLoading(true)
      setFetchError('')
      setDescriptionExpanded(false)
      setComposerFocused(false)
      setShowSharePopover(false)
      setChaptersPanelOpen(true)
      setVideo(null)
      setVideoLiked(false)
      setVideoLikesCount(0)
      setIsSubscribed(false)
      setOwnerSubscribersCount(0)
      setStoryboard(null)
      setHeatmapData(null)
      setTimelineReactions([])
      setLocalBurst(null)
      setComments([])
      try{
        const videoRes = await videoService.getVideoById(id)
        if (!isActive) return
        const videoData = videoRes?.data?.data || null
        const normalizedVideo = videoData
          ? {
              ...videoData,
              videoFile: resolveMediaUrl(
                videoData.videoFile || videoData.videoUrl || videoData.video_file
              ),
            }
          : null
        setVideo(normalizedVideo)
        setVideoLiked(Boolean(videoData?.isLiked))
        setVideoLikesCount(Number(videoData?.likesCount) || 0)
        setIsSubscribed(Boolean(videoData?.isSubscribed))
        setOwnerSubscribersCount(
          Number(videoData?.subscribersCount ?? videoData?.ownerDetails?.subscribersCount) || 0
        )
        setLoading(false)

        // Load non-critical data in parallel so video starts immediately.
        videoService
          .getVideoStoryboard(id)
          .then((storyboardRes) => {
            if (!isActive) return
            const sb = storyboardRes?.data?.data || null
            if (sb) {
              setStoryboard({
                ...sb,
                vttUrl: resolveMediaUrl(sb.vttUrl || sb.storyboardVttUrl),
                spriteUrl: resolveMediaUrl(sb.spriteUrl || sb.storyboardSpriteUrl),
              })
            } else {
              setStoryboard(null)
            }
          })
          .catch((storyboardError) => {
            if (!isActive) return
            console.error('Failed to fetch storyboard:', storyboardError)
            setStoryboard(null)
          })

        commentService
          .getVideoComments(id)
          .then((commentsRes) => {
            if (!isActive) return
            setComments(commentsRes?.data?.data || [])
          })
          .catch((commentsError) => {
            if (!isActive) return
            console.error('Failed to fetch comments:', commentsError)
            setComments([])
          })

        videoService
          .getVideoHeatmap(id)
          .then((heatmapRes) => {
            if (!isActive) return
            setHeatmapData(heatmapRes?.data?.data || null)
          })
          .catch(() => {
            if (!isActive) return
            setHeatmapData(null)
          })

        videoService
          .getVideoTimelineEvents(id)
          .then((timelineRes) => {
            if (!isActive) return
            const payload = timelineRes?.data?.data || {}
            setTimelineReactions(Array.isArray(payload.reactions) ? payload.reactions : [])
          })
          .catch(() => {
            if (!isActive) return
            setTimelineReactions([])
          })
      }catch(err){
        if (!isActive) return
        console.error('Failed to fetch:', err)
        const status = err?.response?.status
        if (status === 403 || status === 404) {
          setFetchError('This video is private or unavailable.')
        } else {
          setFetchError(err?.response?.data?.message || 'This video is private or unavailable.')
        }
        setLoading(false)
      }
    }
    fetchData()
    return () => {
      isActive = false
    }
  },[id])

  useEffect(() => {
    let isActive = true
    const fetchRecommendedVideos = async () => {
      setLoadingRecommended(true)
      try {
        const res = await videoService.getAllVideos(1, 20)
        if (!isActive) return
        const payload = res?.data?.data
        const list = Array.isArray(payload) ? payload : payload?.videos
        const safeList = Array.isArray(list) ? list : []
        const filtered = safeList
          .filter((item) => item?._id && String(item._id) !== String(id))
          .slice(0, 8)
        setRecommendedVideos(filtered)
      } catch (err) {
        if (!isActive) return
        console.error('Failed to fetch recommended videos:', err)
        setRecommendedVideos([])
      } finally {
        if (isActive) setLoadingRecommended(false)
      }
    }

    fetchRecommendedVideos()
    return () => {
      isActive = false
    }
  }, [id])

  useEffect(() => {
    incrementViewIfNeeded()
  }, [incrementViewIfNeeded])

  const handleFirstPlay = useCallback(() => {
    incrementViewIfNeeded()
  }, [incrementViewIfNeeded])

  const handleAddComment = async (e) => {
    e.preventDefault()
    if (!commentText.trim() || !isAuthenticated) return

    setSubmittingComment(true)
    try {
      const res = await commentService.addComment(id, commentText)
      setComments([res.data.data, ...comments])
      setCommentText('')
      setShowEmojiPicker(false)
      setComposerFocused(false)
    } catch (err) {
      console.error('Failed to add comment:', err)
    } finally {
      setSubmittingComment(false)
    }
  }

  const handleAddEmoji = (emoji) => {
    setCommentText((prev) => `${prev}${emoji}`)
    setEmojiBurst({ id: Date.now(), emoji })
    setShowEmojiPicker(false)
  }

  const handleToggleVideoLike = async () => {
    if (!isAuthenticated) {
      navigate('/login')
      return
    }
    if (!id || togglingVideoLike) return

    const prevLiked = videoLiked
    const prevCount = videoLikesCount
    const nextOptimistic = !prevLiked
    setTogglingVideoLike(true)
    setLikeDirection(nextOptimistic ? 1 : -1)
    setVideoLiked(nextOptimistic)
    setVideoLikesCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)))
    if (nextOptimistic) {
      setLikeBurstKey((k) => k + 1)
    }

    try {
      const res = await likeService.toggleVideoLike(id)
      const payload = res?.data?.data
      if (typeof payload?.isLiked === 'boolean') setVideoLiked(payload.isLiked)
      if (typeof payload?.likesCount === 'number') setVideoLikesCount(payload.likesCount)
    } catch {
      setVideoLiked(prevLiked)
      setVideoLikesCount(prevCount)
    } finally {
      setTogglingVideoLike(false)
    }
  }

  const handleToggleCommentLike = async (commentId) => {
    if (!isAuthenticated) {
      navigate('/login')
      return
    }
    if (!commentId || likingCommentIds.includes(commentId)) return

    const target = comments.find((c) => c._id === commentId)
    if (!target) return

    const prevLiked = Boolean(target.isLiked)
    const prevCount = Number(target.likesCount) || 0

    setLikingCommentIds((prev) => [...prev, commentId])
    setComments((prev) =>
      prev.map((c) =>
        c._id !== commentId
          ? c
          : {
              ...c,
              isLiked: !prevLiked,
              likesCount: Math.max(0, prevCount + (prevLiked ? -1 : 1)),
            }
      )
    )

    try {
      const res = await likeService.toggleCommentLike(commentId)
      const payload = res?.data?.data
      setComments((prev) =>
        prev.map((c) =>
          c._id !== commentId
            ? c
            : {
                ...c,
                isLiked: typeof payload?.isLiked === 'boolean' ? payload.isLiked : !prevLiked,
                likesCount:
                  typeof payload?.likesCount === 'number'
                    ? payload.likesCount
                    : Math.max(0, prevCount + (prevLiked ? -1 : 1)),
              }
        )
      )
    } catch {
      setComments((prev) =>
        prev.map((c) =>
          c._id !== commentId ? c : { ...c, isLiked: prevLiked, likesCount: prevCount }
        )
      )
    } finally {
      setLikingCommentIds((prev) => prev.filter((item) => item !== commentId))
    }
  }

  const openPlaylistModal = async () => {
    if (!isAuthenticated || !user?._id) {
      navigate('/login')
      return
    }
    setShowPlaylistModal(true)
    setPlaylistModalError('')
    setLoadingPlaylists(true)
    try {
      const res = await playlistService.getUserPlaylists(user._id)
      const list = res?.data?.data
      setUserPlaylists(Array.isArray(list) ? list : [])
    } catch (err) {
      setPlaylistModalError(err?.response?.data?.message || 'Failed to load playlists')
      setUserPlaylists([])
    } finally {
      setLoadingPlaylists(false)
    }
  }

  const handleToggleVideoInPlaylist = async (playlistId, isIncluded) => {
    if (!id || !playlistId || togglingPlaylistIds.includes(playlistId)) return
    setTogglingPlaylistIds((prev) => [...prev, playlistId])
    setPlaylistModalError('')
    try {
      if (isIncluded) {
        await playlistService.removeVideoFromPlaylist(playlistId, id)
      } else {
        await playlistService.addVideoToPlaylist(playlistId, id)
        setJustSavedPlaylist(true)
        window.setTimeout(() => setJustSavedPlaylist(false), 1800)
      }
      setUserPlaylists((prev) =>
        prev.map((pl) => {
          if (pl._id !== playlistId) return pl
          const currentVideos = Array.isArray(pl.videos) ? pl.videos : []
          const nextVideos = isIncluded
            ? currentVideos.filter((vId) => String(vId) !== String(id))
            : [...currentVideos, id]
          return {
            ...pl,
            videos: nextVideos,
            videosCount: nextVideos.length,
          }
        })
      )
    } catch (err) {
      setPlaylistModalError(err?.response?.data?.message || 'Failed to update playlist')
    } finally {
      setTogglingPlaylistIds((prev) => prev.filter((item) => item !== playlistId))
    }
  }

  const handleCreatePlaylistAndSave = async (e) => {
    e.preventDefault()
    const trimmedName = newPlaylistName.trim()
    if (!trimmedName || creatingPlaylist || !id) return

    setCreatingPlaylist(true)
    setPlaylistModalError('')
    try {
      const createRes = await playlistService.createPlaylist(trimmedName, newPlaylistDesc.trim())
      const created = createRes?.data?.data
      if (created?._id) {
        await playlistService.addVideoToPlaylist(created._id, id)
        setUserPlaylists((prev) => [
          {
            ...created,
            videos: [id],
            videosCount: 1,
          },
          ...prev,
        ])
      }
      setNewPlaylistName('')
      setNewPlaylistDesc('')
    } catch (err) {
      setPlaylistModalError(err?.response?.data?.message || 'Failed to create playlist')
    } finally {
      setCreatingPlaylist(false)
    }
  }

  const videoOwner = resolveOwnerData(video)
  const resolvedVttUrl =
    resolveMediaUrl(storyboard?.vttUrl) ||
    resolveMediaUrl(video?.storyboard?.vttUrl) ||
    resolveMediaUrl(video?.storyboardVttUrl)
  const storyboardState =
    storyboard?.status ||
    video?.storyboard?.status ||
    video?.storyboardStatus ||
    'none'
  const ownerName = videoOwner.fullName || videoOwner.username || 'Unknown creator'
  const ownerAvatar = videoOwner.avatar
  const ownerUsername = videoOwner.username
  const ownerId = videoOwner._id
  const isOwnVideo = Boolean(ownerId && user?._id && String(ownerId) === String(user._id))
  const ownerSubscribers = ownerSubscribersCount || Number(videoOwner.subscribersCount) || 0
  const bountySource = videoOwner.activeBounty || video?.activeBounty || video?.bounty
  const hasActiveBounty = Boolean(
    bountySource &&
      (
        bountySource.isActive === true ||
        bountySource.active === true ||
        bountySource.status === 'active'
      )
  )
  const bountyCurrentSubscribers = Number(bountySource?.currentSubscribers) || ownerSubscribers
  const bountyTargetSubscribers =
    Number(bountySource?.targetSubscribers) || Math.max(bountyCurrentSubscribers + 20, 20)
  const bountyName = bountySource?.title || 'Weekly Creator Bounty'

  const triggerBountyPulse = () => {
    setBountyProgress((prev) => Math.min(100, prev + Math.max(1, Math.floor(100 / bountyTargetSubscribers))))
    setBountyPulse(true)
    setShowBountyToast(true)
    window.setTimeout(() => setBountyPulse(false), 320)
    window.setTimeout(() => setShowBountyToast(false), 1400)

    const buttonEl = subscribeButtonRef.current
    const barEl = bountyBarRef.current
    if (!buttonEl || !barEl) return

    const buttonRect = buttonEl.getBoundingClientRect()
    const barRect = barEl.getBoundingClientRect()
    const startX = buttonRect.left + buttonRect.width / 2
    const startY = buttonRect.top + buttonRect.height / 2
    const endX = barRect.left + barRect.width / 2
    const endY = barRect.top + barRect.height / 2

    setSpark({
      id: Date.now(),
      startX,
      startY,
      deltaX: endX - startX,
      deltaY: endY - startY,
    })
  }

  useEffect(() => {
    setOwnerSubscribersCount(
      Number(video?.subscribersCount ?? videoOwner.subscribersCount) || 0
    )
  }, [video?.subscribersCount, videoOwner.subscribersCount, ownerId])

  useEffect(() => {
    const initialProgress = Math.round((bountyCurrentSubscribers / bountyTargetSubscribers) * 100)
    setBountyProgress(Math.min(100, Math.max(0, initialProgress)))
  }, [bountyCurrentSubscribers, bountyTargetSubscribers, ownerId])

  useEffect(() => {
    const fetchSubscriptionState = async () => {
      if (!ownerId || authLoading) return

      try {
        const res = await subscriptionService.getChannelSubscribers(ownerId)
        const list = Array.isArray(res?.data?.data) ? res.data.data : []
        setOwnerSubscribersCount(list.length)

        if (isAuthenticated && user?._id) {
          const currentUserSubscribed = list.some((entry) => {
            const subscriberId = entry?.subscriber?._id || entry?.subscriber
            return subscriberId && String(subscriberId) === String(user._id)
          })
          setIsSubscribed(currentUserSubscribed)
        } else {
          setIsSubscribed(false)
        }
      } catch (err) {
        console.error('Failed to fetch subscription state:', err)
      }
    }

    fetchSubscriptionState()
  }, [ownerId, isAuthenticated, authLoading, user?._id])

  const handleToggleSubscription = async () => {
    if (!isAuthenticated || !ownerId || isOwnVideo || subscribing) return

    setSubscribing(true)
    try {
      const wasSubscribed = isSubscribed
      const res = await subscriptionService.toggleSubscription(ownerId)
      const payload = res?.data?.data || {}
      const nextSubscribed =
        typeof payload.isSubscribed === 'boolean' ? payload.isSubscribed : !wasSubscribed

      setIsSubscribed(nextSubscribed)
      if (typeof payload.subscribersCount === 'number') {
        setOwnerSubscribersCount(payload.subscribersCount)
      }
      if (!wasSubscribed && nextSubscribed) {
        setSubscribeBurstKey((k) => k + 1)
      }

      if (!wasSubscribed && nextSubscribed && hasActiveBounty) {
        triggerBountyPulse()
      }
      toast.success(nextSubscribed ? 'Subscribed to channel.' : 'Unsubscribed from channel.')
    } catch (err) {
      console.error('Failed to toggle subscription:', err)
      toast.error('Failed to update subscription.')
    } finally {
      setSubscribing(false)
    }
  }

  const formatRelativeDate = (date) => {
    if (!date) return ''
    const diff = Date.now() - new Date(date).getTime()
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const days = Math.floor(diff / (1000 * 60 * 60 * 24))
    if (hours < 1) return 'just now'
    if (hours < 24) return `${hours}h ago`
    if (days < 7) return `${days}d ago`
    if (days < 30) return `${Math.floor(days / 7)}w ago`
    if (days < 365) return `${Math.floor(days / 30)}mo ago`
    return `${Math.floor(days / 365)}y ago`
  }

  const renderDescriptionWithHashtags = (text) => {
    if (!text) return 'No description provided.'
    return text.split(/(#[a-zA-Z0-9_]+)/g).map((part, index) => {
      if (/^#[a-zA-Z0-9_]+$/.test(part)) {
        return (
          <Link
            key={`${part}-${index}`}
            to={`/?search=${encodeURIComponent(part.slice(1))}`}
            className="text-[#00F0FF] hover:underline"
          >
            {part}
          </Link>
        )
      }
      return <React.Fragment key={index}>{part}</React.Fragment>
    })
  }

  const formatDuration = (duration = 0) => {
    const safe = Math.max(0, Math.floor(Number(duration) || 0))
    const mins = Math.floor(safe / 60)
    const secs = String(safe % 60).padStart(2, '0')
    return `${mins}:${secs}`
  }

  useEffect(() => {
    try {
      window.localStorage.setItem('wn_ambient_mode', String(ambientEnabled))
    } catch {
      void 0
    }
  }, [ambientEnabled])

  useEffect(() => {
    try {
      window.localStorage.setItem('wn_theater_mode', String(isTheaterMode))
    } catch {
      void 0
    }
  }, [isTheaterMode])

  useEffect(() => {
    try {
      window.localStorage.setItem('wn_timeline_overlay_enabled', String(overlayEnabled))
    } catch {
      void 0
    }
  }, [overlayEnabled])

  const handleToggleOverlay = useCallback(() => {
    setOverlayEnabled((prev) => !prev)
  }, [])

  const handleRequireTimelineAuth = useCallback(() => {
    toast.info('Sign in to react on the timeline')
  }, [toast])

  const handleStampReaction = useCallback(
    async (emoji, timestampSec) => {
      if (!id) return
      const tempId = `local-r-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setLocalBurst({ id: tempId, emoji, nonce: Date.now() })
      try {
        const res = await videoService.createVideoTimelineEvent(id, {
          emoji,
          timestampSec,
        })
        const created = res?.data?.data
        if (created?._id) {
          setLocalBurst({
            id: tempId,
            dedupeIds: [created._id],
            suppressSpawn: true,
            nonce: Date.now(),
          })
          setTimelineReactions((prev) =>
            [...prev, created].sort(
              (a, b) => Number(a.timestampSec || 0) - Number(b.timestampSec || 0)
            )
          )
        }
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Could not save reaction.')
      }
    },
    [id, toast]
  )

  useEffect(() => {
    const handleTheaterShortcut = (e) => {
      if (e.key?.toLowerCase() !== 't' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }
      setIsTheaterMode((prev) => !prev)
    }

    window.addEventListener('keydown', handleTheaterShortcut)
    return () => window.removeEventListener('keydown', handleTheaterShortcut)
  }, [])

  useEffect(() => {
    const videoId = id
    if (!videoId || !video?._id) return

    const wrapper = playerWrapperRef.current
    if (!wrapper) return

    let activeVideoEl = null
    let hasResumed = false
    let lastSavedAt = 0

    const formatResumeTime = (secondsInput) => {
      const safe = Math.max(0, Math.floor(Number(secondsInput) || 0))
      const mins = Math.floor(safe / 60)
      const secs = String(safe % 60).padStart(2, '0')
      return `${mins}:${secs}`
    }

    const persistCurrentProgress = (force = false) => {
      if (!activeVideoEl) return
      const { currentTime, duration, readyState, ended } = activeVideoEl
      if (readyState < 1 || !Number.isFinite(duration) || duration <= 0) return

      if (ended || currentTime / duration >= 0.95) {
        clearWatchProgress(videoId)
        return
      }

      const now = Date.now()
      if (!force && now - lastSavedAt < 4000) return
      lastSavedAt = now
      saveWatchProgress(videoId, currentTime, duration)
    }

    const tryAutoResume = () => {
      if (!activeVideoEl || hasResumed) return
      const { duration, readyState } = activeVideoEl
      if (readyState < 1 || !Number.isFinite(duration) || duration <= 0) return

      hasResumed = true
      if (deepLinkSec !== null) {
        consumeHandoff(videoId)
        if (deepLinkSec >= 0 && deepLinkSec < duration) {
          try {
            activeVideoEl.currentTime = deepLinkSec
            toast.info(`Jumped to ${formatSecondsToTimestamp(deepLinkSec)}`)
          } catch {
            void 0
          }
        }
        return
      }
      const handoff = peekHandoff(videoId)
      if (handoff) {
        try {
          const target = Math.max(0, Math.min(duration - 0.1, Number(handoff.currentTime) || 0))
          activeVideoEl.currentTime = target
          consumeHandoff(videoId)
          if (handoff.isPlaying) {
            activeVideoEl.play().catch(() => {})
          }
        } catch {
          consumeHandoff(videoId)
        }
        return
      }
      const saved = getWatchProgress(videoId)
      if (!saved) return
      if (saved.currentTime >= 5 && saved.currentTime < duration - 10) {
        try {
          activeVideoEl.currentTime = saved.currentTime
          toast.info(`Resumed at ${formatSecondsToTimestamp(saved.currentTime)}`)
        } catch {
          void 0
        }
      }
    }

    const handleTimeUpdate = () => persistCurrentProgress(false)
    const handlePauseOrSeek = () => persistCurrentProgress(true)
    const handleEnded = () => clearWatchProgress(videoId)
    const handleVisibilityChange = () => {
      if (document.hidden) persistCurrentProgress(true)
    }

    const detachVideo = () => {
      if (!activeVideoEl) return
      activeVideoEl.removeEventListener('loadedmetadata', tryAutoResume)
      activeVideoEl.removeEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.removeEventListener('pause', handlePauseOrSeek)
      activeVideoEl.removeEventListener('seeked', handlePauseOrSeek)
      activeVideoEl.removeEventListener('ended', handleEnded)
      activeVideoEl = null
    }

    const attachVideo = () => {
      const nextVideo = wrapper.querySelector('video')
      if (nextVideo === activeVideoEl) return
      detachVideo()
      if (!nextVideo) return
      activeVideoEl = nextVideo
      activeVideoEl.addEventListener('loadedmetadata', tryAutoResume)
      activeVideoEl.addEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.addEventListener('pause', handlePauseOrSeek)
      activeVideoEl.addEventListener('seeked', handlePauseOrSeek)
      activeVideoEl.addEventListener('ended', handleEnded)
      if (activeVideoEl.readyState >= 1) {
        tryAutoResume()
      }
    }

    attachVideo()
    const observer =
      typeof window !== 'undefined' && typeof window.MutationObserver !== 'undefined'
        ? new window.MutationObserver(() => attachVideo())
        : null
    observer?.observe(wrapper, { childList: true, subtree: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      persistCurrentProgress(true)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      observer?.disconnect()
      detachVideo()
    }
  }, [id, video?._id, deepLinkSec, peekHandoff, consumeHandoff, toast])

  useEffect(() => {
    const canvas = ambientCanvasRef.current
    const ctx = canvas?.getContext?.('2d')
    if (ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
    setAmbientHasLiveFrame(false)

    if (!ambientEnabled || !video?._id) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return

    const wrapper = playerWrapperRef.current
    if (!wrapper || !canvas || !ctx) return

    let hasDrawn = false
    let activeVideoEl = null
    let intervalId = null

    const drawFrame = (force = false) => {
      if (!activeVideoEl || document.hidden || activeVideoEl.readyState < 2) return
      if (!force && (activeVideoEl.paused || activeVideoEl.ended)) return
      try {
        ctx.globalAlpha = hasDrawn ? 0.22 : 1.0
        ctx.drawImage(activeVideoEl, 0, 0, canvas.width, canvas.height)
        if (!hasDrawn) {
          hasDrawn = true
          setAmbientHasLiveFrame(true)
        }
      } catch {
        setAmbientHasLiveFrame(false)
      }
    }

    const handleSeekOrPlay = () => drawFrame(true)

    const detachVideo = () => {
      if (activeVideoEl) {
        activeVideoEl.removeEventListener('seeked', handleSeekOrPlay)
        activeVideoEl.removeEventListener('play', handleSeekOrPlay)
        activeVideoEl = null
      }
    }

    const attachVideo = () => {
      const nextVideo = wrapper.querySelector('video')
      if (nextVideo === activeVideoEl) return
      detachVideo()
      if (!nextVideo) return
      activeVideoEl = nextVideo
      activeVideoEl.addEventListener('seeked', handleSeekOrPlay)
      activeVideoEl.addEventListener('play', handleSeekOrPlay)
      if (!activeVideoEl.paused && activeVideoEl.readyState >= 2) {
        drawFrame(true)
      }
    }

    attachVideo()
    const observer =
      typeof window !== 'undefined' && typeof window.MutationObserver !== 'undefined'
        ? new window.MutationObserver(() => attachVideo())
        : null
    observer?.observe(wrapper, { childList: true, subtree: true })
    intervalId = window.setInterval(() => drawFrame(false), 125)

    return () => {
      if (intervalId) window.clearInterval(intervalId)
      observer?.disconnect()
      detachVideo()
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      setAmbientHasLiveFrame(false)
    }
  }, [id, ambientEnabled, video?._id])

  useEffect(() => {
    const videoId = id
    if (!videoId || !video?._id) return

    const wrapper = playerWrapperRef.current
    if (!wrapper) return

    let activeVideoEl = null
    let activeSegment = null
    let lastTrackedTime = null
    let pendingIntervals = []

    const commitActiveSegment = () => {
      if (!activeSegment) return
      pendingIntervals.push({ start: activeSegment.start, end: activeSegment.end })
      activeSegment = null
      lastTrackedTime = null
    }

    const flushIntervals = (useKeepalive = false) => {
      commitActiveSegment()
      if (pendingIntervals.length === 0) return

      const batch = pendingIntervals.splice(0, 20)
      if (useKeepalive) {
        const baseUrl = String(api.defaults.baseURL || '').replace(/\/+$/, '')
        const url = `${baseUrl}/videos/${videoId}/heatmap`
        const headers = { 'Content-Type': 'application/json' }
        try {
          const token = window.localStorage.getItem('accessToken')
          if (token) headers.Authorization = `Bearer ${token}`
        } catch {
          void 0
        }
        window
          .fetch(url, {
            method: 'POST',
            headers,
            credentials: 'include',
            keepalive: true,
            body: JSON.stringify({ intervals: batch }),
          })
          .catch(() => {})
        return
      }

      videoService.recordVideoHeatmap(videoId, batch).catch(() => {})
    }

    const handleTimeUpdate = () => {
      if (!activeVideoEl || activeVideoEl.paused || activeVideoEl.ended || activeVideoEl.seeking) {
        return
      }
      const { currentTime, duration, readyState } = activeVideoEl
      if (readyState < 1 || !Number.isFinite(duration) || duration <= 0) return

      const bucket = timeToBucket(currentTime, duration)
      if (!activeSegment) {
        activeSegment = { start: bucket, end: bucket }
      } else if (lastTrackedTime !== null && Math.abs(currentTime - lastTrackedTime) > 3) {
        commitActiveSegment()
        if (pendingIntervals.length >= 20) {
          flushIntervals(false)
        }
        activeSegment = { start: bucket, end: bucket }
      } else if (bucket > activeSegment.end) {
        activeSegment.end = bucket
      }
      lastTrackedTime = currentTime
    }

    const handleSeeking = () => {
      commitActiveSegment()
      if (pendingIntervals.length >= 20) {
        flushIntervals(false)
      }
    }

    const handlePauseOrEnd = () => {
      flushIntervals(false)
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        flushIntervals(true)
      }
    }

    const detachVideo = () => {
      if (!activeVideoEl) return
      activeVideoEl.removeEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.removeEventListener('seeking', handleSeeking)
      activeVideoEl.removeEventListener('pause', handlePauseOrEnd)
      activeVideoEl.removeEventListener('ended', handlePauseOrEnd)
      activeVideoEl = null
    }

    const attachVideo = () => {
      const nextVideo = wrapper.querySelector('video')
      if (nextVideo === activeVideoEl) return
      detachVideo()
      if (!nextVideo) return
      activeVideoEl = nextVideo
      activeVideoEl.addEventListener('timeupdate', handleTimeUpdate)
      activeVideoEl.addEventListener('seeking', handleSeeking)
      activeVideoEl.addEventListener('pause', handlePauseOrEnd)
      activeVideoEl.addEventListener('ended', handlePauseOrEnd)
    }

    attachVideo()
    const observer =
      typeof window !== 'undefined' && typeof window.MutationObserver !== 'undefined'
        ? new window.MutationObserver(() => attachVideo())
        : null
    observer?.observe(wrapper, { childList: true, subtree: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)
    const flushTimer = window.setInterval(() => flushIntervals(false), 25000)

    return () => {
      window.clearInterval(flushTimer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      observer?.disconnect()
      flushIntervals(true)
      detachVideo()
    }
  }, [id, video?._id])

  const handleOpenMiniplayer = useCallback(() => {
    if (!video?._id || !video?.videoFile) return
    const videoEl = playerWrapperRef.current?.querySelector('video')
    const currentTime = Number(videoEl?.currentTime) || 0
    const isPlaying = videoEl ? !videoEl.paused : false
    const volume = typeof videoEl?.volume === 'number' ? videoEl.volume : 1
    const muted = Boolean(videoEl?.muted)
    const playbackRate = typeof videoEl?.playbackRate === 'number' ? videoEl.playbackRate : 1
    if (videoEl && !videoEl.paused) {
      videoEl.pause()
    }
    openMiniplayer({
      videoId: video._id,
      title: video.title,
      channelName: ownerName,
      thumbnail: resolveMediaUrl(video.thumbnail),
      videoUrl: resolveMediaUrl(video.videoFile),
      currentTime,
      isPlaying,
      volume,
      muted,
      playbackRate,
    })
    navigate('/')
  }, [video, ownerName, openMiniplayer, navigate])

  useEffect(() => {
    const handleMiniplayerShortcut = (e) => {
      if (e.key?.toLowerCase() !== 'i' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target
      const tag = target?.tagName
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }
      handleOpenMiniplayer()
    }
    window.addEventListener('keydown', handleMiniplayerShortcut)
    return () => window.removeEventListener('keydown', handleMiniplayerShortcut)
  }, [handleOpenMiniplayer])

  const chaptersEnabled = Boolean(video?.chaptersEnabled)
  const chapters = useMemo(() => {
    if (!chaptersEnabled || !Array.isArray(video?.chapters)) return []
    return [...video.chapters]
      .filter((ch) => ch && String(ch.title || '').trim() && Number.isFinite(Number(ch.startSec)))
      .sort((a, b) => Number(a.startSec) - Number(b.startSec))
  }, [chaptersEnabled, video?.chapters])

  const {
    activeIndex: activeChapterIndex,
    progressEl: chaptersProgressEl,
    observedDuration: chaptersObservedDuration,
    hasChapters,
  } = useActiveChapterIndex(playerWrapperRef, chapters, chaptersEnabled)

  const seekToTimestamp = useCallback((seconds, { scrollToPlayer = false } = {}) => {
    const wrapper = playerWrapperRef.current
    const videoEl = wrapper?.querySelector('video')
    if (!videoEl) return
    const dur = Number(videoEl.duration)
    const clamped =
      Number.isFinite(dur) && dur > 0
        ? Math.max(0, Math.min(dur - 0.1, Number(seconds) || 0))
        : Math.max(0, Number(seconds) || 0)
    try {
      videoEl.currentTime = clamped
      if (videoEl.paused) {
        videoEl.play().catch(() => {})
      }
    } catch {
      void 0
    }
    if (scrollToPlayer) {
      wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [])

  useEffect(() => {
    if (!showSharePopover) return undefined
    const handleOutside = (e) => {
      if (sharePopoverRef.current && !sharePopoverRef.current.contains(e.target)) {
        setShowSharePopover(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setShowSharePopover(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [showSharePopover])

  const handleOpenSharePopover = () => {
    const videoEl = playerWrapperRef.current?.querySelector('video')
    const cur = Math.max(0, Math.floor(Number(videoEl?.currentTime) || 0))
    setShareCurrentSec(cur)
    setShowSharePopover((prev) => !prev)
  }

  const handleShareVideo = async () => {
    try {
      const url = new window.URL(window.location.href)
      if (shareAtCurrentTime && shareCurrentSec > 0) {
        url.searchParams.set('t', String(shareCurrentSec))
      } else {
        url.searchParams.delete('t')
      }
      await navigator.clipboard.writeText(url.toString())
      setShareCopied(true)
      setShowSharePopover(false)
      window.setTimeout(() => setShareCopied(false), 1800)
      toast.success(
        shareAtCurrentTime && shareCurrentSec > 0
          ? `Link copied starting at ${formatSecondsToTimestamp(shareCurrentSec)}.`
          : 'Video link copied to clipboard.'
      )
    } catch {
      toast.error('Unable to copy link.')
    }
  }

  if(loading) return (
    <div className="flex justify-center items-center min-h-96">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#39FF14]"></div>
    </div>
  )
  if(!video) return (
    <div className="max-w-2xl mx-auto bg-[#1C2128]/95 border border-white/10 rounded-2xl p-10 text-center my-8">
      <p className="text-xl font-semibold text-white mb-2">
        {fetchError || 'This video is private or unavailable.'}
      </p>
      <Link
        to="/"
        className="inline-block mt-3 px-4 py-2 rounded-lg border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/10 transition text-sm"
      >
        Back to Home
      </Link>
    </div>
  )

  return (
    <div className="relative overflow-x-clip grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <AnimatePresence>
        {spark && (
          <motion.div
            key={spark.id}
            className="fixed top-0 left-0 z-[80] pointer-events-none"
            initial={{ x: spark.startX, y: spark.startY, scale: 0.6, opacity: 1 }}
            animate={{
              x: spark.startX + spark.deltaX,
              y: spark.startY + spark.deltaY,
              scale: [0.6, 1.1, 0.4],
              opacity: [1, 1, 0],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: 'easeInOut' }}
            onAnimationComplete={() => setSpark(null)}
          >
            <div className="h-3 w-3 rounded-full bg-[#00F0FF] shadow-[0_0_22px_rgba(0,240,255,0.95)]" />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={`relative ${
          isTheaterMode
            ? 'lg:col-span-12 lg:col-start-1 lg:row-start-1 wn-theater-player'
            : 'lg:col-span-8 lg:col-start-1 lg:row-start-1'
        }`}
      >
        {video.thumbnail && (
          <div
            aria-hidden="true"
            className={`wn-ambient-glow pointer-events-none absolute -inset-x-10 -top-8 -bottom-16 z-0 transition-opacity duration-500 ${
              ambientEnabled
                ? 'opacity-65 blur-[56px] sm:blur-[72px] saturate-[1.9] brightness-110 scale-110'
                : 'opacity-0'
            }`}
          >
            <img
              src={resolveMediaUrl(video.thumbnail)}
              alt=""
              className="w-full h-full object-cover"
            />
            <canvas
              ref={ambientCanvasRef}
              width={32}
              height={18}
              aria-hidden="true"
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                ambientHasLiveFrame ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </div>
        )}
        <div ref={playerWrapperRef} className="relative z-10 bg-black rounded-2xl overflow-hidden">
          <StoryboardVideoPlayer
            key={id}
            mediaKey={id}
            src={resolveMediaUrl(video.videoFile)}
            vttUrl={resolvedVttUrl}
            poster={resolveMediaUrl(video.thumbnail)}
            cues={Array.isArray(storyboard?.cues) ? storyboard.cues : []}
            durationSec={Number(video?.duration) || 0}
            onFirstPlay={handleFirstPlay}
          />
          <TimelineOverlay
            containerRef={playerWrapperRef}
            videoId={id}
            reactions={timelineReactions}
            duration={Number(video?.duration) || 0}
            overlayEnabled={overlayEnabled}
            localBurst={localBurst}
          />
          <PlayerControlsPortal
            containerRef={playerWrapperRef}
            isTheater={isTheaterMode}
            onToggleTheater={() => setIsTheaterMode((prev) => !prev)}
            ambientEnabled={ambientEnabled}
            onToggleAmbient={() => setAmbientEnabled((prev) => !prev)}
            onOpenMiniplayer={handleOpenMiniplayer}
            canMiniplayer={Boolean(video?._id && video?.videoFile)}
          />
        </div>
        <MostReplayedHeatmap
          containerRef={playerWrapperRef}
          heatmapData={heatmapData}
          duration={Number(video?.duration) || 0}
          active={Boolean(video?._id)}
        />
        <TimelineInteractionBar
          playerWrapperRef={playerWrapperRef}
          videoId={id}
          isAuthenticated={isAuthenticated}
          totalCount={timelineReactions.length}
          overlayEnabled={overlayEnabled}
          onToggleOverlay={handleToggleOverlay}
          onStampReaction={handleStampReaction}
          onRequireAuth={handleRequireTimelineAuth}
        />
        {hasChapters && (
          <VideoChaptersTrigger
            chapters={chapters}
            activeIndex={activeChapterIndex}
            duration={Number(video?.duration) || 0}
            observedDuration={chaptersObservedDuration}
            progressEl={chaptersProgressEl}
            isOpen={chaptersPanelOpen}
            onToggleOpen={() => setChaptersPanelOpen((prev) => !prev)}
          />
        )}
        {import.meta.env.DEV && (
          <p className="relative z-10 text-xs text-white/55 mt-2">
            Storyboard status: <span className="text-white/85">{storyboardState}</span>
            {resolvedVttUrl ? ' | VTT URL present' : ' | no VTT URL for this video'}
          </p>
        )}
      </div>

      <div className="relative z-10 lg:col-span-8 lg:col-start-1 lg:row-start-2 min-w-0">
        <div className="mb-5">
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <h1 className="font-display tracking-[-0.02em] text-2xl sm:text-3xl font-bold text-white">
              {video.title}
            </h1>
            {video.isPublished === false && (
              <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-500/15 text-amber-300 border border-amber-300/40">
                Unpublished
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div className="flex items-center gap-3.5">
              {ownerUsername ? (
                <Link to={`/channel/${ownerUsername}`} className="shrink-0">
                  <img
                    src={getAvatarSrc(ownerAvatar, ownerName)}
                    alt={ownerName}
                    className="w-11 h-11 rounded-full object-cover border border-white/15 hover:border-[#00F0FF] transition"
                  />
                </Link>
              ) : (
                <img
                  src={getAvatarSrc(ownerAvatar, ownerName)}
                  alt={ownerName}
                  className="w-11 h-11 rounded-full object-cover border border-white/15"
                />
              )}
              <div>
                {ownerUsername ? (
                  <Link to={`/channel/${ownerUsername}`} className="font-semibold text-white hover:text-[#00F0FF] transition">
                    {ownerName}
                  </Link>
                ) : (
                  <span className="font-semibold text-white">{ownerName}</span>
                )}
                <p className="text-xs text-white/60 tabular-nums">
                  {ownerSubscribers} {ownerSubscribers === 1 ? 'subscriber' : 'subscribers'}
                </p>
              </div>
              {isAuthenticated && isOwnVideo && (
                <Link
                  to="/profile"
                  className="ml-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border border-white/10 bg-white/[0.06] text-white/90 hover:bg-white/[0.11] hover:border-[#00F0FF]/45 transition"
                >
                  Edit Video
                </Link>
              )}
              {isAuthenticated && !isOwnVideo && (
                <motion.button
                  layout
                  ref={subscribeButtonRef}
                  onClick={handleToggleSubscription}
                  disabled={subscribing}
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                  className={`relative overflow-hidden ml-2 inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-semibold border transition-colors disabled:opacity-50 ${
                    isSubscribed
                      ? 'bg-white/[0.08] text-white border-[#39FF14]/35 hover:bg-white/[0.13]'
                      : 'bg-white text-[#080A0C] border-white hover:bg-white/90'
                  }`}
                >
                  <AnimatePresence initial={false}>
                    {subscribeBurstKey > 0 && isSubscribed && (
                      <motion.span
                        key={`sweep-${subscribeBurstKey}`}
                        aria-hidden="true"
                        initial={{ x: '-120%', opacity: 1 }}
                        animate={{ x: '120%', opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.55, ease: [0.23, 1, 0.32, 1] }}
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(110deg, transparent 20%, rgba(57,255,20,0.35) 45%, rgba(0,240,255,0.45) 55%, transparent 80%)',
                        }}
                      />
                    )}
                  </AnimatePresence>
                  <AnimatePresence mode="popLayout" initial={false}>
                    {isSubscribed && (
                      <motion.svg
                        key={`bell-${subscribeBurstKey}`}
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                        className="w-4 h-4 relative z-10 shrink-0 text-[#39FF14]"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <motion.g
                          style={{ transformOrigin: '50% 10%' }}
                          animate={
                            subscribeBurstKey > 0
                              ? { rotate: [0, -20, 18, -12, 8, 0] }
                              : { rotate: 0 }
                          }
                          transition={{ duration: 0.52, ease: [0.23, 1, 0.32, 1] }}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                          />
                        </motion.g>
                        {subscribeBurstKey > 0 && (
                          <>
                            <motion.path
                              strokeLinecap="round"
                              strokeWidth={1.8}
                              stroke="#00F0FF"
                              d="M4.2 8.2a5.5 5.5 0 00-1.1 3.3"
                              initial={{ pathLength: 0, opacity: 0 }}
                              animate={{ pathLength: [0, 1, 1], opacity: [0, 1, 0] }}
                              transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
                            />
                            <motion.path
                              strokeLinecap="round"
                              strokeWidth={1.8}
                              stroke="#00F0FF"
                              d="M19.8 8.2a5.5 5.5 0 011.1 3.3"
                              initial={{ pathLength: 0, opacity: 0 }}
                              animate={{ pathLength: [0, 1, 1], opacity: [0, 1, 0] }}
                              transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
                            />
                          </>
                        )}
                      </motion.svg>
                    )}
                  </AnimatePresence>
                  <span className="relative z-10 inline-flex h-5 items-center overflow-hidden">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={isSubscribed ? 'subscribed' : 'subscribe'}
                        initial={{ y: isSubscribed ? 12 : -12, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: isSubscribed ? -12 : 12, opacity: 0 }}
                        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                        className="inline-block"
                      >
                        {subscribing ? 'Please wait...' : isSubscribed ? 'Subscribed' : 'Subscribe'}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </motion.button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <motion.button
                type="button"
                onClick={handleToggleVideoLike}
                disabled={togglingVideoLike}
                aria-pressed={videoLiked}
                whileTap={{ scale: 0.93 }}
                transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                className={`relative overflow-visible inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  videoLiked
                    ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/60 shadow-[0_0_16px_rgba(0,240,255,0.2)]'
                    : 'bg-white/[0.06] text-white/90 border-white/10 hover:bg-white/[0.11] hover:border-[#00F0FF]/45'
                }`}
              >
                <AnimatePresence initial={false}>
                  {likeBurstKey > 0 && videoLiked && (
                    <motion.span
                      key={`flash-${likeBurstKey}`}
                      aria-hidden="true"
                      initial={{ opacity: 0.35 }}
                      animate={{ opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
                      className="pointer-events-none absolute inset-0 rounded-full bg-[#39FF14]/30"
                    />
                  )}
                </AnimatePresence>
                <span className="relative inline-flex items-center justify-center">
                  <AnimatePresence initial={false}>
                    {likeBurstKey > 0 && videoLiked && (
                      <motion.svg
                        key={`burst-${likeBurstKey}`}
                        aria-hidden="true"
                        viewBox="0 0 48 48"
                        className="pointer-events-none absolute w-11 h-11 overflow-visible"
                      >
                        <motion.circle
                          cx="24"
                          cy="24"
                          r="12"
                          fill="none"
                          stroke="#00F0FF"
                          strokeWidth="1.8"
                          style={{ transformOrigin: '24px 24px' }}
                          initial={{ scale: 0.35, opacity: 0.85 }}
                          animate={{ scale: 1.9, opacity: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.42, ease: [0.23, 1, 0.32, 1] }}
                        />
                        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => {
                          const rad = (deg * Math.PI) / 180
                          const x1 = 24 + Math.cos(rad) * 10
                          const y1 = 24 + Math.sin(rad) * 10
                          const x2 = 24 + Math.cos(rad) * 20
                          const y2 = 24 + Math.sin(rad) * 20
                          return (
                            <motion.line
                              key={deg}
                              x1={x1}
                              y1={y1}
                              x2={x2}
                              y2={y2}
                              stroke={idx % 2 === 0 ? '#39FF14' : '#00F0FF'}
                              strokeWidth="2"
                              strokeLinecap="round"
                              initial={{ pathLength: 0, opacity: 1 }}
                              animate={{ pathLength: [0, 1, 0], opacity: [1, 1, 0] }}
                              transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                            />
                          )
                        })}
                      </motion.svg>
                    )}
                  </AnimatePresence>
                  <motion.svg
                    style={{ transformOrigin: '20% 80%' }}
                    animate={
                      likeBurstKey > 0 && videoLiked
                        ? { rotate: [0, -24, 8, 0], scale: [1, 0.82, 1.24, 1] }
                        : { rotate: 0, scale: 1 }
                    }
                    transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                    className="w-4 h-4 relative z-10"
                    fill={videoLiked ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.9}
                      d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14zM7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3"
                    />
                  </motion.svg>
                </span>
                <span className="relative inline-flex overflow-hidden h-5 items-center tabular-nums">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={videoLikesCount}
                      initial={{ y: likeDirection > 0 ? 12 : -12, opacity: 0 }}
                      animate={{ y: 0, opacity: 1 }}
                      exit={{ y: likeDirection > 0 ? -12 : 12, opacity: 0 }}
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="inline-block"
                    >
                      {videoLikesCount}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </motion.button>

              <motion.button
                type="button"
                onClick={openPlaylistModal}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border border-white/10 bg-white/[0.06] text-white/90 hover:bg-white/[0.11] hover:border-[#00F0FF]/45 transition-colors"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {justSavedPlaylist ? (
                    <motion.svg
                      key="saved-icon"
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.75, opacity: 0 }}
                      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                      className="w-4 h-4 text-[#00FF94]"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                    </motion.svg>
                  ) : (
                    <motion.svg
                      key="save-icon"
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.85, opacity: 0 }}
                      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                    </motion.svg>
                  )}
                </AnimatePresence>
                <span>{justSavedPlaylist ? 'Saved' : 'Save'}</span>
              </motion.button>

              <div className="relative" ref={sharePopoverRef}>
                <motion.button
                  type="button"
                  onClick={handleOpenSharePopover}
                  aria-expanded={showSharePopover}
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border border-white/10 bg-white/[0.06] text-white/90 hover:bg-white/[0.11] hover:border-[#00F0FF]/45 transition-colors"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {shareCopied ? (
                      <motion.svg
                        key="copied-icon"
                        initial={{ scale: 0.75, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.75, opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                        className="w-4 h-4 text-[#00FF94]"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                      </motion.svg>
                    ) : (
                      <motion.svg
                        key="share-icon"
                        initial={{ scale: 0.85, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.85, opacity: 0 }}
                        transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M15 8l5-5m0 0l-5-5m5 5H9a6 6 0 00-6 6v4" />
                      </motion.svg>
                    )}
                  </AnimatePresence>
                  <span>{shareCopied ? 'Copied' : 'Share'}</span>
                </motion.button>

                <AnimatePresence>
                  {showSharePopover && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -4 }}
                      transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                      className="origin-top-right absolute right-0 mt-2 w-60 rounded-xl border border-white/15 bg-[#12161C]/95 backdrop-blur-md p-3 shadow-[0_14px_34px_rgba(0,0,0,0.55)] z-30"
                    >
                      <label className="flex items-center gap-2.5 text-xs text-white/85 cursor-pointer select-none mb-2.5">
                        <input
                          type="checkbox"
                          checked={shareAtCurrentTime}
                          onChange={(e) => setShareAtCurrentTime(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-white/25 bg-white/10 accent-[#39FF14]"
                        />
                        <span>
                          Start at{' '}
                          <span className="font-mono tabular-nums text-[#00F0FF]">
                            {formatSecondsToTimestamp(shareCurrentSec)}
                          </span>
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={handleShareVideo}
                        className="w-full py-1.5 px-3 rounded-lg bg-[#39FF14] text-[#080A0C] text-xs font-semibold hover:brightness-110 transition"
                      >
                        Copy link
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

            </div>
          </div>

          {hasActiveBounty && (
            <div className="relative mb-4 rounded-xl border border-[#00F0FF]/35 bg-[#021118]/70 p-4">
              <div className="flex items-center justify-between gap-3 mb-2">
                <p className="text-xs tracking-[0.14em] uppercase text-[#00F0FF]">Bounty Pulse</p>
                <p className="text-xs text-white/75">{bountyCurrentSubscribers}/{bountyTargetSubscribers} supporters</p>
              </div>
              <p className="text-sm text-white/85 mb-3">{bountyName}</p>
              <motion.div
                ref={bountyBarRef}
                className="h-3 rounded-full bg-black/40 border border-[#00F0FF]/20 overflow-hidden"
                animate={{ scale: bountyPulse ? 1.03 : 1 }}
                transition={{ duration: 0.22 }}
              >
                <motion.div
                  className="h-full bg-[linear-gradient(90deg,#00F0FF_0%,#39FF14_100%)]"
                  animate={{ width: `${bountyProgress}%` }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                />
              </motion.div>
              <AnimatePresence>
                {showBountyToast && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24 }}
                    className="absolute -top-3 right-4 rounded-md border border-[#00F0FF]/35 bg-[#03212f] px-2.5 py-1 text-xs font-medium text-[#8CF8FF] shadow-[0_0_18px_rgba(0,240,255,0.35)]"
                  >
                    +1 Subscriber
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {(() => {
            const rawDescription = video.description || ''
            const isLongDescription =
              rawDescription.length > 180 || rawDescription.split('\n').length > 3
            return (
              <div className="mt-4 rounded-xl border border-white/10 bg-[#12161C] p-4">
                <div className="flex items-center gap-3 text-xs font-medium text-white/75 mb-2 tabular-nums">
                  <span>{Number(video.views || 0).toLocaleString()} views</span>
                  <span className="text-white/40">•</span>
                  <span>{formatRelativeDate(video.createdAt)}</span>
                </div>
                <p
                  className={`text-sm text-white/85 whitespace-pre-wrap break-words ${
                    !descriptionExpanded && isLongDescription ? 'line-clamp-3' : ''
                  }`}
                >
                  <TimestampText
                    text={rawDescription}
                    duration={Number(video?.duration) || 0}
                    onSeek={(sec) => seekToTimestamp(sec, { scrollToPlayer: true })}
                    renderText={renderDescriptionWithHashtags}
                  />
                </p>
                {isLongDescription && (
                  <button
                    type="button"
                    onClick={() => setDescriptionExpanded((prev) => !prev)}
                    className="mt-2 text-xs font-semibold text-[#00F0FF] hover:underline"
                  >
                    {descriptionExpanded ? 'Show less' : 'Show more'}
                  </button>
                )}
              </div>
            )
          })()}
        </div>

        {/* Comments Section */}
        <div className="bg-[#12161C] border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
          <h2 className="font-display tracking-[-0.02em] text-xl font-bold text-white mb-6 tabular-nums">
            {comments.length} Comments
          </h2>

          {/* Add Comment */}
          {isAuthenticated ? (
            <form onSubmit={handleAddComment} className="mb-6 pb-6 border-b border-white/10">
              <div className="flex gap-3.5">
                <img
                  src={getAvatarSrc(user?.avatar, user?.fullName)}
                  alt={user?.fullName}
                  className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                />
                <div className="flex-1">
                  <textarea
                    value={commentText}
                    onFocus={() => setComposerFocused(true)}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add a comment..."
                    rows={composerFocused || commentText.trim() ? 2 : 1}
                    className="w-full px-1 py-2 bg-transparent border-b border-white/15 text-white placeholder:text-white/45 focus:outline-none focus:border-[#00F0FF] resize-none text-sm transition"
                  />
                  {(composerFocused || commentText.trim().length > 0 || showEmojiPicker) && (
                    <div className="flex items-center justify-between gap-2 mt-2.5">
                      <div className="relative flex items-center gap-2">
                        <AnimatePresence>
                          {emojiBurst && (
                            <motion.div
                              key={emojiBurst.id}
                              aria-hidden="true"
                              initial={{ y: -6, scale: 0.9, opacity: 1 }}
                              animate={{ y: -42, scale: 1.25, opacity: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.65, ease: [0.23, 1, 0.32, 1] }}
                              onAnimationComplete={() => setEmojiBurst(null)}
                              className="pointer-events-none absolute -top-3 left-6 z-30"
                            >
                              <AnimatedEmoji emoji={emojiBurst.emoji} size={26} />
                            </motion.div>
                          )}
                        </AnimatePresence>
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white/85 border border-white/15 bg-white/5 rounded-lg hover:bg-white/10 transition"
                        >
                          <AnimatedEmoji emoji="😀" size={16} />
                          <span>Emoji</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const videoEl = playerWrapperRef.current?.querySelector('video')
                            const sec = Math.max(0, Math.floor(Number(videoEl?.currentTime) || 0))
                            const stamp = formatSecondsToTimestamp(sec)
                            setCommentText((prev) => {
                              if (!prev) return `${stamp} `
                              const needsLeadingSpace = !/\s$/.test(prev)
                              return `${prev}${needsLeadingSpace ? ' ' : ''}${stamp} `
                            })
                          }}
                          title="Insert current video timestamp"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-mono font-medium text-[#00F0FF] border border-[#00F0FF]/25 bg-[#00F0FF]/10 rounded-lg hover:bg-[#00F0FF]/15 transition"
                        >
                          <span>+ Timestamp</span>
                        </button>
                        <AnimatePresence>
                          {showEmojiPicker && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95, y: -4 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95, y: -4 }}
                              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                              className="origin-top-left absolute z-20 mt-2 p-2 w-60 rounded-xl border border-white/15 bg-[#1C2128] shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
                            >
                              <div className="grid grid-cols-7 gap-1">
                                {CURATED_EMOJIS.map((emoji) => (
                                  <motion.button
                                    key={emoji}
                                    type="button"
                                    whileHover={{ scale: 1.22 }}
                                    whileTap={{ scale: 0.92 }}
                                    transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                                    onClick={() => handleAddEmoji(emoji)}
                                    className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-white/10"
                                  >
                                    <AnimatedEmoji emoji={emoji} size={22} />
                                  </motion.button>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCommentText('')
                            setShowEmojiPicker(false)
                            setComposerFocused(false)
                          }}
                          className="px-3.5 py-1.5 text-sm text-white/80 hover:bg-white/10 rounded-lg transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={submittingComment || !commentText.trim()}
                          className="px-4 py-1.5 text-sm font-semibold bg-[#39FF14] text-black rounded-lg hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Comment
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </form>
          ) : (
            <p className="text-white/70 text-sm mb-6 pb-6 border-b border-white/10">
              Sign in to comment on this video
            </p>
          )}

          {/* Comments List */}
          <div className="space-y-3">
            {comments.map((comment) => (
              <div key={comment._id} className="flex gap-3.5 rounded-xl p-3 hover:bg-white/[0.03] transition">
                {(() => {
                  const commentOwner = resolveOwnerData(comment)
                  const commentOwnerName = commentOwner.fullName || commentOwner.username || 'Unknown user'
                  return (
                    <>
                <img 
                  src={getAvatarSrc(commentOwner.avatar, commentOwnerName)}
                  alt={commentOwnerName}
                  className="w-10 h-10 rounded-full object-cover"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-white">{commentOwnerName}</span>
                    <span
                      title={new Date(comment.createdAt).toLocaleString()}
                      className="text-xs text-white/55"
                    >
                      {formatRelativeDate(comment.createdAt)}
                    </span>
                  </div>
                  <p className="text-white/85 mt-1">
                    <TimestampText
                      text={comment.content}
                      duration={Number(video?.duration) || 0}
                      onSeek={(sec) => seekToTimestamp(sec, { scrollToPlayer: true })}
                      renderText={(chunk) => <AnimatedEmojiText text={chunk} size={18} />}
                    />
                  </p>
                  <div className="mt-2">
                    <motion.button
                      type="button"
                      onClick={() => handleToggleCommentLike(comment._id)}
                      disabled={likingCommentIds.includes(comment._id)}
                      aria-pressed={Boolean(comment.isLiked)}
                      whileTap={{ scale: 0.92 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 28 }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                        comment.isLiked
                          ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/50'
                          : 'bg-white/[0.05] text-white/70 border-white/10 hover:text-white hover:bg-white/[0.1]'
                      }`}
                    >
                      <motion.svg
                        style={{ transformOrigin: '20% 80%' }}
                        animate={
                          comment.isLiked
                            ? { rotate: [0, -24, 8, 0], scale: [1, 0.82, 1.24, 1] }
                            : { rotate: 0, scale: 1 }
                        }
                        transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                        className="w-3.5 h-3.5"
                        fill={comment.isLiked ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.9}
                          d="M14 9V5a3 3 0 00-3-3l-4 9v11h11.28a2 2 0 002-1.7l1.38-9a2 2 0 00-2-2.3H14zM7 22H4a2 2 0 01-2-2v-7a2 2 0 012-2h3"
                        />
                      </motion.svg>
                      <span className="tabular-nums">{Number(comment.likesCount) || 0}</span>
                    </motion.button>
                  </div>
                </div>
                    </>
                  )
                })()}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`relative z-10 self-start min-w-0 space-y-4 ${
          isTheaterMode
            ? 'lg:col-span-4 lg:col-start-9 lg:row-start-2'
            : 'lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2'
        }`}
      >
        {hasChapters && (
          <VideoChaptersPanel
            chapters={chapters}
            activeIndex={activeChapterIndex}
            cues={Array.isArray(storyboard?.cues) ? storyboard.cues : []}
            vttUrl={resolvedVttUrl}
            fallbackThumbnail={getOptimizedThumbnail(video?.thumbnail)}
            isOpen={chaptersPanelOpen}
            onClose={() => setChaptersPanelOpen(false)}
            onSeek={(sec) => seekToTimestamp(sec)}
          />
        )}
        <div className="bg-[#12161C] border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-4 sticky top-20">
          <h3 className="font-sora font-bold text-lg text-white mb-4">Up Next</h3>
          {loadingRecommended ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="flex gap-3 p-2 rounded-xl">
                  <div className="w-40 shrink-0 aspect-video rounded-lg wn-shimmer" />
                  <div className="flex-1 space-y-2 py-1">
                    <div className="h-3.5 w-full rounded wn-shimmer" />
                    <div className="h-3 w-2/3 rounded wn-shimmer" />
                    <div className="h-3 w-1/2 rounded wn-shimmer" />
                  </div>
                </div>
              ))}
            </div>
          ) : recommendedVideos.length === 0 ? (
            <div className="text-center py-8 text-white/60 text-sm">
              <p>No recommended videos yet</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {recommendedVideos.map((recommendedVideo) => {
                const recommendedOwner = resolveOwnerData(recommendedVideo)
                const recommendedOwnerName =
                  recommendedOwner.fullName || recommendedOwner.username || 'Unknown creator'

                return (
                  <Link
                    to={`/watch/${recommendedVideo._id}`}
                    key={recommendedVideo._id}
                    className="block group rounded-xl p-2 hover:bg-white/[0.05] transition"
                  >
                    <div className="flex gap-3">
                      <div className="w-40 shrink-0 rounded-lg overflow-hidden bg-black">
                        <HoverVideoPreview
                          thumbnailUrl={getOptimizedThumbnail(recommendedVideo.thumbnail)}
                          videoUrl={recommendedVideo.videoFile}
                          alt={recommendedVideo.title}
                          duration={recommendedVideo.duration}
                          resumeRatio={getResumeRatio(recommendedVideo._id)}
                          badgeClassName="bottom-1.5 right-1.5 text-[10px]"
                          imgClassName="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-medium text-sm text-white line-clamp-2 group-hover:text-[#00F0FF] transition">
                          {recommendedVideo.title}
                        </h4>
                        <p className="text-xs text-white/65 truncate mt-1">{recommendedOwnerName}</p>
                        <p className="text-xs text-white/55 truncate mt-0.5">
                          {formatCompactViews(recommendedVideo.views || 0)}
                        </p>
                      </div>
                    </div>
                  </Link>
                )
              })}
            </div>
          )}
        </div>
      </aside>
      {showPlaylistModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md bg-[#1C2128] border border-white/15 rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white">Save to playlist</h3>
              <button
                type="button"
                onClick={() => setShowPlaylistModal(false)}
                className="text-white/60 hover:text-white text-sm px-2 py-1"
              >
                Close
              </button>
            </div>

            {playlistModalError && (
              <p className="text-xs text-rose-300 mb-3">{playlistModalError}</p>
            )}

            {loadingPlaylists ? (
              <div className="py-6 text-center text-white/60 text-sm">Loading playlists...</div>
            ) : userPlaylists.length === 0 ? (
              <div className="py-4 text-center text-white/60 text-sm">
                No playlists yet. Create one below.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1 mb-4">
                {userPlaylists.map((playlist) => {
                  const isIncluded = Array.isArray(playlist.videos)
                    ? playlist.videos.some((vId) => String(vId) === String(id))
                    : false
                  const isBusy = togglingPlaylistIds.includes(playlist._id)
                  return (
                    <label
                      key={playlist._id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isIncluded}
                          disabled={isBusy}
                          onChange={() => handleToggleVideoInPlaylist(playlist._id, isIncluded)}
                          className="h-4 w-4 accent-[#00F0FF] rounded"
                        />
                        <span className="text-sm text-white truncate">{playlist.name}</span>
                      </div>
                      <span className="text-xs text-white/50 shrink-0">
                        {playlist.videosCount ?? (playlist.videos?.length || 0)} videos
                      </span>
                    </label>
                  )
                })}
              </div>
            )}

            <form onSubmit={handleCreatePlaylistAndSave} className="pt-4 border-t border-white/10 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#00F0FF]">
                Create new playlist
              </p>
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                placeholder="Playlist name"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white placeholder-white/40 focus:outline-none focus:border-[#00F0FF]"
              />
              <input
                type="text"
                value={newPlaylistDesc}
                onChange={(e) => setNewPlaylistDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white placeholder-white/40 focus:outline-none focus:border-[#00F0FF]"
              />
              <button
                type="submit"
                disabled={creatingPlaylist || !newPlaylistName.trim()}
                className="w-full py-2 rounded-lg text-sm font-semibold bg-[#39FF14] text-black hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatingPlaylist ? 'Creating...' : 'Create & Save'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

