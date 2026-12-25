import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatSecondsToTimestamp } from '../utils/timestamps'

const ICON_MARKUP = {
  playNotPressed:
    '<path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.65-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" fill="currentColor" stroke="none"/>',
  playPressed:
    '<rect x="6" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor" stroke="none"/>',
  muteNotPressed:
    '<path d="M11 5L6 9H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3l5 4V5z" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18.6 5.4a9 9 0 0 1 0 13.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  mutePressed:
    '<path d="M11 5L6 9H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h3l5 4V5z" fill="currentColor" stroke="none"/><path d="M22 9l-6 6M16 9l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  settings:
    '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.9"/>',
  fullscreenNotPressed:
    '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  fullscreenPressed:
    '<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3m8 0v-3a2 2 0 0 1 2-2h3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
}

const patchSvg = (svg, markup) => {
  if (!svg || svg.dataset.wnIcon === '1') return
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.innerHTML = markup
  svg.dataset.wnIcon = '1'
}

const upgradePlyrIcons = (controls) => {
  if (!controls) return
  const playBtn = controls.querySelector('[data-plyr="play"]')
  if (playBtn) {
    patchSvg(playBtn.querySelector('svg.icon--not-pressed'), ICON_MARKUP.playNotPressed)
    patchSvg(playBtn.querySelector('svg.icon--pressed'), ICON_MARKUP.playPressed)
  }
  const muteBtn = controls.querySelector('[data-plyr="mute"]')
  if (muteBtn) {
    patchSvg(muteBtn.querySelector('svg.icon--not-pressed'), ICON_MARKUP.muteNotPressed)
    patchSvg(muteBtn.querySelector('svg.icon--pressed'), ICON_MARKUP.mutePressed)
  }
  const settingsBtn = controls.querySelector('[data-plyr="settings"]')
  if (settingsBtn) {
    patchSvg(settingsBtn.querySelector('svg'), ICON_MARKUP.settings)
  }
  const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]')
  if (fullscreenBtn) {
    patchSvg(
      fullscreenBtn.querySelector('svg.icon--not-pressed'),
      ICON_MARKUP.fullscreenNotPressed
    )
    patchSvg(fullscreenBtn.querySelector('svg.icon--pressed'), ICON_MARKUP.fullscreenPressed)
  }
}

export default function PlayerControlsPortal({
  containerRef,
  isTheater,
  onToggleTheater,
  ambientEnabled,
  onToggleAmbient,
  onOpenMiniplayer,
  canMiniplayer = true,
}) {
  const [slotEl, setSlotEl] = useState(null)
  const [settingsSlotEl, setSettingsSlotEl] = useState(null)
  const [durationSlotEl, setDurationSlotEl] = useState(null)
  const [bezelHostEl, setBezelHostEl] = useState(null)
  const [durationSec, setDurationSec] = useState(0)
  const [bezelState, setBezelState] = useState(null)
  const [isFullscreen, setIsFullscreen] = useState(() =>
    typeof window !== 'undefined' ? Boolean(window.document.fullscreenElement) : false
  )

  const bezelTimerRef = useRef(null)
  const bezelSeqRef = useRef(0)

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(window.document.fullscreenElement))
    }
    window.document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      window.document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])

  useEffect(() => {
    const wrapper = containerRef?.current
    if (!wrapper) return undefined

    let injectedSlot = null
    let attachedControls = null
    let injectedSettingsSlot = null
    let attachedSettingsMenu = null
    let injectedDurationSlot = null
    let attachedDurationControls = null
    let attachedVideo = null
    let attachedPlyr = null
    let userInteracted = false

    const triggerBezel = (type) => {
      if (!userInteracted) return
      if (bezelTimerRef.current) {
        window.clearTimeout(bezelTimerRef.current)
      }
      setBezelState({ id: ++bezelSeqRef.current, type })
      bezelTimerRef.current = window.setTimeout(() => {
        setBezelState(null)
        bezelTimerRef.current = null
      }, 950)
    }

    const markInteracted = () => {
      userInteracted = true
    }

    const syncDuration = () => {
      if (!attachedVideo) return
      const next = Number(attachedVideo.duration)
      if (Number.isFinite(next) && next > 0) {
        setDurationSec(next)
      }
    }

    const handlePlay = () => triggerBezel('play')
    const handlePause = () => {
      if (attachedVideo && !attachedVideo.ended) {
        triggerBezel('pause')
      }
    }

    const removeInjectedMain = () => {
      if (injectedSlot && injectedSlot.parentNode) {
        injectedSlot.parentNode.removeChild(injectedSlot)
      }
      injectedSlot = null
      attachedControls = null
    }

    const removeInjectedSettings = () => {
      if (injectedSettingsSlot && injectedSettingsSlot.parentNode) {
        injectedSettingsSlot.parentNode.removeChild(injectedSettingsSlot)
      }
      injectedSettingsSlot = null
      attachedSettingsMenu = null
    }

    const removeInjectedDuration = () => {
      if (injectedDurationSlot && injectedDurationSlot.parentNode) {
        injectedDurationSlot.parentNode.removeChild(injectedDurationSlot)
      }
      injectedDurationSlot = null
      attachedDurationControls = null
    }

    const detachVideo = () => {
      if (!attachedVideo) return
      attachedVideo.removeEventListener('loadedmetadata', syncDuration)
      attachedVideo.removeEventListener('durationchange', syncDuration)
      attachedVideo.removeEventListener('play', handlePlay)
      attachedVideo.removeEventListener('pause', handlePause)
      attachedVideo = null
    }

    const detachPlyr = () => {
      if (!attachedPlyr) return
      attachedPlyr.removeEventListener('pointerdown', markInteracted)
      attachedPlyr.removeEventListener('keydown', markInteracted)
      attachedPlyr = null
    }

    const attach = () => {
      const plyrEl = wrapper.querySelector('.plyr')
      if (plyrEl !== attachedPlyr) {
        detachPlyr()
        attachedPlyr = plyrEl
        if (attachedPlyr) {
          attachedPlyr.addEventListener('pointerdown', markInteracted, { passive: true })
          attachedPlyr.addEventListener('keydown', markInteracted, { passive: true })
        }
        setBezelHostEl(plyrEl || null)
      }

      const videoEl = wrapper.querySelector('video')
      if (videoEl !== attachedVideo) {
        detachVideo()
        attachedVideo = videoEl
        if (attachedVideo) {
          attachedVideo.addEventListener('loadedmetadata', syncDuration)
          attachedVideo.addEventListener('durationchange', syncDuration)
          attachedVideo.addEventListener('play', handlePlay)
          attachedVideo.addEventListener('pause', handlePause)
          syncDuration()
        }
      }

      const controls = wrapper.querySelector('.plyr__controls')
      if (!controls) {
        removeInjectedMain()
        removeInjectedDuration()
        setSlotEl(null)
        setDurationSlotEl(null)
      } else {
        upgradePlyrIcons(controls)

        if (controls !== attachedControls || !injectedSlot || !controls.contains(injectedSlot)) {
          controls.querySelectorAll('.wn-plyr-custom-slot').forEach((existing) => {
            existing.parentNode?.removeChild(existing)
          })
          const slot = window.document.createElement('div')
          slot.className = 'wn-plyr-custom-slot'
          const fullscreenBtn = controls.querySelector('[data-plyr="fullscreen"]')
          if (fullscreenBtn && fullscreenBtn.parentNode === controls) {
            controls.insertBefore(slot, fullscreenBtn)
          } else {
            controls.appendChild(slot)
          }
          injectedSlot = slot
          attachedControls = controls
          setSlotEl(slot)
        }

        const currentTimeEl = controls.querySelector('.plyr__time--current')
        if (
          currentTimeEl &&
          (controls !== attachedDurationControls ||
            !injectedDurationSlot ||
            !controls.contains(injectedDurationSlot))
        ) {
          controls.querySelectorAll('.wn-plyr-duration-slot').forEach((existing) => {
            existing.parentNode?.removeChild(existing)
          })
          const durSlot = window.document.createElement('span')
          durSlot.className = 'wn-plyr-duration-slot'
          if (currentTimeEl.nextSibling) {
            controls.insertBefore(durSlot, currentTimeEl.nextSibling)
          } else {
            controls.appendChild(durSlot)
          }
          injectedDurationSlot = durSlot
          attachedDurationControls = controls
          setDurationSlotEl(durSlot)
        }
      }

      const settingsMenu = wrapper.querySelector(
        '.plyr__menu__container [id$="-home"] [role="menu"]'
      )
      if (!settingsMenu) {
        removeInjectedSettings()
        setSettingsSlotEl(null)
      } else if (
        settingsMenu !== attachedSettingsMenu ||
        !injectedSettingsSlot ||
        !settingsMenu.contains(injectedSettingsSlot)
      ) {
        settingsMenu.querySelectorAll('.wn-plyr-settings-slot').forEach((existing) => {
          existing.parentNode?.removeChild(existing)
        })
        const menuSlot = window.document.createElement('div')
        menuSlot.className = 'wn-plyr-settings-slot'
        settingsMenu.appendChild(menuSlot)
        injectedSettingsSlot = menuSlot
        attachedSettingsMenu = settingsMenu
        setSettingsSlotEl(menuSlot)
      }
    }

    attach()
    const observer =
      typeof window !== 'undefined' && typeof window.MutationObserver !== 'undefined'
        ? new window.MutationObserver(() => attach())
        : null
    observer?.observe(wrapper, { childList: true, subtree: true })

    return () => {
      if (bezelTimerRef.current) {
        window.clearTimeout(bezelTimerRef.current)
        bezelTimerRef.current = null
      }
      observer?.disconnect()
      detachVideo()
      detachPlyr()
      removeInjectedMain()
      removeInjectedDuration()
      removeInjectedSettings()
      setSlotEl(null)
      setDurationSlotEl(null)
      setSettingsSlotEl(null)
      setBezelHostEl(null)
      setBezelState(null)
    }
  }, [containerRef])

  return (
    <>
      {durationSlotEl &&
        durationSec > 0 &&
        createPortal(
          <>/ {formatSecondsToTimestamp(durationSec)}</>,
          durationSlotEl
        )}

      {bezelHostEl &&
        bezelState &&
        createPortal(
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
          >
            <div key={bezelState.id} className="wn-plyr-bezel">
              {bezelState.type === 'play' ? (
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.65-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" />
                </svg>
              ) : (
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4.5" width="4.2" height="15" rx="1.4" />
                  <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" />
                </svg>
              )}
            </div>
          </div>,
          bezelHostEl
        )}

      {slotEl &&
        !isFullscreen &&
        createPortal(
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleTheater?.()
            }}
            aria-label="Theater mode (t)"
            aria-pressed={Boolean(isTheater)}
            className={`plyr__controls__item plyr__control wn-plyr-btn hidden lg:inline-flex ${
              isTheater ? 'wn-plyr-btn--active' : ''
            }`}
          >
            {isTheater ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect width="14" height="14" x="5" y="5" rx="2" />
              </svg>
            ) : (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect width="20" height="12" x="2" y="6" rx="2" />
              </svg>
            )}
            <span className="plyr__tooltip">
              {isTheater ? 'Default view (t)' : 'Theater mode (t)'}
            </span>
          </button>,
          slotEl
        )}

      {settingsSlotEl &&
        createPortal(
          <>
            <div className="wn-plyr-settings-divider" role="separator" />
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={Boolean(ambientEnabled)}
              onClick={(e) => {
                e.stopPropagation()
                onToggleAmbient?.()
              }}
              className="plyr__control wn-plyr-settings-item"
            >
              <span className="wn-plyr-settings-label">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
                </svg>
                <span>Ambient Glow</span>
              </span>
              <span
                aria-hidden="true"
                className={`wn-plyr-switch ${ambientEnabled ? 'wn-plyr-switch--on' : ''}`}
              >
                <span className="wn-plyr-switch-knob" />
              </span>
            </button>

            {canMiniplayer && !isFullscreen && (
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenMiniplayer?.()
                }}
                className="plyr__control wn-plyr-settings-item"
              >
                <span className="wn-plyr-settings-label">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4" />
                    <rect width="10" height="7" x="12" y="13" rx="2" />
                  </svg>
                  <span>Miniplayer</span>
                </span>
                <kbd className="wn-plyr-settings-kbd">i</kbd>
              </button>
            )}
          </>,
          settingsSlotEl
        )}
    </>
  )
}
