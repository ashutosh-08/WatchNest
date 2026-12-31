import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { userService } from '../services/api.service'
import { useToast } from '../context/ToastContext'
import HoverVideoPreview from '../components/HoverVideoPreview'
import { getOptimizedThumbnail } from '../utils/media'
import { getResumeRatio } from '../utils/watchProgress'

const formatRelativeDate = (date) => {
  if (!date) return ''
  const diff = Date.now() - new Date(date).getTime()
  const mins = Math.floor(diff / (1000 * 60))
  const hours = Math.floor(diff / (1000 * 60 * 60))
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return `${Math.floor(days / 30)}mo ago`
}

export default function History() {
  const toast = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [removingIds, setRemovingIds] = useState([])
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [clearingAll, setClearingAll] = useState(false)

  useEffect(() => {
    let active = true
    const fetchHistory = async () => {
      setLoading(true)
      setError('')
      try {
        const res = await userService.getWatchHistory()
        if (!active) return
        setItems(Array.isArray(res?.data?.data) ? res.data.data : [])
      } catch (err) {
        if (!active) return
        setError(err?.response?.data?.message || 'Failed to load watch history')
        setItems([])
      } finally {
        if (active) setLoading(false)
      }
    }
    fetchHistory()
    return () => {
      active = false
    }
  }, [])

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return items
    return items.filter((video) => {
      const title = String(video?.title || '').toLowerCase()
      const creator = String(
        video?.ownerDetails?.fullName || video?.ownerDetails?.username || ''
      ).toLowerCase()
      return title.includes(q) || creator.includes(q)
    })
  }, [items, searchQuery])

  const handleRemoveItem = async (videoId) => {
    if (!videoId || removingIds.includes(videoId)) return
    setRemovingIds((prev) => [...prev, videoId])
    try {
      await userService.removeFromWatchHistory(videoId)
      setItems((prev) => prev.filter((item) => item._id !== videoId))
      toast.success('Removed from watch history.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to remove video')
    } finally {
      setRemovingIds((prev) => prev.filter((id) => id !== videoId))
    }
  }

  const handleClearAll = async () => {
    if (clearingAll) return
    setClearingAll(true)
    try {
      await userService.clearWatchHistory()
      setItems([])
      setConfirmClearOpen(false)
      toast.success('Watch history cleared.')
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to clear watch history')
    } finally {
      setClearingAll(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto pb-12 text-white">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-white">
            Watch History
          </h1>
          <p className="text-xs sm:text-sm text-white/55 mt-1">
            Videos you have watched recently, ordered from newest to oldest
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search history..."
            className="h-9 w-48 sm:w-64 rounded-full bg-[#12161C] border border-white/10 px-4 text-xs sm:text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#00F0FF]/60 transition"
          />
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="h-9 px-4 rounded-full text-xs font-semibold border border-[#FF2E54]/45 text-[#FF7A45] hover:bg-[#FF2E54]/15 transition"
            >
              Clear History
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl border border-white/10 bg-[#12161C]/70 wn-shimmer"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[#FF2E54]/40 bg-[#FF2E54]/10 p-6 text-center text-sm text-[#FF7A45]">
          {error}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12161C]/70 p-12 text-center space-y-3">
          <p className="text-sm text-white/65">
            {items.length === 0
              ? 'Your watch history is empty.'
              : 'No history items match your search.'}
          </p>
          {items.length === 0 && (
            <Link
              to="/"
              className="inline-flex items-center px-4 py-2 rounded-full text-xs font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition"
            >
              Explore Videos
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((video) => {
            const owner = video?.ownerDetails || video?.owner || {}
            const ownerName = owner.fullName || owner.username || 'Unknown creator'
            const isRemoving = removingIds.includes(video._id)
            const resumeRatio = getResumeRatio(video._id)

            return (
              <div
                key={video._id}
                className="group rounded-2xl border border-white/10 bg-[#12161C]/90 hover:border-white/20 p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-4 transition-colors"
              >
                <Link
                  to={`/watch/${video._id}`}
                  className="w-full sm:w-52 shrink-0 rounded-xl overflow-hidden border border-white/10"
                >
                  <HoverVideoPreview
                    thumbnailUrl={getOptimizedThumbnail(video.thumbnail)}
                    videoUrl={video.videoFile}
                    alt={video.title}
                    duration={video.duration}
                    resumeRatio={resumeRatio}
                  />
                </Link>

                <div className="flex-1 min-w-0">
                  <Link
                    to={`/watch/${video._id}`}
                    className="text-sm sm:text-base font-semibold text-white hover:text-[#00F0FF] transition line-clamp-2"
                  >
                    {video.title}
                  </Link>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/60">
                    {owner.username ? (
                      <Link
                        to={`/channel/${owner.username}`}
                        className="hover:text-white transition font-medium"
                      >
                        {ownerName}
                      </Link>
                    ) : (
                      <span>{ownerName}</span>
                    )}
                    <span className="text-white/25">•</span>
                    <span className="tabular-nums">
                      {Number(video.views || 0).toLocaleString()} views
                    </span>
                    {video.watchedAt && (
                      <>
                        <span className="text-white/25">•</span>
                        <span>Watched {formatRelativeDate(video.watchedAt)}</span>
                      </>
                    )}
                  </div>
                  {video.description && (
                    <p className="mt-2 text-xs text-white/45 line-clamp-1">
                      {video.description}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveItem(video._id)}
                  disabled={isRemoving}
                  title="Remove from watch history"
                  aria-label="Remove from watch history"
                  className="self-start sm:self-center h-9 w-9 shrink-0 rounded-full flex items-center justify-center border border-white/10 bg-white/[0.04] hover:bg-[#FF2E54]/15 hover:border-[#FF2E54]/45 text-white/60 hover:text-[#FF7A45] transition disabled:opacity-40"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )
          })}
        </div>
      )}

      <AnimatePresence>
        {confirmClearOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => {
              if (!clearingAll) setConfirmClearOpen(false)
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
              <h3 className="font-display text-lg font-bold text-white">Clear Watch History?</h3>
              <p className="text-sm text-white/65 mt-2 leading-relaxed">
                This will remove all videos from your WatchNest watch history. This action cannot
                be undone.
              </p>
              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  disabled={clearingAll}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white/75 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  disabled={clearingAll}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#FF2E54] text-white hover:brightness-110 transition disabled:opacity-50"
                >
                  {clearingAll ? 'Clearing...' : 'Clear All'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
