import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const MiniplayerContext = createContext(null)

export function MiniplayerProvider({ children }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [activeVideo, setActiveVideo] = useState(null)
  const handoffRef = useRef(null)
  const progressRef = useRef({ currentTime: 0, isPlaying: false })
  const prevPathnameRef = useRef(pathname)

  useEffect(() => {
    const prev = prevPathnameRef.current
    prevPathnameRef.current = pathname
    if (pathname.startsWith('/watch/') && pathname !== prev) {
      setActiveVideo(null)
    }
  }, [pathname])

  const openMiniplayer = useCallback((payload) => {
    if (!payload?.videoId || !payload?.videoUrl) return
    handoffRef.current = null
    progressRef.current = {
      currentTime: Number(payload.currentTime) || 0,
      isPlaying: Boolean(payload.isPlaying),
    }
    setActiveVideo({
      videoId: String(payload.videoId),
      title: payload.title || 'Untitled Video',
      channelName: payload.channelName || '',
      thumbnail: payload.thumbnail || '',
      videoUrl: payload.videoUrl,
      currentTime: Number(payload.currentTime) || 0,
      isPlaying: Boolean(payload.isPlaying),
      volume:
        typeof payload.volume === 'number' && Number.isFinite(payload.volume)
          ? Math.max(0, Math.min(1, payload.volume))
          : 1,
      muted: Boolean(payload.muted),
      playbackRate:
        typeof payload.playbackRate === 'number' && Number.isFinite(payload.playbackRate)
          ? payload.playbackRate
          : 1,
    })
  }, [])

  const closeMiniplayer = useCallback(() => {
    setActiveVideo(null)
  }, [])

  const expandMiniplayer = useCallback(
    (snapshot) => {
      const targetId = snapshot?.videoId || activeVideo?.videoId
      if (!targetId) return
      handoffRef.current = {
        videoId: String(targetId),
        currentTime: Number(snapshot?.currentTime ?? progressRef.current.currentTime) || 0,
        isPlaying: Boolean(snapshot?.isPlaying ?? progressRef.current.isPlaying),
      }
      setActiveVideo(null)
      navigate(`/watch/${targetId}`)
    },
    [activeVideo?.videoId, navigate]
  )

  const peekHandoff = useCallback((videoId) => {
    const current = handoffRef.current
    if (!current || String(current.videoId) !== String(videoId)) return null
    return current
  }, [])

  const consumeHandoff = useCallback((videoId) => {
    const current = handoffRef.current
    if (!current || String(current.videoId) !== String(videoId)) return null
    handoffRef.current = null
    return current
  }, [])

  const updateProgress = useCallback((currentTime, isPlaying) => {
    progressRef.current = {
      currentTime: Number(currentTime) || 0,
      isPlaying: Boolean(isPlaying),
    }
  }, [])

  const value = useMemo(
    () => ({
      activeVideo,
      openMiniplayer,
      closeMiniplayer,
      expandMiniplayer,
      peekHandoff,
      consumeHandoff,
      updateProgress,
    }),
    [
      activeVideo,
      openMiniplayer,
      closeMiniplayer,
      expandMiniplayer,
      peekHandoff,
      consumeHandoff,
      updateProgress,
    ]
  )

  return <MiniplayerContext.Provider value={value}>{children}</MiniplayerContext.Provider>
}

export function useMiniplayer() {
  const ctx = useContext(MiniplayerContext)
  if (!ctx) {
    throw new Error('useMiniplayer must be used within MiniplayerProvider')
  }
  return ctx
}
