export const HEATMAP_BUCKET_COUNT = 100

export const clampBucket = (index) => {
  const num = Number(index)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(HEATMAP_BUCKET_COUNT - 1, Math.trunc(num)))
}

export const timeToBucket = (currentTime, duration) => {
  const cur = Number(currentTime)
  const dur = Number(duration)
  if (!Number.isFinite(cur) || !Number.isFinite(dur) || dur <= 0) return 0
  const ratio = Math.max(0, Math.min(1, cur / dur))
  return clampBucket(Math.floor(ratio * HEATMAP_BUCKET_COUNT))
}

export const buildSmoothSvgPath = (values, width = 1000, height = 40) => {
  if (!Array.isArray(values) || values.length < 2) {
    return { areaPath: '', strokePath: '' }
  }

  const topPad = 4
  const bottomPad = 2
  const usableHeight = Math.max(1, height - topPad - bottomPad)
  const len = values.length

  const points = values.map((raw, index) => {
    const val = Math.max(0, Math.min(1, Number(raw) || 0))
    const x = (index / (len - 1)) * width
    const y = height - bottomPad - val * usableHeight
    return { x, y }
  })

  const clampY = (y) => Math.max(topPad, Math.min(height - bottomPad, y))

  let strokePath = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]

    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6)
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6)

    strokePath += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }

  const areaPath = `${strokePath} L ${width} ${height} L 0 ${height} Z`
  return { areaPath, strokePath }
}
