import React from 'react';
import { Link } from 'react-router-dom';

const formatViews = (views = 0) => {
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M views`;
  if (views >= 1000) return `${(views / 1000).toFixed(1)}K views`;
  return `${views} views`;
};

const formatRelativeDate = (date) => {
  if (!date) return '';
  const diff = Date.now() - new Date(date).getTime();
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (hours < 1) return 'just now';
  if (hours < 24) return `${hours}h ago`;
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
};

const formatDuration = (duration = 0) => {
  const safe = Math.max(0, Math.floor(Number(duration) || 0));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

const getAvatarSrc = (avatar, name = 'User') => {
  if (avatar) return avatar;
  const initials =
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80'><rect width='100%' height='100%' rx='40' fill='#1C2128'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='28' font-family='Inter, Arial' fill='#00F0FF'>${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const resolveOwner = (video) => {
  if (!video) return {};
  const owner = video.owner;
  if (owner && typeof owner === 'object' && (owner.username || owner.fullName || owner.avatar)) {
    return owner;
  }
  return video.ownerDetails || {};
};

export default function VideoCard({ video, showOwner = true, actions = null }) {
  if (!video?._id) return null;

  const owner = resolveOwner(video);
  const ownerName = owner.fullName || owner.username || 'Unknown creator';
  const ownerUsername = owner.username;
  const dateLabel = formatRelativeDate(video.createdAt);

  return (
    <article className="wn-hover-glow rounded-2xl border border-white/10 bg-[#12161C] overflow-hidden flex flex-col">
      <Link to={`/watch/${video._id}`} className="group relative block aspect-video bg-black overflow-hidden">
        <img
          src={video.thumbnail || '/placeholder.png'}
          alt={video.title}
          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition duration-300"
        />
        {Number(video.duration) > 0 && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 text-[11px] font-mono font-medium rounded bg-black/80 text-white border border-white/10">
            {formatDuration(video.duration)}
          </span>
        )}
        {video.isPublished === false && (
          <span className="absolute top-2 left-2 px-2 py-0.5 text-[11px] font-semibold rounded-full bg-amber-500/20 text-amber-300 border border-amber-300/40 backdrop-blur-sm">
            Unpublished
          </span>
        )}
      </Link>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
        <div className="flex gap-3">
          {showOwner &&
            (ownerUsername ? (
              <Link to={`/channel/${ownerUsername}`} className="shrink-0">
                <img
                  src={getAvatarSrc(owner.avatar, ownerName)}
                  alt={ownerName}
                  className="w-9 h-9 rounded-full object-cover border border-white/15 hover:border-[#00F0FF] transition"
                />
              </Link>
            ) : (
              <img
                src={getAvatarSrc(owner.avatar, ownerName)}
                alt={ownerName}
                className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
              />
            ))}

          <div className="min-w-0 flex-1">
            <Link to={`/watch/${video._id}`} className="block">
              <h3 className="text-sm sm:text-base font-semibold text-white leading-snug line-clamp-2 hover:text-[#00F0FF] transition">
                {video.title}
              </h3>
            </Link>
            {showOwner &&
              (ownerUsername ? (
                <Link
                  to={`/channel/${ownerUsername}`}
                  className="text-xs text-[#00F0FF]/90 hover:underline truncate mt-1 block"
                >
                  @{ownerUsername}
                </Link>
              ) : (
                <p className="text-xs text-white/60 truncate mt-1">{ownerName}</p>
              ))}
            <p className="text-xs text-white/55 truncate mt-0.5">
              {formatViews(video.views || 0)}
              {dateLabel ? ` • ${dateLabel}` : ''}
            </p>
          </div>
        </div>

        {actions ? <div className="pt-2 border-t border-white/10">{actions}</div> : null}
      </div>
    </article>
  );
}
