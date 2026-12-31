import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { playlistService } from '../services/api.service'
import { useToast } from '../context/ToastContext'

export default function SaveToPlaylistModal({
  isOpen,
  videoId,
  onClose,
  onSavedFeedback,
}) {
  const toast = useToast()
  const [playlists, setPlaylists] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [togglingIds, setTogglingIds] = useState([])
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (!isOpen) return undefined
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
  }, [isOpen, onClose])

  useEffect(() => {
    if (!isOpen) return undefined
    let active = true
    const loadPlaylists = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await playlistService.getMyPlaylists()
        if (!active) return
        setPlaylists(Array.isArray(res?.data?.data) ? res.data.data : [])
      } catch (err) {
        if (!active) return
        setError(err?.response?.data?.message || 'Failed to load playlists')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadPlaylists()
    return () => {
      active = false
    }
  }, [isOpen])

  const isVideoInPlaylist = (playlist) =>
    Array.isArray(playlist?.videos) &&
    playlist.videos.some((entry) => String(entry?._id || entry) === String(videoId))

  const handleTogglePlaylist = async (playlist) => {
    if (!videoId || !playlist?._id || togglingIds.includes(playlist._id)) return
    const playlistId = playlist._id
    const isSystem = Boolean(playlist.isSystem || playlist.type === 'watch-later')
    const alreadySaved = isVideoInPlaylist(playlist)

    setTogglingIds((prev) => [...prev, playlistId])
    setError('')

    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl._id !== playlistId) return pl
        const currentVideos = Array.isArray(pl.videos) ? pl.videos : []
        const nextVideos = alreadySaved
          ? currentVideos.filter((entry) => String(entry?._id || entry) !== String(videoId))
          : [...currentVideos, videoId]
        return {
          ...pl,
          videos: nextVideos,
          videosCount: nextVideos.length,
        }
      })
    )

    try {
      if (isSystem) {
        await playlistService.toggleWatchLater(videoId)
      } else if (alreadySaved) {
        await playlistService.removeVideoFromPlaylist(playlistId, videoId)
      } else {
        await playlistService.addVideoToPlaylist(playlistId, videoId)
      }
      if (!alreadySaved) {
        onSavedFeedback?.()
      }
      toast.success(
        alreadySaved
          ? `Removed from ${playlist.name}`
          : `Saved to ${playlist.name}`
      )
    } catch (err) {
      setPlaylists((prev) =>
        prev.map((pl) => (pl._id === playlistId ? playlist : pl))
      )
      setError(err?.response?.data?.message || 'Failed to update playlist')
    } finally {
      setTogglingIds((prev) => prev.filter((item) => item !== playlistId))
    }
  }

  const handleCreatePlaylist = async (e) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed || !videoId || creating) return
    setCreating(true)
    setError('')
    try {
      const createRes = await playlistService.createPlaylist(trimmed, newDesc.trim())
      const created = createRes?.data?.data
      if (created?._id) {
        await playlistService.addVideoToPlaylist(created._id, videoId)
        setPlaylists((prev) => {
          const systemOnes = prev.filter((p) => p.isSystem || p.type === 'watch-later')
          const customOnes = prev.filter((p) => !(p.isSystem || p.type === 'watch-later'))
          return [
            ...systemOnes,
            {
              ...created,
              videos: [videoId],
              videosCount: 1,
              isSystem: false,
              type: 'custom',
            },
            ...customOnes,
          ]
        })
        onSavedFeedback?.()
        toast.success(`Saved to ${created.name}`)
      }
      setNewName('')
      setNewDesc('')
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to create playlist')
    } finally {
      setCreating(false)
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => onClose?.()}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[75] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#12161C] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-white">Save to playlist</h3>
              <button
                type="button"
                onClick={() => onClose?.()}
                aria-label="Close save modal"
                className="h-8 w-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {error && (
              <div className="mb-3 rounded-xl border border-[#FF2E54]/40 bg-[#FF2E54]/10 px-3 py-2 text-xs text-[#FF7A45]">
                {error}
              </div>
            )}

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {loading ? (
                <p className="text-sm text-white/60 py-6 text-center">Loading playlists...</p>
              ) : playlists.length === 0 ? (
                <p className="text-sm text-white/60 py-6 text-center">
                  No playlists yet. Create one below.
                </p>
              ) : (
                playlists.map((playlist) => {
                  const checked = isVideoInPlaylist(playlist)
                  const isBusy = togglingIds.includes(playlist._id)
                  const isSystem = Boolean(playlist.isSystem || playlist.type === 'watch-later')
                  return (
                    <label
                      key={playlist._id}
                      className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border cursor-pointer transition ${
                        isSystem
                          ? 'border-[#00F0FF]/25 bg-[#00F0FF]/[0.06] hover:bg-[#00F0FF]/[0.1]'
                          : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isBusy}
                          onChange={() => handleTogglePlaylist(playlist)}
                          className="h-4 w-4 accent-[#39FF14] rounded cursor-pointer"
                        />
                        {isSystem && (
                          <svg className="w-4 h-4 text-[#00F0FF] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        )}
                        <span className="text-sm text-white truncate">{playlist.name}</span>
                      </div>
                      <span className="text-xs tabular-nums text-white/50 shrink-0">
                        {playlist.videosCount ?? (playlist.videos?.length || 0)}
                      </span>
                    </label>
                  )
                })
              )}
            </div>

            <form
              onSubmit={handleCreatePlaylist}
              className="mt-4 pt-4 border-t border-white/10 space-y-2.5"
            >
              <p className="text-xs uppercase tracking-wider text-white/50">
                Create new playlist
              </p>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Playlist name"
                className="w-full px-3 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Description (optional)"
                className="w-full px-3 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
              />
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="w-full py-2 text-xs font-semibold rounded-xl bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creating ? 'Creating...' : 'Create & Save'}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
