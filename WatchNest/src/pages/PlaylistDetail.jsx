import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { playlistService } from '../services/api.service'
import { getOptimizedThumbnail } from '../utils/media'
import { formatSecondsToTimestamp } from '../utils/timestamps'

export default function PlaylistDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const [playlist, setPlaylist] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [removingIds, setRemovingIds] = useState([])
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [deletingPlaylist, setDeletingPlaylist] = useState(false)

  useEffect(() => {
    let active = true
    const fetchPlaylist = async () => {
      try {
        setLoading(true)
        setError('')
        const res = await playlistService.getPlaylistById(id)
        if (!active) return
        const data = res?.data?.data || null
        setPlaylist(data)
        if (data) {
          setEditName(data.name || '')
          setEditDesc(data.description || '')
        }
      } catch (err) {
        if (!active) return
        setError(err?.response?.data?.message || 'Failed to load playlist')
        setPlaylist(null)
      } finally {
        if (active) setLoading(false)
      }
    }
    if (id) fetchPlaylist()
    return () => {
      active = false
    }
  }, [id])

  const isOwner = Boolean(
    user?._id && playlist?.creator?._id && String(user._id) === String(playlist.creator._id)
  )
  const isSystem = Boolean(playlist?.isSystem || playlist?.type === 'watch-later')
  const videos = Array.isArray(playlist?.videos) ? playlist.videos : []

  const handlePlayAll = () => {
    if (videos.length === 0) return
    navigate(`/watch/${videos[0]._id}?list=${playlist._id}`)
  }

  const handleShufflePlay = () => {
    if (videos.length === 0) return
    const pick = videos[Math.floor(Math.random() * videos.length)]
    navigate(`/watch/${pick._id}?list=${playlist._id}&shuffle=1`)
  }

  const handleRemoveVideo = async (videoId) => {
    if (!isOwner || !videoId || removingIds.includes(videoId)) return
    setRemovingIds((prev) => [...prev, videoId])
    try {
      await playlistService.removeVideoFromPlaylist(id, videoId)
      setPlaylist((prev) =>
        prev
          ? {
              ...prev,
              videos: (prev.videos || []).filter((video) => video._id !== videoId),
            }
          : prev
      )
      toast.success('Removed from playlist.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to remove video from playlist')
    } finally {
      setRemovingIds((prev) => prev.filter((item) => item !== videoId))
    }
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    const trimmed = editName.trim()
    if (!trimmed || savingEdit) return
    setSavingEdit(true)
    try {
      const res = await playlistService.updatePlaylist(id, trimmed, editDesc.trim())
      const updated = res?.data?.data
      setPlaylist((prev) =>
        prev
          ? {
              ...prev,
              name: updated?.name ?? trimmed,
              description: updated?.description ?? editDesc.trim(),
            }
          : prev
      )
      setIsEditing(false)
      toast.success('Playlist updated.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update playlist')
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeletePlaylist = async () => {
    if (deletingPlaylist || isSystem) return
    setDeletingPlaylist(true)
    try {
      await playlistService.deletePlaylist(id)
      toast.success('Playlist deleted.')
      navigate('/playlists')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete playlist')
      setDeletingPlaylist(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#39FF14]"></div>
      </div>
    )
  }

  if (error || !playlist) {
    return (
      <div className="max-w-4xl mx-auto bg-[#12161C]/95 border border-white/10 rounded-2xl p-8 text-center">
        <p className="text-[#FF7A45] mb-4">{error || 'Playlist not found'}</p>
        <Link
          to="/playlists"
          className="inline-block px-4 py-2 rounded-full border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/10 transition text-sm"
        >
          Back to Playlists
        </Link>
      </div>
    )
  }

  const creatorName = playlist?.creator?.fullName || playlist?.creator?.username || 'Unknown creator'

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12 text-white">
      <div className="bg-[#12161C]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        {isEditing ? (
          <form onSubmit={handleSaveEdit} className="space-y-3 max-w-xl">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
            />
            <textarea
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              rows={2}
              placeholder="Description (optional)"
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={savingEdit || !editName.trim()}
                className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[#39FF14] text-[#080A0C] disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-1.5 rounded-full text-xs border border-white/15 text-white/75 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.14em] text-[#00F0FF] mb-1.5">
                {isSystem ? 'System Playlist' : 'Playlist'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
                {playlist.name}
              </h1>
              {playlist.description && (
                <p className="text-sm text-white/70 mt-2 max-w-2xl">{playlist.description}</p>
              )}
              <div className="flex flex-wrap items-center gap-3 mt-3 text-xs sm:text-sm text-white/65">
                <span>By {creatorName}</span>
                <span>•</span>
                <span className="tabular-nums">
                  {videos.length} {videos.length === 1 ? 'video' : 'videos'}
                </span>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handlePlayAll}
                  disabled={videos.length === 0}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs sm:text-sm font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition disabled:opacity-40"
                >
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  <span>Play All</span>
                </button>
                <button
                  type="button"
                  onClick={handleShufflePlay}
                  disabled={videos.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white transition disabled:opacity-40"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
                  </svg>
                  <span>Shuffle</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isOwner && !isSystem && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/[0.06] border border-white/10 text-white/85 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] transition"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={handleDeletePlaylist}
                    disabled={deletingPlaylist}
                    className="px-3.5 py-1.5 rounded-full text-xs font-medium border border-[#FF2E54]/45 text-[#FF7A45] hover:bg-[#FF2E54]/15 transition disabled:opacity-50"
                  >
                    {deletingPlaylist ? 'Deleting...' : 'Delete'}
                  </button>
                </>
              )}
              <Link
                to="/playlists"
                className="px-3.5 py-1.5 rounded-full border border-white/15 text-white/80 hover:text-white hover:bg-white/10 transition text-xs font-medium"
              >
                All Playlists
              </Link>
            </div>
          </div>
        )}
      </div>

      <div className="bg-[#12161C]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-4 sm:p-6">
        {videos.length === 0 ? (
          <div className="py-12 text-center text-white/60 text-sm">
            No videos in this playlist yet.
          </div>
        ) : (
          <div className="space-y-3">
            {videos.map((video, index) => {
              const isRemoving = removingIds.includes(video._id)
              const ownerName =
                video?.ownerDetails?.fullName || video?.ownerDetails?.username || 'Unknown creator'
              return (
                <div
                  key={video._id}
                  className="border border-white/10 bg-white/[0.03] hover:border-white/20 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors"
                >
                  <span className="hidden sm:block text-xs font-mono tabular-nums text-white/45 w-6 text-center shrink-0">
                    {index + 1}
                  </span>
                  <Link
                    to={`/watch/${video._id}?list=${playlist._id}`}
                    className="relative shrink-0 w-full sm:w-44 aspect-video rounded-lg overflow-hidden bg-[#080A0C] border border-white/10"
                  >
                    <img
                      src={getOptimizedThumbnail(video.thumbnail) || '/placeholder.png'}
                      alt={video.title}
                      className="w-full h-full object-cover object-center"
                    />
                    {Number(video.duration) > 0 && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono tabular-nums text-white border border-white/10">
                        {formatSecondsToTimestamp(video.duration)}
                      </span>
                    )}
                  </Link>
                  <div className="flex-1 min-w-0">
                    <Link
                      to={`/watch/${video._id}?list=${playlist._id}`}
                      className="font-semibold text-sm sm:text-base text-white hover:text-[#00F0FF] transition line-clamp-1"
                    >
                      {video.title}
                    </Link>
                    <p className="text-xs text-white/60 mt-1">
                      {ownerName} • {Number(video.views || 0).toLocaleString()} views
                    </p>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemoveVideo(video._id)}
                      disabled={isRemoving}
                      className="self-start sm:self-center px-3 py-1.5 text-xs rounded-full border border-[#FF2E54]/45 text-[#FF7A45] hover:bg-[#FF2E54]/15 transition disabled:opacity-50"
                    >
                      {isRemoving ? 'Removing...' : 'Remove'}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
