import React from 'react'
import { Link } from 'react-router-dom'
import { getOptimizedThumbnail } from '../utils/media'
import { formatSecondsToTimestamp } from '../utils/timestamps'

export default function PlaylistQueuePanel({
  playlist,
  currentVideoId,
  isOpen,
  onToggleOpen,
  isLoop,
  onToggleLoop,
  isShuffle,
  onToggleShuffle,
  buildVideoUrl,
}) {
  if (!playlist || !Array.isArray(playlist.videos) || playlist.videos.length === 0) {
    return null
  }

  const videos = playlist.videos
  const activeIndex = videos.findIndex((v) => String(v._id) === String(currentVideoId))

  return (
    <div className="bg-[#12161C] border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Link
            to={`/playlist/${playlist._id}`}
            className="font-display font-bold text-sm sm:text-base text-white hover:text-[#00F0FF] transition block truncate"
          >
            {playlist.name}
          </Link>
          <p className="text-[11px] text-white/55 tabular-nums mt-0.5">
            {activeIndex >= 0 ? activeIndex + 1 : 1} / {videos.length}
            {playlist?.creator?.fullName || playlist?.creator?.username
              ? ` • ${playlist.creator.fullName || playlist.creator.username}`
              : ''}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleLoop}
            aria-pressed={isLoop}
            title="Loop playlist"
            aria-label="Loop playlist"
            className={`h-8 w-8 rounded-full flex items-center justify-center border transition ${
              isLoop
                ? 'bg-[#39FF14]/15 text-[#39FF14] border-[#39FF14]/45'
                : 'bg-white/[0.04] text-white/65 border-transparent hover:text-white hover:bg-white/10'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M17 2l4 4-4 4M3 11V9a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 01-4 4H3" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onToggleShuffle}
            aria-pressed={isShuffle}
            title="Shuffle playlist"
            aria-label="Shuffle playlist"
            className={`h-8 w-8 rounded-full flex items-center justify-center border transition ${
              isShuffle
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/45'
                : 'bg-white/[0.04] text-white/65 border-transparent hover:text-white hover:bg-white/10'
            }`}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={isOpen}
            title={isOpen ? 'Collapse queue' : 'Expand queue'}
            aria-label={isOpen ? 'Collapse queue' : 'Expand queue'}
            className="h-8 w-8 rounded-full flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition"
          >
            <svg
              className={`w-4 h-4 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {videos.map((item, idx) => {
            const isActive = String(item._id) === String(currentVideoId)
            const ownerName =
              item?.ownerDetails?.fullName || item?.ownerDetails?.username || 'Unknown creator'
            return (
              <Link
                key={item._id}
                to={buildVideoUrl(item._id)}
                className={`flex items-center gap-2.5 p-2 rounded-xl transition-colors border-l-2 ${
                  isActive
                    ? 'bg-white/[0.08] border-[#FF2E54]'
                    : 'border-transparent hover:bg-white/[0.05]'
                }`}
              >
                <span className="w-5 text-center text-[11px] font-mono tabular-nums text-white/50 shrink-0">
                  {isActive ? (
                    <span className="inline-block h-2 w-2 rounded-full bg-[#39FF14]" />
                  ) : (
                    idx + 1
                  )}
                </span>
                <div className="relative w-20 shrink-0 aspect-video rounded-md overflow-hidden bg-black border border-white/10">
                  <img
                    src={getOptimizedThumbnail(item.thumbnail) || '/placeholder.png'}
                    alt={item.title}
                    className="w-full h-full object-cover object-center"
                  />
                  {Number(item.duration) > 0 && (
                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono tabular-nums text-white">
                      {formatSecondsToTimestamp(item.duration)}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-xs font-medium line-clamp-2 ${
                      isActive ? 'text-white' : 'text-white/85'
                    }`}
                  >
                    {item.title}
                  </p>
                  <p className="text-[11px] text-white/50 truncate mt-0.5">{ownerName}</p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
