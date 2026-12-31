import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { playlistService } from '../services/api.service'
import { useToast } from '../context/ToastContext'
import { getOptimizedThumbnail } from '../utils/media'

export default function Playlists() {
  const toast = useToast()
  const [playlists, setPlaylists] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [deletingIds, setDeletingIds] = useState([])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await playlistService.getMyPlaylists()
        if (!active) return
        setPlaylists(Array.isArray(res?.data?.data) ? res.data.data : [])
      } catch (err) {
        if (!active) return
        setError(err?.response?.data?.message || 'Failed to load playlists')
        setPlaylists([])
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const handleCreate = async (e) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!trimmed || creating) return
    setCreating(true)
    try {
      const res = await playlistService.createPlaylist(trimmed, newDesc.trim())
      const created = res?.data?.data
      if (created) {
        setPlaylists((prev) => {
          const systemOnes = prev.filter((p) => p.isSystem)
          const customOnes = prev.filter((p) => !p.isSystem)
          return [
            ...systemOnes,
            { ...created, videosCount: 0, coverThumbnail: '', isSystem: false, type: 'custom' },
            ...customOnes,
          ]
        })
      }
      setNewName('')
      setNewDesc('')
      setShowCreate(false)
      toast.success('Playlist created.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create playlist')
    } finally {
      setCreating(false)
    }
  }

  const startEdit = (pl) => {
    setEditingId(pl._id)
    setEditName(pl.name || '')
    setEditDesc(pl.description || '')
  }

  const handleSaveEdit = async (e, playlistId) => {
    e.preventDefault()
    const trimmed = editName.trim()
    if (!trimmed || savingId) return
    setSavingId(playlistId)
    try {
      const res = await playlistService.updatePlaylist(playlistId, trimmed, editDesc.trim())
      const updated = res?.data?.data
      setPlaylists((prev) =>
        prev.map((pl) =>
          pl._id !== playlistId
            ? pl
            : {
                ...pl,
                name: updated?.name ?? trimmed,
                description: updated?.description ?? editDesc.trim(),
              }
        )
      )
      setEditingId(null)
      toast.success('Playlist updated.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update playlist')
    } finally {
      setSavingId(null)
    }
  }

  const handleDelete = async (playlistId) => {
    if (!playlistId || deletingIds.includes(playlistId)) return
    setDeletingIds((prev) => [...prev, playlistId])
    try {
      await playlistService.deletePlaylist(playlistId)
      setPlaylists((prev) => prev.filter((pl) => pl._id !== playlistId))
      toast.success('Playlist deleted.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to delete playlist')
    } finally {
      setDeletingIds((prev) => prev.filter((id) => id !== playlistId))
    }
  }

  return (
    <div className="max-w-7xl mx-auto pb-12 text-white">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
            Playlists
          </h1>
          <p className="text-xs sm:text-sm text-white/55 mt-1">
            Your Watch Later queue and custom collections
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="h-9 px-4 rounded-full text-xs font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition"
        >
          {showCreate ? 'Cancel' : '+ New Playlist'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="mb-6 rounded-2xl border border-white/10 bg-[#12161C]/90 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Playlist name"
              className="px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
            />
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Description (optional)"
              className="px-3.5 py-2 text-sm rounded-xl bg-[#080A0C] border border-white/10 text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]"
            />
          </div>
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Create Playlist'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="aspect-video rounded-2xl border border-white/10 bg-[#12161C]/70 wn-shimmer"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#FF2E54]/40 bg-[#FF2E54]/10 p-6 text-center text-sm text-[#FF7A45]">
          {error}
        </div>
      ) : playlists.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12161C]/70 p-12 text-center text-sm text-white/60">
          No playlists yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {playlists.map((playlist) => {
            const isSystem = Boolean(playlist.isSystem || playlist.type === 'watch-later')
            const isEditing = editingId === playlist._id
            const isSaving = savingId === playlist._id
            const isDeleting = deletingIds.includes(playlist._id)
            const count = playlist.videosCount ?? (playlist.videos?.length || 0)

            return (
              <div
                key={playlist._id}
                className="rounded-2xl border border-white/10 bg-[#12161C]/90 overflow-hidden flex flex-col wn-hover-glow"
              >
                <Link
                  to={`/playlist/${playlist._id}`}
                  className="relative block aspect-video bg-[#080A0C] overflow-hidden"
                >
                  {playlist.coverThumbnail ? (
                    <img
                      src={getOptimizedThumbnail(playlist.coverThumbnail)}
                      alt={playlist.name}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-white/35">
                      {isSystem ? (
                        <svg className="w-7 h-7 text-[#00F0FF]/70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      ) : null}
                      <span className="text-xs uppercase tracking-widest">
                        {isSystem ? 'Watch Later' : 'Empty Playlist'}
                      </span>
                    </div>
                  )}

                  {isSystem && (
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#00F0FF]/20 border border-[#00F0FF]/40 text-[10px] font-semibold text-[#00F0FF] backdrop-blur-sm">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      Pinned
                    </span>
                  )}

                  <span className="absolute bottom-2 right-2 px-2 py-0.5 text-[11px] font-mono tabular-nums rounded bg-black/80 text-white border border-white/10">
                    {count} {count === 1 ? 'video' : 'videos'}
                  </span>
                </Link>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleSaveEdit(e, playlist._id)}
                      className="space-y-2"
                    >
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
                      />
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Description"
                        className="w-full px-3 py-1.5 text-sm rounded-lg bg-[#080A0C] border border-white/15 text-white focus:outline-none focus:border-[#00F0FF]"
                      />
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={isSaving || !editName.trim()}
                          className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#39FF14] text-[#080A0C] disabled:opacity-50"
                        >
                          {isSaving ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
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
                          className="text-sm sm:text-base font-semibold text-white hover:text-[#00F0FF] transition block truncate"
                        >
                          {playlist.name}
                        </Link>
                        {playlist.description && (
                          <p className="text-xs text-white/55 mt-1 line-clamp-2">
                            {playlist.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={`/playlist/${playlist._id}`}
                          className="text-xs font-medium text-[#00F0FF] hover:underline"
                        >
                          View playlist →
                        </Link>

                        {!isSystem && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEdit(playlist)}
                              className="px-2.5 py-1 text-xs rounded-lg bg-white/[0.06] border border-white/10 text-white/80 hover:border-[#00F0FF]/50 hover:text-[#00F0FF] transition"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(playlist._id)}
                              disabled={isDeleting}
                              className="px-2.5 py-1 text-xs rounded-lg border border-[#FF2E54]/40 text-[#FF7A45] hover:bg-[#FF2E54]/15 transition disabled:opacity-50"
                            >
                              {isDeleting ? '...' : 'Delete'}
                            </button>
                          </div>
                        )}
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
  )
}
