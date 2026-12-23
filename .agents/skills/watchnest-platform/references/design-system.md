# WatchNest Design System Specification

Visual and interaction tokens for `WatchNest/src/`. Strictly **zero purple or violet** accents anywhere in the UI.

## 1. Color Tokens
| Role | Token / Value | Usage |
| :--- | :--- | :--- |
| Canvas | `#080A0C` | Page background, deep input wells |
| Surface 1 | `#12161C` | Sidebar rail, secondary panels |
| Surface 2 | `#1C2128` | Cards, modals, dropdown menus |
| Glass Surface | `rgba(255, 255, 255, 0.03)`–`0.07` | Subtle nested cards with `backdrop-blur` |
| Border Default | `rgba(255, 255, 255, 0.10)` | Card & shell dividers |
| Border Active | `rgba(0, 240, 255, 0.45)` | Hover/focus states, active nav items |
| Primary Accent | `#39FF14` | Primary CTAs (`Upload`, `Save`, `Subscribe`) |
| Secondary Accent | `#00F0FF` | Active nav links, search focus ring, creator links |
| Success | `#00FF94` | Inline confirmations, ready badges |
| Error / Destructive | `#FF3E3E` / `rose-300` | Validation errors, delete/clear actions |
| Warning | `amber-300` | Processing / `Unpublished` badges |

## 2. Typography
- **Display / Headings:** `Plus Jakarta Sans` (weights 500, 600, 700; `font-sora` / `font-display`) with tight editorial tracking (`tracking-[-0.02em]`)
- **Body / UI:** `Inter` (`font-sans`)
- **Numeric Counters:** `tabular-nums` on view, subscriber, and like counts to prevent layout jitter
- **Scale:**
  - Page Title: `text-2xl sm:text-3xl font-bold tracking-[-0.02em]`
  - Section Heading: `text-lg sm:text-xl font-semibold tracking-[-0.02em]`
  - Card Title: `text-sm sm:text-base font-semibold`
  - Metadata / Captions: `text-xs text-white/60`

## 3. Button Variants
- **Primary:** `bg-[#39FF14] text-black font-semibold hover:brightness-110`
- **Secondary:** `border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/10`
- **Ghost:** `bg-white/5 border border-white/10 text-white/85 hover:bg-white/10`
- **Destructive:** `border border-rose-400/50 text-rose-300 hover:bg-rose-500/15`
- All buttons include `transition` and `disabled:opacity-50 disabled:cursor-not-allowed`.

## 4. Motion & Utilities (`WatchNest/src/styles/index.css`)
- `.wn-hover-glow`: Subtle border highlight + shadow lift on card hover.
- `.wn-shimmer`: Animated gradient shimmer for loading skeletons (disabled under `@media (prefers-reduced-motion: reduce)`).
