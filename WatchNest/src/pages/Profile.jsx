import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { videoService, likeService, playlistService } from '../services/api.service'
import VideoCard from '../components/VideoCard'
import { VideoGridSkeleton } from '../components/VideoCardSkeleton'
import EditVideoModal from '../components/EditVideoModal'
import { getOptimizedThumbnail } from '../utils/media'
import { formatSecondsToTimestamp } from '../utils/timestamps'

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

const formatCompactNumber = (num = 0) => {
  const safe = Number(num) || 0
  if (safe >= 1000000) return `${(safe / 1000000).toFixed(1)}M`
  if (safe >= 1000) return `${(safe / 1000).toFixed(1)}K`
  return safe.toLocaleString()
}

const TABS = [
  { id: 'videos', label: 'My Videos' },
  { id: 'liked', label: 'Liked Videos' },
  { id: 'playlists', label: 'Playlists' },
]

export default function Profile() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [videos, setVideos] = useState([])
  const [loadingVideos, setLoadingVideos] = useState(true)
  const [videoError, setVideoError] = useState('')
  const [retryingIds, setRetryingIds] = useState([])
  const [togglingPublishIds, setTogglingPublishIds] = useState([])
  const [deletingIds, setDeletingIds] = useState([])
  const [visibilityFilter, setVisibilityFilter] = useState('all')
  const [sortBy, setSortBy] = useState('newest')
  const [titleQuery, setTitleQuery] = useState('')
  const [openMenuId, setOpenMenuId] = useState(null)
  const [editingVideo, setEditingVideo] = useState(null)
  const [pendingDeleteVideo, setPendingDeleteVideo] = useState(null)
  const menuContainerRef = useRef(null)

  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get('tab')
    return tab === 'liked' || tab === 'playlists' ? tab : 'videos'
  })
  const [likedVideos, setLikedVideos] = useState([])
  const [loadingLiked, setLoadingLiked] = useState(false)
  const [likedError, setLikedError] = useState('')
  const [hasLoadedLiked, setHasLoadedLiked] = useState(false)
  const [playlists, setPlaylists] = useState([])
  const [loadingPlaylists, setLoadingPlaylists] = useState(false)
  const [playlistError, setPlaylistError] = useState('')
  const [hasLoadedPlaylists, setHasLoadedPlaylists] = useState(false)
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [newPlaylistDescription, setNewPlaylistDescription] = useState('')
  const [creatingPlaylist, setCreatingPlaylist] = useState(false)
  const [editingPlaylistId, setEditingPlaylistId] = useState(null)
  const [editPlaylistName, setEditPlaylistName] = useState('')
  const [editPlaylistDescription, setEditPlaylistDescription] = useState('')
  const [savingPlaylistId, setSavingPlaylistId] = useState(null)
  const [deletingPlaylistIds, setDeletingPlaylistIds] = useState([])

  const getAvatarSrc = (avatar, name = 'User') => {
    if (avatar) return avatar
    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'U'
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#1C2128'/><stop offset='100%' stop-color='#080A0C'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='44' font-family='Arial, sans-serif' fill='#00F0FF'>${initials}</text></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }

  const fetchMyVideos = async () => {
    try {
      setVideoError('')
      const res = await videoService.getUserVideos(1, 50)
      const payload = res?.data?.data
      const list = Array.isArray(payload) ? payload : payload?.videos
      setVideos(Array.isArray(list) ? list : [])
    } catch (error) {
      setVideoError(error?.response?.data?.message || 'Failed to fetch your videos')
      setVideos([])
    } finally {
      setLoadingVideos(false)
    }
  }

  useEffect(() => {
    const tab = searchParams.get('tab')
    const nextTab = tab === 'liked' || tab === 'playlists' ? tab : 'videos'
    setActiveTab(nextTab)
  }, [searchParams])

  useEffect(() => {
    fetchMyVideos()
  }, [])

  useEffect(() => {
    if (!openMenuId) return undefined
    const handleOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setOpenMenuId(null)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [openMenuId])

  useEffect(() => {
    if (!pendingDeleteVideo) return undefined
    const isDeleting = deletingIds.includes(pendingDeleteVideo._id)
    const handleEsc = (e) => {
      if (e.key === 'Escape' && !isDeleting) {
        setPendingDeleteVideo(null)
      }
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [pendingDeleteVideo, deletingIds])

  const fetchLikedVideos = async () => {
    try {
      setLoadingLiked(true)
      setLikedError('')
      const res = await likeService.getUserLikes()
      const list = res?.data?.data
      setLikedVideos(Array.isArray(list) ? list : [])
      setHasLoadedLiked(true)
    } catch (error) {
      setLikedError(error?.response?.data?.message || 'Failed to fetch liked videos')
      setLikedVideos([])
    } finally {
      setLoadingLiked(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'liked' && !hasLoadedLiked) {
      fetchLikedVideos()
    }
  }, [activeTab, hasLoadedLiked])

  const fetchPlaylists = async () => {
    if (!user?._id) return
    try {
      setLoadingPlaylists(true)
      setPlaylistError('')
      const res = await playlistService.getUserPlaylists(user._id)
      const list = res?.data?.data
      setPlaylists(Array.isArray(list) ? list : [])
      setHasLoadedPlaylists(true)
    } catch (error) {
      setPlaylistError(error?.response?.data?.message || 'Failed to fetch playlists')
      setPlaylists([])
    } finally {
      setLoadingPlaylists(false)
    }
  }

  useEffect(() => {
    if (activeTab === 'playlists' && !hasLoadedPlaylists && user?._id) {
      fetchPlaylists()
    }
  }, [activeTab, hasLoadedPlaylists, user?._id])

  const totalViews = useMemo(
    () => videos.reduce((sum, item) => sum + (Number(item?.views) || 0), 0),
    [videos]
  )

  const filteredVideos = useMemo(() => {
    const query = titleQuery.trim().toLowerCase()
    const list = videos.filter((video) => {
      if (visibilityFilter === 'public' && !video.isPublished) return false
      if (visibilityFilter === 'private' && video.isPublished) return false
      if (query && !String(video.title || '').toLowerCase().includes(query)) return false
      return true
    })
    return [...list].sort((a, b) => {
      if (sortBy === 'views') {
        return (Number(b.views) || 0) - (Number(a.views) || 0)
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    })
  }, [videos, visibilityFilter, sortBy, titleQuery])

  const handleCreatePlaylist = async (e) => {
    e.preventDefault()
    const trimmedName = newPlaylistName.trim()
    if (!trimmedName || creatingPlaylist) return
    setCreatingPlaylist(true)
    setPlaylistError('')
    try {
      const res = await playlistService.createPlaylist(trimmedName, newPlaylistDescription.trim())
      const created = res?.data?.data
      if (created) {
        setPlaylists((prev) => [{ ...created, videosCount: 0, coverThumbnail: '' }, ...prev])
      }
      setNewPlaylistName('')
      setNewPlaylistDescription('')
      setShowCreatePlaylist(false)
      toast.success('Playlist created.')
    } catch (error) {
      const msg = error?.response?.data?.message || 'Failed to create playlist'
      setPlaylistError(msg)
      toast.error(msg)
    } finally {
      setCreatingPlaylist(false)
    }
  }

  const startEditPlaylist = (playlist) => {
    setEditingPlaylistId(playlist._id)
    setEditPlaylistName(playlist.name || '')
    setEditPlaylistDescription(playlist.description || '')
  }

  const handleUpdatePlaylist = async (e, playlistId) => {
    e.preventDefault()
    const trimmedName = editPlaylistName.trim()
    if (!trimmedName || savingPlaylistId) return
    setSavingPlaylistId(playlistId)
    setPlaylistError('')
    try {
      const res = await playlistService.updatePlaylist(
        playlistId,
        trimmedName,
        editPlaylistDescription.trim()
      )
      const updated = res?.data?.data
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl._id !== playlistId
            ? pl
            : {
                ...pl,
                name: updated?.name ?? trimmedName,
                description: updated?.description ?? editPlaylistDescription.trim(),
              }
        )
      )
      setEditingPlaylistId(null)
      toast.success('Playlist updated.')
    } catch (error) {
      const msg = error?.response?.data?.message || 'Failed to update playlist'
      setPlaylistError(msg)
      toast.error(msg)
    } finally {
      setSavingPlaylistId(null)
    }
  }

  const handleDeletePlaylist = async (playlistId) => {
    if (!playlistId || deletingPlaylistIds.includes(playlistId)) return
    setDeletingPlaylistIds((prev) => [...prev, playlistId])
    setPlaylistError('')
    try {
      await playlistService.deletePlaylist(playlistId)
      setPlaylists((prev) => prev.filter((pl) => pl._id !== playlistId))
      toast.success('Playlist deleted.')
    } catch (error) {
      const msg = error?.response?.data?.message || 'Failed to delete playlist'
      setPlaylistError(msg)
      toast.error(msg)
    } finally {
      setDeletingPlaylistIds((prev) => prev.filter((id) => id !== playlistId))
    }
  }

  const refreshStoryboardStatus = async (videoId) => {
    setOpenMenuId(null)
    try {
      const res = await videoService.getVideoStoryboard(videoId)
      const storyboard = res?.data?.data
      if (!storyboard) return
      setVideos((prev) =>
        prev.map((video) =>
          video._id !== videoId
            ? video
            : {
                ...video,
                storyboard: {
                  ...(video.storyboard || {}),
                  ...storyboard,
                },
              }
        )
      )
      toast.info(`Storyboard status: ${storyboard.status || 'unknown'}`)
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to refresh storyboard status')
    }
  }

  const handleRetryStoryboard = async (videoId) => {
    if (retryingIds.includes(videoId)) return
    setOpenMenuId(null)
    setRetryingIds((prev) => [...prev, videoId])
    try {
      await videoService.retryVideoStoryboard(videoId)
      setVideos((prev) =>
        prev.map((video) =>
          video._id !== videoId
            ? video
            : {
                ...video,
                storyboard: {
                  ...(video.storyboard || {}),
                  status: 'processing',
                },
              }
        )
      )
      toast.success('Storyboard regeneration queued.')
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Retry request failed')
    } finally {
      setRetryingIds((prev) => prev.filter((id) => id !== videoId))
    }
  }

  const handleTogglePublish = async (videoId) => {
    if (togglingPublishIds.includes(videoId)) return
    setTogglingPublishIds((prev) => [...prev, videoId])
    try {
      const res = await videoService.togglePublishStatus(videoId)
      const updated = res?.data?.data
      const nextIsPublished =
        typeof updated?.isPublished === 'boolean' ? updated.isPublished : undefined

      setVideos((prev) =>
        prev.map((video) => {
          if (video._id !== videoId) return video
          const resolved =
            typeof nextIsPublished === 'boolean' ? nextIsPublished : !video.isPublished
          return { ...video, isPublished: resolved }
        })
      )
      toast.success(
        nextIsPublished === false ? 'Video set to Private.' : 'Video set to Public.'
      )
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to update visibility')
    } finally {
      setTogglingPublishIds((prev) => prev.filter((id) => id !== videoId))
    }
  }

  const handleCopyWatchLink = async (videoId) => {
    setOpenMenuId(null)
    try {
      const url = `${window.location.origin}/watch/${videoId}`
      await navigator.clipboard.writeText(url)
      toast.success('Watch link copied.')
    } catch {
      toast.error('Unable to copy link.')
    }
  }

  const confirmDeleteVideo = async () => {
    const target = pendingDeleteVideo
    if (!target?._id || deletingIds.includes(target._id)) return
    setDeletingIds((prev) => [...prev, target._id])
    try {
      await videoService.deleteVideo(target._id)
      setVideos((prev) => prev.filter((video) => video._id !== target._id))
      setPendingDeleteVideo(null)
      toast.success('Video deleted.')
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to delete video')
    } finally {
      setDeletingIds((prev) => prev.filter((id) => id !== target._id))
    }
  }

  const handleVideoSaved = (updatedVideo) => {
    if (!updatedVideo?._id) return
    setVideos((prev) =>
      prev.map((video) =>
        video._id !== updatedVideo._id ? video : { ...video, ...updatedVideo }
      )
    )
  }

  return (
    <div className="max-w-7xl mx-auto pb-12 text-white">
      <div className="rounded-2xl border border-white/10 bg-[#12161C]/90 overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
        <div className="relative h-36 sm:h-48 w-full overflow-hidden bg-[#080A0C]">
          {user?.coverImage ? (
            <img
              src={user.coverImage}
              alt=""
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_20%,rgba(0,240,255,0.22),transparent_55%),radial-gradient(ellipse_at_80%_30%,rgba(57,255,20,0.16),transparent_50%),linear-gradient(135deg,#080A0C_0%,#12161C_60%,#080A0C_100%)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#12161C] via-[#12161C]/25 to-transparent" />
        </div>

        <div className="px-5 sm:px-8 pb-6 -mt-10 sm:-mt-12 relative z-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-5 min-w-0">
              <img
                src={getAvatarSrc(user?.avatar, user?.fullName)}
                alt={user?.fullName}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover border-[3px] border-[#12161C] ring-2 ring-[#00F0FF]/50 shadow-[0_0_24px_rgba(0,240,255,0.22)] shrink-0 bg-[#080A0C]"
              />
              <div className="min-w-0 pb-0.5">
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white truncate">
                  {user?.fullName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs sm:text-sm text-white/60">
                  <span>@{user?.username}</span>
                  <span className="text-white/25">•</span>
                  {user?.bio ? (
                    <span className="text-white/75 line-clamp-1">{user.bio}</span>
                  ) : (
                    <Link
                      to="/settings"
                      className="text-[#00F0FF] hover:underline font-medium"
                    >
                      Add channel bio →
                    </Link>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/upload"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 5v14m7-7H5" />
                </svg>
                <span>Upload</span>
              </Link>
              <Link
                to="/settings"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white transition"
              >
                <span>Customize Channel</span>
              </Link>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] border border-white/10 px-3.5 py-1.5 text-xs">
              <span className="font-bold tabular-nums text-[#39FF14]">
                {formatCompactNumber(totalViews)}
              </span>
              <span className="text-white/60">Total Views</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] border border-white/10 px-3.5 py-1.5 text-xs">
              <span className="font-bold tabular-nums text-[#00F0FF]">
                {formatCompactNumber(user?.subscribersCount || 0)}
              </span>
              <span className="text-white/60">Subscribers</span>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.04] border border-white/10 px-3.5 py-1.5 text-xs">
              <span className="font-bold tabular-nums text-white">
                {videos.length}
              </span>
              <span className="text-white/60">Videos</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10">
          <div className="flex items-center gap-1 sm:gap-2">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    setSearchParams(tab.id === 'videos' ? {} : { tab: tab.id })
                  }
                  className={`relative px-4 py-3 text-sm font-semibold transition-colors ${
                    isActive ? 'text-white' : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  <span>{tab.label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="profile-studio-tab"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#00F0FF] to-[#39FF14]"
                    />
                  )}
                </button>
              )
            })}
          </div>

          {activeTab === 'playlists' && (
            <button
              type="button"
              onClick={() => setShowCreatePlaylist((prev) => !prev)}
              className="mb-2 px-3.5 py-1.5 text-xs font-semibold rounded-full bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition"
            >
              {showCreatePlaylist ? 'Cancel' : '+ New Playlist'}
            </button>
          )}
        </div>

        <div className="mt-5">
          {activeTab === 'playlists' ? (
            <div className="space-y-5">
              {showCreatePlaylist && (
                <form
                  onSubmit={handleCreatePlaylist}
                  className="border border-white/10 bg-[#12161C]/90 rounded-2xl p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="Playlist name"
                      className="px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
                    />
                    <input
                      type="text"
                      value={newPlaylistDescription}
                      onChange={(e) => setNewPlaylistDescription(e.target.value)}
                      placeholder="Description (optional)"
                      className="px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingPlaylist || !newPlaylistName.trim()}
                    className="px-4 py-2 text-xs font-semibold rounded-xl bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {creatingPlaylist ? 'Creating...' : 'Create Playlist'}
                  </button>
                </form>
              )}

              {playlistError && (
                <div className="rounded-xl border border-[#FF2E54]/40 bg-[#FF2E54]/10 px-4 py-2.5 text-sm text-[#FF7A45]">
                  {playlistError}
                </div>
              )}

              {loadingPlaylists ? (
                <VideoGridSkeleton count={4} />
              ) : playlists.length === 0 ? (
                <div className="py-12 rounded-2xl border border-white/10 bg-[#12161C]/60 text-center text-white/60 text-sm">
                  No playlists created yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {playlists.map((playlist) => {
                    const isEditing = editingPlaylistId === playlist._id
                    const isSaving = savingPlaylistId === playlist._id
                    const isDeleting = deletingPlaylistIds.includes(playlist._id)
                    const videoCount = playlist.videosCount ?? (playlist.videos?.length || 0)
                    return (
                      <div
                        key={playlist._id}
                        className="border border-white/10 bg-[#12161C]/90 rounded-2xl overflow-hidden flex flex-col wn-hover-glow"
                      >
                        <Link to={`/playlist/${playlist._id}`} className="block relative aspect-video bg-[#080A0C] overflow-hidden">
                          {playlist.coverThumbnail ? (
                            <img
                              src={getOptimizedThumbnail(playlist.coverThumbnail)}
                              alt={playlist.name}
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-xs uppercase tracking-widest text-white/35">
                              Empty Playlist
                            </div>
                          )}
                          <span className="absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-mono tabular-nums rounded bg-black/80 text-white border border-white/10">
                            {videoCount} {videoCount === 1 ? 'video' : 'videos'}
                          </span>
                        </Link>

                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          {isEditing ? (
                            <form
                              onSubmit={(e) => handleUpdatePlaylist(e, playlist._id)}
                              className="space-y-2"
                            >
                              <input
                                type="text"
                                value={editPlaylistName}
                                onChange={(e) => setEditPlaylistName(e.target.value)}
                                className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <input
                                type="text"
                                value={editPlaylistDescription}
                                onChange={(e) => setEditPlaylistDescription(e.target.value)}
                                placeholder="Description"
                                className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
                              />
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="submit"
                                  disabled={isSaving || !editPlaylistName.trim()}
                                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#39FF14] text-[#080A0C] disabled:opacity-50"
                                >
                                  {isSaving ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingPlaylistId(null)}
                                  className="px-3 py-1 text-xs rounded-lg border border-white/15 text-white/75 hover:text-white"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div>
                                <Link
                                  to={`/playlist/${playlist._id}`}
                                  className="text-white font-semibold hover:text-[#00F0FF] transition block truncate"
                                >
                                  {playlist.name}
                                </Link>
                                {playlist.description && (
                                  <p className="text-xs text-white/55 mt-1 line-clamp-2">
                                    {playlist.description}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditPlaylist(playlist)}
                                  className="px-3 py-1 text-xs font-medium rounded-lg bg-white/[0.06] border border-white/10 text-white/85 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] transition"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePlaylist(playlist._id)}
                                  disabled={isDeleting}
                                  className="px-3 py-1 text-xs font-medium rounded-lg border border-[#FF2E54]/40 text-[#FF7A45] hover:bg-[#FF2E54]/15 transition disabled:opacity-50"
                                >
                                  {isDeleting ? 'Deleting...' : 'Delete'}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          ) : activeTab === 'liked' ? (
            loadingLiked ? (
              <VideoGridSkeleton count={4} />
            ) : likedError ? (
              <div className="py-10 text-center text-[#FF7A45] text-sm">{likedError}</div>
            ) : likedVideos.length === 0 ? (
              <div className="py-12 rounded-2xl border border-white/10 bg-[#12161C]/60 text-center text-white/60 text-sm">
                No liked videos yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {likedVideos.map((video) => (
                  <VideoCard key={video._id} video={video} />
                ))}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'public', label: 'Public' },
                    { id: 'private', label: 'Private' },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setVisibilityFilter(pill.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        visibilityFilter === pill.id
                          ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/45'
                          : 'bg-white/[0.04] text-white/65 border-white/10 hover:text-white'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={titleQuery}
                    onChange={(e) => setTitleQuery(e.target.value)}
                    placeholder="Filter by title..."
                    className="h-8 w-44 sm:w-56 rounded-lg bg-[#12161C] border border-white/10 px-3 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]/60 transition"
                  />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort videos"
                    className="h-8 rounded-lg bg-[#12161C] border border-white/10 px-2.5 text-xs text-white/85 focus:outline-none focus:border-[#00F0FF]/60 transition"
                  >
                    <option value="newest">Newest</option>
                    <option value="views">Most Viewed</option>
                  </select>
                </div>
              </div>

              {loadingVideos ? (
                <div className="space-y-3">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-28 rounded-2xl border border-white/10 bg-[#12161C]/70 wn-shimmer"
                    />
                  ))}
                </div>
              ) : videoError ? (
                <div className="py-10 text-center text-[#FF7A45] text-sm">{videoError}</div>
              ) : filteredVideos.length === 0 ? (
                <div className="py-14 rounded-2xl border border-white/10 bg-[#12161C]/60 text-center space-y-3">
                  <p className="text-sm text-white/60">
                    {videos.length === 0
                      ? 'You have not uploaded any videos yet.'
                      : 'No videos match your current filter.'}
                  </p>
                  {videos.length === 0 && (
                    <Link
                      to="/upload"
                      className="inline-flex items-center px-4 py-2 rounded-full text-xs font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition"
                    >
                      Upload your first video
                    </Link>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredVideos.map((video) => {
                    const status = video?.storyboard?.status || 'none'
                    const isRetrying = retryingIds.includes(video._id)
                    const isToggling = togglingPublishIds.includes(video._id)
                    const isDeleting = deletingIds.includes(video._id)
                    const isMenuOpen = openMenuId === video._id

                    return (
                      <div
                        key={video._id}
                        className="relative rounded-2xl border border-white/10 bg-[#12161C]/90 hover:border-white/20 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors"
                      >
                        <Link
                          to={`/watch/${video._id}`}
                          className="group relative w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-[#080A0C] border border-white/10 shrink-0"
                        >
                          <img
                            src={getOptimizedThumbnail(video.thumbnail) || '/placeholder.png'}
                            alt={video.title}
                            className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/35 flex items-center justify-center transition-colors">
                            <div className="h-9 w-9 rounded-full bg-black/70 border border-white/20 flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition">
                              <svg className="w-4 h-4 text-white ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M8 5v14l11-7z" />
                              </svg>
                            </div>
                          </div>
                          {Number(video.duration) > 0 && (
                            <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono tabular-nums text-white border border-white/10">
                              {formatSecondsToTimestamp(video.duration)}
                            </span>
                          )}
                        </Link>

                        <div className="flex-1 min-w-0">
                          <Link
                            to={`/watch/${video._id}`}
                            className="text-sm sm:text-base font-semibold text-white hover:text-[#00F0FF] transition line-clamp-1"
                          >
                            {video.title}
                          </Link>
                          <p className="text-xs text-white/50 mt-1 line-clamp-1">
                            {video.description?.trim() ? video.description : 'No description'}
                          </p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-medium border ${
                                video.isPublished
                                  ? 'bg-[#39FF14]/12 text-[#39FF14] border-[#39FF14]/35'
                                  : 'bg-amber-500/12 text-amber-300 border-amber-300/35'
                              }`}
                            >
                              {video.isPublished ? 'Public' : 'Private'}
                            </span>

                            {(status === 'processing' || status === 'failed') && (
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-medium border ${
                                  status === 'processing'
                                    ? 'bg-amber-500/12 text-amber-300 border-amber-300/35'
                                    : 'bg-[#FF2E54]/12 text-[#FF7A45] border-[#FF2E54]/40'
                                }`}
                              >
                                {status === 'processing' ? 'Processing storyboard' : 'Storyboard failed'}
                              </span>
                            )}

                            <span className="text-white/55 tabular-nums">
                              {Number(video.views || 0).toLocaleString()} views
                            </span>
                            {video.createdAt && (
                              <>
                                <span className="text-white/25">•</span>
                                <span className="text-white/45">
                                  {formatRelativeDate(video.createdAt)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2 shrink-0 sm:pl-2"
                          ref={isMenuOpen ? menuContainerRef : null}
                        >
                          <button
                            type="button"
                            onClick={() => setEditingVideo(video)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.07] hover:bg-white/[0.13] border border-white/10 text-white transition"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={1.9}
                                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                              />
                            </svg>
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTogglePublish(video._id)}
                            disabled={isToggling || isDeleting}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium border border-white/10 text-white/80 hover:text-white hover:border-[#00F0FF]/45 hover:bg-[#00F0FF]/10 transition disabled:opacity-50"
                          >
                            {isToggling
                              ? 'Updating...'
                              : video.isPublished
                                ? 'Make Private'
                                : 'Make Public'}
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuId((prev) => (prev === video._id ? null : video._id))
                              }
                              aria-label="More options"
                              aria-expanded={isMenuOpen}
                              className="h-8 w-8 rounded-lg flex items-center justify-center border border-white/10 bg-white/[0.04] hover:bg-white/[0.12] text-white/75 hover:text-white transition"
                            >
                              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                <circle cx="5" cy="12" r="1.8" />
                                <circle cx="12" cy="12" r="1.8" />
                                <circle cx="19" cy="12" r="1.8" />
                              </svg>
                            </button>

                            <AnimatePresence>
                              {isMenuOpen && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                                  transition={{ duration: 0.14 }}
                                  className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[#1C2128] border border-white/15 shadow-[0_16px_40px_rgba(0,0,0,0.6)] py-1.5 z-40"
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleCopyWatchLink(video._id)}
                                    className="w-full px-3.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.08] transition"
                                  >
                                    Copy Watch Link
                                  </button>

                                  <div className="my-1 border-t border-white/10" />

                                  <div className="px-3.5 py-1 text-[10px] uppercase tracking-wider text-white/40">
                                    Storyboard: {status}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => refreshStoryboardStatus(video._id)}
                                    className="w-full px-3.5 py-2 text-left text-xs text-white/85 hover:bg-white/[0.08] transition"
                                  >
                                    Refresh Storyboard Status
                                  </button>
                                  {(status === 'failed' || status === 'none') && (
                                    <button
                                      type="button"
                                      onClick={() => handleRetryStoryboard(video._id)}
                                      disabled={isRetrying}
                                      className="w-full px-3.5 py-2 text-left text-xs text-[#00F0FF] hover:bg-white/[0.08] transition disabled:opacity-50"
                                    >
                                      {isRetrying ? 'Queueing...' : 'Retry Storyboard'}
                                    </button>
                                  )}
                                  {status === 'ready' && video?.storyboard?.vttUrl && (
                                    <a
                                      href={video.storyboard.vttUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={() => setOpenMenuId(null)}
                                      className="block w-full px-3.5 py-2 text-left text-xs text-[#39FF14] hover:bg-white/[0.08] transition"
                                    >
                                      Open VTT
                                    </a>
                                  )}

                                  <div className="my-1 border-t border-white/10" />

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null)
                                      setPendingDeleteVideo(video)
                                    }}
                                    className="w-full px-3.5 py-2 text-left text-xs text-[#FF7A45] hover:bg-[#FF2E54]/15 transition"
                                  >
                                    Delete Video
                                  </button>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <EditVideoModal
        video={editingVideo}
        isOpen={Boolean(editingVideo)}
        onClose={() => setEditingVideo(null)}
        onSaved={handleVideoSaved}
      />

      <AnimatePresence>
        {pendingDeleteVideo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => {
              if (!deletingIds.includes(pendingDeleteVideo._id)) {
                setPendingDeleteVideo(null)
              }
            }}
            className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#12161C] border border-white/10 p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
            >
              <h3 className="font-display text-lg font-bold text-white">Delete Video?</h3>
              <p className="text-sm text-white/65 mt-2 leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="text-white font-medium">{pendingDeleteVideo.title}</span>?
                This action cannot be undone.
              </p>
              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingDeleteVideo(null)}
                  disabled={deletingIds.includes(pendingDeleteVideo._id)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white/75 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteVideo}
                  disabled={deletingIds.includes(pendingDeleteVideo._id)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#FF2E54] text-white hover:brightness-110 transition disabled:opacity-50"
                >
                  {deletingIds.includes(pendingDeleteVideo._id) ? 'Deleting...' : 'Delete Video'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
