import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AnimatedEmoji } from './AnimatedEmoji'

const REACTION_EMOJIS = ['🔥', '😂', '😮', '👏', '❤️', '🤯']

export default function TimelineInteractionBar({
  playerWrapperRef,
  videoId,
  isAuthenticated,
  totalCount = 0,
  overlayEnabled,
  onToggleOverlay,
  onStampReaction,
  onRequireAuth,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const lastStampAtRef = useRef(0)

  useEffect(() => {
    setIsOpen(false)
  }, [videoId])

  const readCurrentTimestamp = () => {
    const videoEl = playerWrapperRef?.current?.querySelector('video')
    const raw = Number(videoEl?.currentTime)
    if (!Number.isFinite(raw) || raw < 0) return 0
    return Number(raw.toFixed(2))
  }

  const handleEmojiClick = (emoji) => {
    if (!isAuthenticated) {
      onRequireAuth?.()
      return
    }
    const now = Date.now()
    if (now - lastStampAtRef.current < 600) return
    lastStampAtRef.current = now
    onStampReaction?.(emoji, readCurrentTimestamp())
  }

  return (
    <div className="relative z-10 mt-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-xs font-medium border transition-colors ${
            isOpen
              ? 'bg-[#1C2128] text-white border-white/20'
              : 'bg-white/[0.06] text-white/85 border-white/10 hover:bg-white/[0.11]'
          }`}
        >
          <span>Live Reactions</span>
          {totalCount > 0 && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white/85">
              {totalCount}
            </span>
          )}
          <svg
            viewBox="0 0 16 16"
            className={`h-3 w-3 text-white/60 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>

        <button
          type="button"
          onClick={onToggleOverlay}
          aria-pressed={overlayEnabled}
          title={overlayEnabled ? 'Turn off reactions overlay' : 'Turn on reactions overlay'}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold tracking-wide border transition-colors ${
            overlayEnabled
              ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/40'
              : 'bg-white/[0.05] text-white/55 border-white/10 hover:text-white/85'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              overlayEnabled ? 'bg-[#00F0FF]' : 'bg-white/35'
            }`}
          />
          <span>{overlayEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="mt-2 inline-flex items-center gap-1 rounded-xl bg-[#12161C]/90 border border-white/10 px-2.5 py-1.5 backdrop-blur-md"
          >
            {REACTION_EMOJIS.map((emoji) => (
              <motion.button
                key={emoji}
                type="button"
                whileTap={{ scale: 0.82 }}
                whileHover={{ scale: 1.14 }}
                transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                onClick={() => handleEmojiClick(emoji)}
                title={`React ${emoji}`}
                aria-label={`React ${emoji}`}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.04] hover:bg-white/[0.12] border border-transparent hover:border-white/10 transition-colors"
              >
                <AnimatedEmoji emoji={emoji} size={22} />
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
