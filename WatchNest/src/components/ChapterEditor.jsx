import React from 'react'
import { formatSecondsToTimestamp, parseTimestampToSeconds } from '../utils/timestamps'

const MAX_CHAPTERS = 50
const MAX_TITLE_LENGTH = 100

export const chaptersToEditorRows = (chapters = []) => {
  if (!Array.isArray(chapters) || chapters.length === 0) return []
  return [...chapters]
    .sort((a, b) => Number(a?.startSec || 0) - Number(b?.startSec || 0))
    .map((ch) => ({
      timeText: formatSecondsToTimestamp(ch?.startSec || 0),
      title: String(ch?.title || ''),
    }))
}

export const serializeEditorRowsToChapters = (rows = [], duration = 0) => {
  if (!Array.isArray(rows)) return []
  const hasDuration = Number.isFinite(Number(duration)) && Number(duration) > 0
  const maxDur = Number(duration)
  const seenStarts = new Set()
  const result = []

  for (const row of rows) {
    const startSec = parseTimestampToSeconds(String(row?.timeText || ''))
    const title = String(row?.title || '').trim().slice(0, MAX_TITLE_LENGTH)
    if (startSec === null || !title) continue
    if (hasDuration && startSec >= maxDurationSafe(maxDur)) continue
    if (seenStarts.has(startSec)) continue
    seenStarts.add(startSec)
    result.push({ startSec, title })
  }

  result.sort((a, b) => a.startSec - b.startSec)
  return result.slice(0, MAX_CHAPTERS)
}

const maxDurationSafe = (val) => (Number.isFinite(val) && val > 0 ? val : Infinity)

export default function ChapterEditor({
  enabled = false,
  rows = [],
  duration = 0,
  onToggleEnabled,
  onChangeRows,
}) {
  const hasDuration = Number.isFinite(Number(duration)) && Number(duration) > 0
  const maxDur = Number(duration)

  const handleToggle = () => {
    const nextEnabled = !enabled
    if (nextEnabled && (!Array.isArray(rows) || rows.length === 0)) {
      onChangeRows?.([
        { timeText: '0:00', title: '' },
        { timeText: '', title: '' },
      ])
    }
    onToggleEnabled?.(nextEnabled)
  }

  const handleRowChange = (index, field, value) => {
    const next = rows.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    onChangeRows?.(next)
  }

  const handleSortRows = () => {
    const withIndex = rows.map((row, idx) => ({
      row,
      idx,
      sec: parseTimestampToSeconds(String(row?.timeText || '')),
    }))
    withIndex.sort((a, b) => {
      if (a.sec !== null && b.sec !== null) return a.sec - b.sec
      if (a.sec !== null) return -1
      if (b.sec !== null) return 1
      return a.idx - b.idx
    })
    onChangeRows?.(withIndex.map((item) => item.row))
  }

  const handleAddRow = () => {
    if (rows.length >= MAX_CHAPTERS) return
    onChangeRows?.([...rows, { timeText: '', title: '' }])
  }

  const handleRemoveRow = (index) => {
    onChangeRows?.(rows.filter((_, i) => i !== index))
  }

  const validCount = serializeEditorRowsToChapters(rows, duration).length

  return (
    <div className="rounded-xl bg-[#080A0C]/70 border border-white/10 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-xs font-semibold text-white/90">Video Chapters</span>
          <p className="text-[11px] text-white/45 mt-0.5">
            Let viewers jump to sections with frame previews on the watch page
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={handleToggle}
          className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition-colors ${
            enabled
              ? 'bg-[#39FF14]/15 text-[#39FF14] border-[#39FF14]/45'
              : 'bg-white/[0.05] text-white/60 border-white/10 hover:text-white'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              enabled ? 'bg-[#39FF14]' : 'bg-white/35'
            }`}
          />
          <span>{enabled ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {enabled && (
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          {rows.map((row, index) => {
            const parsedSec = parseTimestampToSeconds(String(row.timeText || ''))
            const outOfRange =
              parsedSec !== null && hasDuration && parsedSec >= maxDur
            const invalidTime = Boolean(row.timeText?.trim()) && parsedSec === null

            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="text"
                  value={row.timeText}
                  onChange={(e) => handleRowChange(index, 'timeText', e.target.value)}
                  onBlur={handleSortRows}
                  placeholder="0:00"
                  aria-label={`Chapter ${index + 1} timestamp`}
                  className={`w-24 shrink-0 rounded-lg bg-[#12161C] border px-2.5 py-2 text-xs font-mono tabular-nums text-[#00F0FF] placeholder:text-white/30 focus:outline-none transition ${
                    invalidTime || outOfRange
                      ? 'border-[#FF2E54]/70'
                      : 'border-white/10 focus:border-[#00F0FF]/70'
                  }`}
                />
                <input
                  type="text"
                  value={row.title}
                  maxLength={MAX_TITLE_LENGTH}
                  onChange={(e) => handleRowChange(index, 'title', e.target.value)}
                  placeholder="Chapter title..."
                  aria-label={`Chapter ${index + 1} title`}
                  className="flex-1 min-w-0 rounded-lg bg-[#12161C] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]/70 transition"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveRow(index)}
                  aria-label={`Remove chapter ${index + 1}`}
                  className="h-8 w-8 shrink-0 rounded-lg flex items-center justify-center text-white/45 hover:text-[#FF7A45] hover:bg-[#FF2E54]/10 transition"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleAddRow}
              disabled={rows.length >= MAX_CHAPTERS}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 px-3 py-1.5 text-xs font-medium text-white transition disabled:opacity-40"
            >
              <span>+ Add Chapter</span>
            </button>

            <span className="text-[11px] text-white/45">
              {validCount < 2
                ? 'Add at least 2 valid chapters to display on the watch page.'
                : `${validCount} valid chapters ready`}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
