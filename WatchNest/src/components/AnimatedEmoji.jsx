import React, { useState } from 'react';

const NOTO_EMOJI_MAP = {
  '😀': '1f600',
  '😂': '1f602',
  '😮': '1f62e',
  '😍': '1f60d',
  '🔥': '1f525',
  '👏': '1f44f',
  '👍': '1f44d',
  '❤️': '2764_fe0f',
  '❤': '2764_fe0f',
  '🎉': '1f389',
  '😎': '1f60e',
  '🤩': '1f929',
  '🙌': '1f64c',
  '💯': '1f4af',
  '🤯': '1f92f',
  '🚀': '1f680',
};

const EMOJI_KEYS = Object.keys(NOTO_EMOJI_MAP).sort((a, b) => b.length - a.length);
const EMOJI_REGEX = new RegExp(`(${EMOJI_KEYS.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');

export const CURATED_EMOJIS = ['😀', '😂', '😮', '😍', '🔥', '👏', '👍', '❤️', '🎉', '😎', '🤩', '🙌', '💯', '🤯', '🚀'];

export function AnimatedEmoji({ emoji, size = 20, className = '' }) {
  const [failed, setFailed] = useState(false);
  const code = NOTO_EMOJI_MAP[emoji];

  if (!code || failed) {
    return (
      <span
        className={`inline-block leading-none align-middle ${className}`}
        style={{ fontSize: `${Math.round(size * 0.9)}px` }}
        aria-label={emoji}
      >
        {emoji}
      </span>
    );
  }

  return (
    <img
      src={`https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`}
      alt={emoji}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`inline-block align-middle select-none ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    />
  );
}

export function AnimatedEmojiText({ text, size = 18 }) {
  if (!text || typeof text !== 'string') return text || null;
  const parts = text.split(EMOJI_REGEX);
  return (
    <>
      {parts.map((part, index) =>
        NOTO_EMOJI_MAP[part] ? (
          <AnimatedEmoji key={`${part}-${index}`} emoji={part} size={size} className="mx-0.5 -mt-0.5" />
        ) : (
          <React.Fragment key={index}>{part}</React.Fragment>
        )
      )}
    </>
  );
}
