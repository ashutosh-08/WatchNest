import React from 'react'
import { tokenizeTextWithTimestamps } from '../utils/timestamps'

export default function TimestampText({
  text = '',
  duration = 0,
  onSeek,
  renderText = null,
}) {
  if (typeof text !== 'string' || !text) return null

  const tokens = tokenizeTextWithTimestamps(text, duration)
  if (tokens.length === 0) {
    return renderText ? renderText(text) : text
  }

  return (
    <>
      {tokens.map((token, index) => {
        if (token.type === 'timestamp') {
          return (
            <button
              key={`ts-${token.seconds}-${index}`}
              type="button"
              onClick={() => onSeek?.(token.seconds)}
              className="inline font-mono text-[0.92em] font-semibold tabular-nums text-[#00F0FF] hover:underline focus:outline-none"
            >
              {token.raw}
            </button>
          )
        }
        return (
          <React.Fragment key={`txt-${index}`}>
            {renderText ? renderText(token.value) : token.value}
          </React.Fragment>
        )
      })}
    </>
  )
}
