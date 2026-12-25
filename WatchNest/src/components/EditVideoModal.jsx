import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { videoService } from '../services/api.service'
import { useToast } from '../context/ToastContext'
import { getOptimizedThumbnail } from '../utils/media'
import ChapterEditor, {
  chaptersToEditorRows,
  serializeEditorRowsToChapters,
} from './ChapterEditor'

const MAX_TITLE_LENGTH = 120
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024

export default function EditVideoModal({ video, isOpen, onClose, onSaved }) {
  const toast = useToast()
  const fileInputRef = useRef(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [isPublished, setIsPublished] = useState(true)
  const [chaptersEnabled, setChaptersEnabled] = useState(false)
  const [chapterRows, setChapterRows] = useState([])
  const [thumbnailFile, setThumbnailFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!isOpen || !video) return
    setTitle(video.title || '')
    setDescription(video.description || '')
    setIsPublished(Boolean(video.isPublished))
    setChaptersEnabled(Boolean(video.chaptersEnabled))
    setChapterRows(chaptersToEditorRows(video.chapters || []))
    setThumbnailFile(null)
    setPreviewUrl('')
    setError('')
    setIsSaving(false)
  }, [isOpen, video])

  useEffect(() => {
    return () => {
      if (previewUrl) {
        window.URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose?.()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isSaving, onClose])

  const handleThumbnailChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file for the thumbnail.')
      e.target.value = ''
      return
    }
    if (file.size > MAX_THUMBNAIL_BYTES) {
      setError('Thumbnail must be 5MB or smaller.')
      e.target.value = ''
      return
    }

    setError('')
    if (previewUrl) {
      window.URL.revokeObjectURL(previewUrl)
    }
    const nextUrl = window.URL.createObjectURL(file)
    setThumbnailFile(file)
    setPreviewUrl(nextUrl)
  }

  const handleClearThumbnail = () => {
    if (previewUrl) {
      window.URL.revokeObjectURL(previewUrl)
    }
    setThumbnailFile(null)
    setPreviewUrl('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!video?._id || isSaving) return

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError('Video title is required.')
      return
    }

    setIsSaving(true)
    setError('')

    try {
      const formData = new window.FormData()
      formData.append('title', trimmedTitle)
      formData.append('description', description.trim())
      const serializedChapters = serializeEditorRowsToChapters(
        chapterRows,
        Number(video?.duration) || 0
      )
      formData.append('isPublished', String(Boolean(isPublished)))
      formData.append('chaptersEnabled', String(Boolean(chaptersEnabled)))
      formData.append('chapters', JSON.stringify(serializedChapters))
      if (thumbnailFile) {
        formData.append('thumbnail', thumbnailFile)
      }

      const res = await videoService.updateVideo(video._id, formData)
      const updated = res?.data?.data
      toast.success('Video details updated.')
      onSaved?.(
        updated || {
          ...video,
          title: trimmedTitle,
          description: description.trim(),
          isPublished,
        }
      )
      onClose?.()
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update video details.'
      setError(msg)
      toast.error(msg)
    } finally {
      setIsSaving(false)
    }
  }

  const displayThumbnail = previewUrl || getOptimizedThumbnail(video?.thumbnail) || '/placeholder.png'

  return (
    <AnimatePresence>
      {isOpen && video && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => {
            if (!isSaving) onClose?.()
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#12161C] border border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
          >
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-white/10">
              <div>
                <h2 className="font-display text-lg font-bold text-white tracking-[-0.02em]">
                  Edit Video
                </h2>
                <p className="text-xs text-white/50 mt-0.5">
                  Update metadata, thumbnail, and visibility
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isSaving) onClose?.()
                }}
                disabled={isSaving}
                aria-label="Close edit modal"
                className="h-8 w-8 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {error && (
                <div className="rounded-xl border border-[#FF2E54]/40 bg-[#FF2E54]/10 px-3.5 py-2.5 text-xs text-[#FF7A45]">
                  {error}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="edit-video-title" className="text-xs font-semibold text-white/80">
                    Title
                  </label>
                  <span className="text-[11px] tabular-nums text-white/45">
                    {title.length}/{MAX_TITLE_LENGTH}
                  </span>
                </div>
                <input
                  id="edit-video-title"
                  type="text"
                  value={title}
                  maxLength={MAX_TITLE_LENGTH}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter a clear video title"
                  className="w-full rounded-xl bg-[#080A0C] border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]/70 transition"
                />
              </div>

              <div>
                <label htmlFor="edit-video-description" className="block text-xs font-semibold text-white/80 mb-1.5">
                  Description
                </label>
                <textarea
                  id="edit-video-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={5}
                  placeholder="Tell viewers about your video..."
                  className="w-full rounded-xl bg-[#080A0C] border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#00F0FF]/70 transition resize-y"
                />
              </div>

              <ChapterEditor
                enabled={chaptersEnabled}
                rows={chapterRows}
                duration={Number(video?.duration) || 0}
                onToggleEnabled={setChaptersEnabled}
                onChangeRows={setChapterRows}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
                <div>
                  <span className="block text-xs font-semibold text-white/80 mb-1.5">
                    Thumbnail
                  </span>
                  <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#080A0C] border border-white/10">
                    <img
                      src={displayThumbnail}
                      alt={title || video.title}
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleThumbnailChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-white transition"
                    >
                      Change Thumbnail
                    </button>
                    {thumbnailFile && (
                      <button
                        type="button"
                        onClick={handleClearThumbnail}
                        className="px-2.5 py-1.5 rounded-lg text-xs text-white/60 hover:text-white hover:bg-white/10 transition"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-white/40">PNG, JPG, or WebP up to 5MB.</p>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-white/80 mb-1.5">
                    Visibility
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIsPublished(true)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold border transition ${
                        isPublished
                          ? 'bg-[#39FF14]/15 text-[#39FF14] border-[#39FF14]/45'
                          : 'bg-[#080A0C] text-white/60 border-white/10 hover:text-white'
                      }`}
                    >
                      Public
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPublished(false)}
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold border transition ${
                        !isPublished
                          ? 'bg-amber-500/15 text-amber-300 border-amber-300/40'
                          : 'bg-[#080A0C] text-white/60 border-white/10 hover:text-white'
                      }`}
                    >
                      Private
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-white/45 leading-relaxed">
                    {isPublished
                      ? 'Visible on your channel, Home feed, and search results.'
                      : 'Hidden from everyone except you.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    if (!isSaving) onClose?.()
                  }}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white/75 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !title.trim()}
                  className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#39FF14] text-[#080A0C] hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
