export function getOptimizedThumbnail(url) {
  if (!url || typeof url !== 'string') return url || '';
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('cloudinary.com')) return url;
    const marker = '/image/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return url;
    const after = parsed.pathname.slice(idx + marker.length);
    if (after.startsWith('c_fill,')) return url;
    const transformedPath = `${parsed.pathname.slice(0, idx + marker.length)}c_fill,ar_16:9,g_auto,f_auto,q_auto/${after}`;
    return `${parsed.origin}${transformedPath}${parsed.search}`;
  } catch {
    return url;
  }
}

export function getHoverPreviewVideoUrl(url) {
  if (!url || typeof url !== 'string') return url || '';
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith('cloudinary.com')) return url;
    const marker = '/video/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return url;
    const after = parsed.pathname.slice(idx + marker.length);
    if (after.startsWith('w_480,')) return url;
    const transformedPath = `${parsed.pathname.slice(0, idx + marker.length)}w_480,c_limit,q_auto:eco,f_auto,ac_none/${after}`;
    return `${parsed.origin}${transformedPath}${parsed.search}`;
  } catch {
    return url;
  }
}
