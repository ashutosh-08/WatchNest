import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { videoService, commentService, subscriptionService, likeService, playlistService } from '../services/api.service'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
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
  const { user, isAuthenticated, loading: authLoading } = useAuth()
  const toast = useToast()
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
  const [comments, setComments] = useState([])
  const [loading,setLoading]=useState(true)
  const [fetchError, setFetchError] = useState('')
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)
  const [composerFocused, setComposerFocused] = useState(false)
  const [likeBurstKey, setLikeBurstKey] = useState(0)
  const [shareCopied, setShareCopied] = useState(false)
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
      setVideo(null)
      setVideoLiked(false)
      setVideoLikesCount(0)
      setIsSubscribed(false)
      setOwnerSubscribersCount(0)
      setStoryboard(null)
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
    if (days < 30) return `${days}d ago`
    if (days < 365) return `${Math.floor(days / 30)}mo ago`
    return `${Math.floor(days / 365)}y ago`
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

  const handleShareVideo = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1800)
      toast.success('Video link copied to clipboard.')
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
        </div>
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
              {isAuthenticated && !isOwnVideo && (
                <motion.button
                  ref={subscribeButtonRef}
                  onClick={handleToggleSubscription}
                  disabled={subscribing}
                  whileTap={{ scale: 0.95 }}
                  className={`relative overflow-hidden ml-2 px-5 py-2 rounded-full text-sm font-semibold transition disabled:opacity-50 ${
                    isSubscribed
                      ? 'bg-[#39FF14]/15 text-[#39FF14] border border-[#39FF14]/60 shadow-[0_0_20px_rgba(57,255,20,0.24)]'
                      : hasActiveBounty
                        ? 'bg-transparent text-[#00F0FF] border border-[#00F0FF]/70 hover:bg-[#00F0FF]/10'
                        : 'bg-[#39FF14] text-black hover:brightness-110'
                  }`}
                >
                  <motion.span
                    initial={false}
                    animate={{ y: isSubscribed ? -44 : 0 }}
                    className="block"
                  >
                    {subscribing ? 'Please wait...' : 'Subscribe'}
                  </motion.span>
                  <motion.span
                    initial={{ y: 44 }}
                    animate={{ y: isSubscribed ? -23 : 44 }}
                    className="absolute left-0 right-0 text-center text-white"
                  >
                    Supporter
                  </motion.span>
                  {isSubscribed && (
                    <motion.div
                      layoutId="supporter-glow"
                      className="absolute inset-0 bg-[#39FF14]"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 0.18 }}
                      transition={{ duration: 0.28 }}
                    />
                  )}
                </motion.button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleVideoLike}
                disabled={togglingVideoLike}
                aria-pressed={videoLiked}
                className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed ${
                  videoLiked
                    ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/60 shadow-[0_0_16px_rgba(0,240,255,0.2)]'
                    : 'bg-white/[0.06] text-white/90 border-white/10 hover:bg-white/[0.11] hover:border-[#00F0FF]/45'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {likeBurstKey > 0 && videoLiked && (
                    <span
                      key={likeBurstKey}
                      aria-hidden="true"
                      className="wn-like-burst pointer-events-none absolute inset-0 rounded-full border-2 border-[#39FF14]"
                    />
                  )}
                  <svg
                    key={videoLiked ? `liked-${likeBurstKey}` : 'unliked'}
                    className={`w-4 h-4 ${videoLiked ? 'wn-like-pop' : ''}`}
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
                  </svg>
                </span>
                <span className="tabular-nums">{videoLikesCount}</span>
              </button>

              <button
                type="button"
                onClick={openPlaylistModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border border-white/10 bg-white/[0.06] text-white/90 hover:bg-white/[0.11] hover:border-[#00F0FF]/45 active:scale-95 transition"
              >
                {justSavedPlaylist ? (
                  <svg className="w-4 h-4 text-[#00FF94] wn-like-pop" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                  </svg>
                )}
                <span>{justSavedPlaylist ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                onClick={handleShareVideo}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-sm border border-white/10 bg-white/[0.06] text-white/90 hover:bg-white/[0.11] hover:border-[#00F0FF]/45 active:scale-95 transition"
              >
                {shareCopied ? (
                  <svg className="w-4 h-4 text-[#00FF94] wn-like-pop" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M15 8l5-5m0 0l-5-5m5 5H9a6 6 0 00-6 6v4" />
                  </svg>
                )}
                <span>{shareCopied ? 'Copied' : 'Share'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAmbientEnabled((prev) => !prev)}
                aria-pressed={ambientEnabled}
                title="Ambient glow"
                className={`group relative inline-flex items-center justify-center p-2.5 rounded-full border active:scale-95 transition ${
                  ambientEnabled
                    ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/55'
                    : 'bg-white/[0.06] text-white/80 border-white/10 hover:bg-white/[0.11] hover:border-[#00F0FF]/45'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.9}
                    d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364l-1.414 1.414M7.05 16.95l-1.414 1.414m12.728 0l-1.414-1.414M7.05 7.05L5.636 5.636M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                  />
                </svg>
                <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md bg-[#1C2128] border border-white/10 text-[11px] text-white whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition">
                  Ambient glow
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsTheaterMode((prev) => !prev)}
                aria-pressed={isTheaterMode}
                title="Theater mode (T)"
                className={`group relative hidden lg:inline-flex items-center justify-center p-2.5 rounded-full border active:scale-95 transition ${
                  isTheaterMode
                    ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/55'
                    : 'bg-white/[0.06] text-white/80 border-white/10 hover:bg-white/[0.11] hover:border-[#00F0FF]/45'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="3" y="6" width="18" height="12" rx="2" strokeWidth={1.9} />
                </svg>
                <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md bg-[#1C2128] border border-white/10 text-[11px] text-white whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 transition">
                  Theater mode (T)
                </span>
              </button>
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
                  {rawDescription || 'No description provided.'}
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
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setShowEmojiPicker((prev) => !prev)}
                          className="px-3 py-1.5 text-xs font-medium text-white/85 border border-white/15 bg-white/5 rounded-lg hover:bg-white/10 transition"
                        >
                          😀 Emoji
                        </button>
                        {showEmojiPicker && (
                          <div className="absolute z-20 mt-2 p-2 w-52 rounded-xl border border-white/15 bg-[#1C2128] shadow-[0_12px_30px_rgba(0,0,0,0.45)]">
                            <div className="grid grid-cols-6 gap-1">
                              {COMMENT_EMOJIS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => handleAddEmoji(emoji)}
                                  className="h-8 w-8 rounded hover:bg-white/10 transition"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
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
                    <span className="text-xs text-white/55">
                      {new Date(comment.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-white/85 mt-1">{comment.content}</p>
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => handleToggleCommentLike(comment._id)}
                      disabled={likingCommentIds.includes(comment._id)}
                      aria-pressed={Boolean(comment.isLiked)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border active:scale-95 transition disabled:opacity-50 disabled:cursor-not-allowed ${
                        comment.isLiked
                          ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/50'
                          : 'bg-white/[0.05] text-white/70 border-white/10 hover:text-white hover:bg-white/[0.1]'
                      }`}
                    >
                      <svg
                        className={`w-3.5 h-3.5 ${comment.isLiked ? 'wn-like-pop' : ''}`}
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
                      </svg>
                      <span className="tabular-nums">{Number(comment.likesCount) || 0}</span>
                    </button>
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
        className={`relative z-10 self-start min-w-0 ${
          isTheaterMode
            ? 'lg:col-span-4 lg:col-start-9 lg:row-start-2'
            : 'lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2'
        }`}
      >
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
                      <div className="relative w-40 shrink-0 aspect-video rounded-lg overflow-hidden bg-black">
                        <img
                          src={recommendedVideo.thumbnail || '/placeholder.png'}
                          alt={recommendedVideo.title}
                          className="w-full h-full object-cover object-center group-hover:scale-105 transition duration-300"
                        />
                        {Number(recommendedVideo.duration) > 0 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono rounded bg-black/80 text-white border border-white/10">
                            {formatDuration(recommendedVideo.duration)}
                          </span>
                        )}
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

