export const parseTimestampToSeconds = (raw) => {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const match = trimmed.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/)
  if (!match) return null

  const hasHours = match[1] !== undefined
  const hours = hasHours ? Number(match[1]) : 0
  const mins = Number(match[2])
  const secs = Number(match[3])

  if (![hours, mins, secs].every(Number.isFinite)) return null
  if (secs >= 60) return null
  if (hasHours && mins >= 60) return null

  return hours * 3600 + mins * 60 + secs
}

export const parseDeepLinkTime = (rawParam) => {
  if (rawParam === null || rawParam === undefined) return null
  const text = String(rawParam).trim().toLowerCase()
  if (!text) return null

  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const num = Number(text)
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null
  }

  const hmsMatch = text.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!hmsMatch || (!hmsMatch[1] && !hmsMatch[2] && !hmsMatch[3])) return null

  const hours = Number(hmsMatch[1] || 0)
  const mins = Number(hmsMatch[2] || 0)
  const secs = Number(hmsMatch[3] || 0)
  const total = hours * 3600 + mins * 60 + secs
  return Number.isFinite(total) && total >= 0 ? total : null
}

export const formatSecondsToTimestamp = (totalSeconds = 0) => {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = String(safe % 60).padStart(2, '0')
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${secs}`
  }
  return `${mins}:${secs}`
}

export const parseChaptersFromDescription = (description = '', duration = 0) => {
  if (typeof description !== 'string' || !description.trim()) return []

  const safeDuration = Number(duration)
  const hasDuration = Number.isFinite(safeDuration) && safeDuration > 0
  const lines = description.split(/\r?\n/)
  const rawChapters = []

  for (const line of lines) {
    const match = line.match(
      /^\s*(?:[-*•]\s*)?((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\s*[-–—|:]\s*|\s+)(.+?)\s*$/
    )
    if (!match) continue

    const startSec = parseTimestampToSeconds(match[1])
    if (startSec === null) continue
    if (hasDuration && startSec >= safeDuration) continue

    const title = match[2].trim()
    if (!title) continue

    if (rawChapters.length > 0 && startSec <= rawChapters[rawChapters.length - 1].startSec) {
      continue
    }

    rawChapters.push({ title, startSec })
  }

  if (rawChapters.length < 2) return []

  return rawChapters.map((chapter, index) => {
    const nextStart =
      index + 1 < rawChapters.length
        ? rawChapters[index + 1].startSec
        : hasDuration
          ? safeDuration
          : chapter.startSec
    return {
      title: chapter.title,
      startSec: chapter.startSec,
      endSec: Math.max(chapter.startSec, nextStart),
    }
  })
}

export const tokenizeTextWithTimestamps = (text = '', duration = 0) => {
  if (typeof text !== 'string' || !text) return []

  const safeDuration = Number(duration)
  const hasDuration = Number.isFinite(safeDuration) && safeDuration > 0
  const pattern = /((?:\d{1,2}:)?\d{1,2}:\d{2})/g
  const tokens = []
  let lastIndex = 0
  let match

  while ((match = pattern.exec(text)) !== null) {
    const raw = match[1]
    const start = match.index
    const end = start + raw.length

    const prevChar = start > 0 ? text[start - 1] : ''
    const nextChar = end < text.length ? text[end] : ''

    const validPrev = start === 0 || /[\s([\-–—"'`]/.test(prevChar)
    const validNext = end === text.length || /[\s)\],.!?;:"'`]/.test(nextChar)

    if (!validPrev || !validNext) continue

    const seconds = parseTimestampToSeconds(raw)
    if (seconds === null) continue
    if (hasDuration && seconds >= safeDuration) continue

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, start) })
    }
    tokens.push({ type: 'timestamp', raw, seconds })
    lastIndex = end
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) })
  }

  return tokens
}
