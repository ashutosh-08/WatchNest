import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { videoService } from '../services/api.service'
import { getOptimizedThumbnail } from '../utils/media'
import { formatSecondsToTimestamp } from '../utils/timestamps'

const RECENT_SEARCHES_KEY = 'wn_recent_searches'
const MAX_RECENT_SEARCHES = 6

const loadRecentSearches = () => {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .slice(0, MAX_RECENT_SEARCHES)
  } catch {
    return []
  }
}

const persistRecentSearches = (items) => {
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(items))
  } catch {
    return
  }
}

const getAvatarSrc = (avatar, name = 'User') => {
  if (avatar) return avatar
  const initials =
    String(name)
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U'
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='100%' height='100%' fill='#1C2128'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='24' font-family='Arial, sans-serif' fill='#E6EDF3'>${initials}</text></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

function HighlightedMatch({ text = '', query = '' }) {
  const source = String(text || '')
  const needle = String(query || '').trim()
  if (!needle) return <>{source}</>

  const lowerSource = source.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const matchIdx = lowerSource.indexOf(lowerNeedle)
  if (matchIdx === -1) return <>{source}</>

  const before = source.slice(0, matchIdx)
  const match = source.slice(matchIdx, matchIdx + needle.length)
  const after = source.slice(matchIdx + needle.length)

  return (
    <>
      {before}
      <span className="text-white font-semibold bg-[#FF2E54]/20 rounded px-0.5">{match}</span>
      {after}
    </>
  )
}

export default function SearchBar() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()

  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [hasFetched, setHasFetched] = useState(false)
  const [suggestions, setSuggestions] = useState({ channels: [], videos: [] })
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches())
  const [activeIndex, setActiveIndex] = useState(-1)

  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const trimmedQuery = query.trim()

  useEffect(() => {
    setIsOpen(false)
    setActiveIndex(-1)
    if (pathname === '/search') {
      const params = new window.URLSearchParams(search)
      setQuery(params.get('q') || '')
    }
  }, [pathname, search])

  useEffect(() => {
    const handleGlobalShortcut = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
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
      e.preventDefault()
      inputRef.current?.focus()
      setIsOpen(true)
    }

    window.addEventListener('keydown', handleGlobalShortcut)
    return () => window.removeEventListener('keydown', handleGlobalShortcut)
  }, [])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleOutsideMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false)
        setActiveIndex(-1)
      }
    }
    document.addEventListener('mousedown', handleOutsideMouseDown)
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown)
  }, [isOpen])

  useEffect(() => {
    if (!trimmedQuery) {
      setSuggestions({ channels: [], videos: [] })
      setLoading(false)
      setHasFetched(false)
      setActiveIndex(-1)
      return undefined
    }

    const controller = new window.AbortController()
    setLoading(true)

    const timer = window.setTimeout(async () => {
      try {
        const res = await videoService.getSearchSuggestions(trimmedQuery, {
          signal: controller.signal,
        })
        const data = res?.data?.data || {}
        setSuggestions({
          channels: Array.isArray(data.channels) ? data.channels : [],
          videos: Array.isArray(data.videos) ? data.videos : [],
        })
        setHasFetched(true)
        setLoading(false)
      } catch (err) {
        if (
          err?.code === 'ERR_CANCELED' ||
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError'
        ) {
          return
        }
        setSuggestions({ channels: [], videos: [] })
        setHasFetched(true)
        setLoading(false)
      }
    }, 220)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [trimmedQuery])

  const flatItems = useMemo(() => {
    if (!trimmedQuery) {
      return recentSearches.map((term) => ({ type: 'recent', term }))
    }
    return [
      ...suggestions.channels.map((channel) => ({ type: 'channel', channel })),
      ...suggestions.videos.map((video) => ({ type: 'video', video })),
      { type: 'search-all', term: trimmedQuery },
    ]
  }, [trimmedQuery, recentSearches, suggestions.channels, suggestions.videos])

  useEffect(() => {
    setActiveIndex(-1)
  }, [trimmedQuery, suggestions.channels, suggestions.videos, recentSearches.length])

  const saveRecentSearch = useCallback((term) => {
    const clean = String(term || '').trim()
    if (!clean) return
    setRecentSearches((prev) => {
      const next = [
        clean,
        ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, MAX_RECENT_SEARCHES)
      persistRecentSearches(next)
      return next
    })
  }, [])

  const removeRecentSearch = useCallback((e, term) => {
    e.preventDefault()
    e.stopPropagation()
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== term)
      persistRecentSearches(next)
      return next
    })
  }, [])

  const clearAllRecentSearches = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setRecentSearches([])
    persistRecentSearches([])
  }, [])

  const executeSearch = useCallback(
    (term) => {
      const clean = String(term || '').trim()
      if (!clean) return
      saveRecentSearch(clean)
      setIsOpen(false)
      setActiveIndex(-1)
      inputRef.current?.blur()
      navigate(`/search?q=${encodeURIComponent(clean)}`)
    },
    [navigate, saveRecentSearch]
  )

  const handleSelectItem = useCallback(
    (item) => {
      if (!item) return
      if (item.type === 'recent' || item.type === 'search-all') {
        executeSearch(item.term)
        return
      }
      if (item.type === 'channel' && item.channel?.username) {
        setIsOpen(false)
        setActiveIndex(-1)
        inputRef.current?.blur()
        navigate(`/channel/${encodeURIComponent(item.channel.username)}`)
        return
      }
      if (item.type === 'video' && item.video?._id) {
        if (trimmedQuery) {
          saveRecentSearch(trimmedQuery)
        }
        setIsOpen(false)
        setActiveIndex(-1)
        inputRef.current?.blur()
        navigate(`/watch/${item.video._id}`)
      }
    },
    [executeSearch, navigate, saveRecentSearch, trimmedQuery]
  )

  const handleFormSubmit = (e) => {
    e.preventDefault()
    if (activeIndex >= 0 && flatItems[activeIndex]) {
      handleSelectItem(flatItems[activeIndex])
      return
    }
    executeSearch(query)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault()
        setIsOpen(false)
        setActiveIndex(-1)
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        return
      }
      if (flatItems.length === 0) return
      setActiveIndex((prev) => (prev + 1 < flatItems.length ? prev + 1 : 0))
      return
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!isOpen || flatItems.length === 0) return
      setActiveIndex((prev) => (prev - 1 >= 0 ? prev - 1 : flatItems.length - 1))
    }
  }

  const showRecentMode = isOpen && !trimmedQuery && recentSearches.length > 0
  const showSuggestionsMode = isOpen && Boolean(trimmedQuery)
  const shouldRenderDropdown = showRecentMode || showSuggestionsMode

  const channelOffset = 0
  const videoOffset = suggestions.channels.length
  const searchAllIndex = suggestions.channels.length + suggestions.videos.length

  return (
    <div ref={containerRef} className="relative flex-1 max-w-md">
      <form onSubmit={handleFormSubmit} role="search">
        <div className="relative">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value)
              setIsOpen(true)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search videos, channels..."
            aria-label="Search videos and channels"
            aria-expanded={shouldRenderDropdown}
            aria-autocomplete="list"
            className="w-full pl-4 pr-20 py-2 border border-white/15 bg-[#12161C]/90 text-white rounded-full focus:outline-none focus:border-[#FF2E54]/60 focus:ring-2 focus:ring-[#FF2E54]/25 text-sm placeholder:text-white/45 transition"
          />

          {loading && trimmedQuery && (
            <span
              className="absolute right-14 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-white/20 border-t-[#FF2E54] animate-spin"
              aria-hidden="true"
            />
          )}

          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setSuggestions({ channels: [], videos: [] })
                setActiveIndex(-1)
                setIsOpen(true)
                inputRef.current?.focus()
              }}
              className="absolute right-9 top-1/2 -translate-y-1/2 text-white/55 hover:text-white text-xs px-1 transition"
              aria-label="Clear search"
            >
              ✕
            </button>
          ) : (
            <span className="hidden sm:inline-flex items-center justify-center absolute right-9 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-white/45 border border-white/15 rounded">
              /
            </span>
          )}

          <button
            type="submit"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-white/55 hover:text-[#FF2E54] transition"
            aria-label="Search"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </button>
        </div>
      </form>

      <AnimatePresence>
        {shouldRenderDropdown && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
            role="listbox"
            className="absolute left-0 right-0 mt-2 rounded-2xl bg-[#10141A]/95 border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.7)] backdrop-blur-xl overflow-hidden z-50"
          >
            {showRecentMode && (
              <div className="py-2">
                <div className="flex items-center justify-between px-4 py-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                    Recent Searches
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                    }}
                    onClick={clearAllRecentSearches}
                    className="text-[11px] font-medium text-white/50 hover:text-[#FF2E54] transition"
                  >
                    Clear
                  </button>
                </div>

                <div className="mt-0.5">
                  {recentSearches.map((term, idx) => {
                    const isActive = activeIndex === idx
                    return (
                      <div
                        key={term}
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeSearch(term)}
                        className={`relative flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer transition ${
                          isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                        }`}
                      >
                        {isActive && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#FF2E54]" />
                        )}
                        <div className="flex items-center gap-3 min-w-0">
                          <svg
                            className="w-4 h-4 text-white/40 shrink-0"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={1.8}
                              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                            />
                          </svg>
                          <span className="text-sm text-[#E6EDF3] truncate">{term}</span>
                        </div>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                          }}
                          onClick={(e) => removeRecentSearch(e, term)}
                          aria-label={`Remove ${term} from recent searches`}
                          className="p-1 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition shrink-0"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M6 18L18 6M6 6l12 12"
                            />
                          </svg>
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {showSuggestionsMode && (
              <div className="max-h-[70vh] overflow-y-auto py-2">
                {suggestions.channels.length > 0 && (
                  <div className="pb-1.5">
                    <div className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                      Channels
                    </div>
                    {suggestions.channels.map((channel, idx) => {
                      const flatIdx = channelOffset + idx
                      const isActive = activeIndex === flatIdx
                      return (
                        <button
                          key={channel._id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() =>
                            handleSelectItem({ type: 'channel', channel })
                          }
                          className={`relative w-full text-left flex items-center gap-3 px-4 py-2 transition ${
                            isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                          }`}
                        >
                          {isActive && (
                            <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#FF2E54]" />
                          )}
                          <img
                            src={getAvatarSrc(channel.avatar, channel.fullName || channel.username)}
                            alt={channel.fullName || channel.username}
                            className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[#E6EDF3] truncate">
                              <HighlightedMatch
                                text={channel.fullName || channel.username}
                                query={trimmedQuery}
                              />
                            </p>
                            <p className="text-xs text-white/45 truncate">
                              @<HighlightedMatch text={channel.username} query={trimmedQuery} />
                            </p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {suggestions.videos.length > 0 && (
                  <div
                    className={
                      suggestions.channels.length > 0
                        ? 'pt-1.5 border-t border-white/[0.06]'
                        : ''
                    }
                  >
                    <div className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                      Videos
                    </div>
                    {suggestions.videos.map((video, idx) => {
                      const flatIdx = videoOffset + idx
                      const isActive = activeIndex === flatIdx
                      const channelName =
                        video.owner?.fullName || video.owner?.username || 'WatchNest Creator'
                      return (
                        <button
                          key={video._id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(flatIdx)}
                          onClick={() => handleSelectItem({ type: 'video', video })}
                          className={`relative w-full text-left flex items-center gap-3 px-4 py-2 transition ${
                            isActive ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                          }`}
                        >
                          {isActive && (
                            <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#FF2E54]" />
                          )}
                          <div className="relative w-16 aspect-video rounded-md overflow-hidden bg-[#1C2128] shrink-0 border border-white/10">
                            {video.thumbnail ? (
                              <img
                                src={getOptimizedThumbnail(video.thumbnail)}
                                alt={video.title}
                                className="w-full h-full object-cover object-center"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-white/30 text-[10px]">
                                Video
                              </div>
                            )}
                            {video.duration > 0 && (
                              <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-black/80 text-[10px] font-medium tabular-nums text-white leading-tight">
                                {formatSecondsToTimestamp(video.duration)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-[#E6EDF3] truncate">
                              <HighlightedMatch text={video.title} query={trimmedQuery} />
                            </p>
                            <p className="text-xs text-white/50 truncate">{channelName}</p>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {!loading &&
                  hasFetched &&
                  suggestions.channels.length === 0 &&
                  suggestions.videos.length === 0 && (
                    <div className="px-4 py-4 text-center">
                      <p className="text-sm text-white/60">
                        No instant matches for &ldquo;{trimmedQuery}&rdquo;
                      </p>
                    </div>
                  )}

                <div className="mt-1 pt-1 border-t border-white/[0.08]">
                  <button
                    type="button"
                    role="option"
                    aria-selected={activeIndex === searchAllIndex}
                    onMouseEnter={() => setActiveIndex(searchAllIndex)}
                    onClick={() => executeSearch(trimmedQuery)}
                    className={`relative w-full text-left flex items-center justify-between gap-3 px-4 py-2.5 transition ${
                      activeIndex === searchAllIndex ? 'bg-white/10' : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    {activeIndex === searchAllIndex && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#FF2E54]" />
                    )}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <svg
                        className="w-4 h-4 text-[#FF2E54] shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                      <span className="text-sm text-white/85 truncate">
                        Search all results for{' '}
                        <span className="font-semibold text-white">
                          &ldquo;{trimmedQuery}&rdquo;
                        </span>
                      </span>
                    </div>
                    <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-white/55 bg-white/[0.06] border border-white/15 rounded shrink-0">
                      Enter
                    </kbd>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
