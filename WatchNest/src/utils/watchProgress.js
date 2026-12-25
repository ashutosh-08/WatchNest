const STORAGE_KEY = 'wn_watch_progress';
const MAX_ENTRIES = 100;

const readAll = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writeAll = (data) => {
  try {
    const entries = Object.entries(data);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    void 0;
  }
};

export function getWatchProgress(videoId) {
  if (!videoId) return null;
  const all = readAll();
  const entry = all[String(videoId)];
  if (!entry || !Number.isFinite(entry.currentTime) || !Number.isFinite(entry.duration)) {
    return null;
  }
  return entry;
}

export function saveWatchProgress(videoId, currentTime, duration) {
  if (!videoId) return;
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return;

  const ratio = currentTime / duration;
  if (ratio >= 0.95) {
    clearWatchProgress(videoId);
    return;
  }
  if (currentTime < 5) return;

  const all = readAll();
  all[String(videoId)] = {
    currentTime: Math.floor(currentTime),
    duration: Math.floor(duration),
    updatedAt: Date.now(),
  };
  writeAll(all);
}

export function clearWatchProgress(videoId) {
  if (!videoId) return;
  const all = readAll();
  if (!Object.prototype.hasOwnProperty.call(all, String(videoId))) return;
  delete all[String(videoId)];
  writeAll(all);
}

export function getResumeRatio(videoId) {
  const entry = getWatchProgress(videoId);
  if (!entry || entry.duration <= 0) return 0;
  const ratio = entry.currentTime / entry.duration;
  if (entry.currentTime < 5 || ratio <= 0.02 || ratio >= 0.95) return 0;
  return Math.min(1, Math.max(0, ratio));
}
