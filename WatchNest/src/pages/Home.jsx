import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { videoService } from '../services/api.service';
import { getOptimizedThumbnail } from '../utils/media';
import VideoCard from '../components/VideoCard';
import { VideoGridSkeleton } from '../components/VideoCardSkeleton';

const TOPIC_FILTERS = [
  'All',
  'Music',
  'Gaming',
  'Tech',
  'Podcasts',
  'News',
  'Comedy',
  'Movies',
  'Documentary',
];

const formatViews = (views = 0) => {
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M views`;
  if (views >= 1000) return `${(views / 1000).toFixed(1)}K views`;
  return `${views} views`;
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

const resolveHeroOwner = (video) => {
  if (!video) return {};
  const owner = video.owner;
  if (owner && typeof owner === 'object' && (owner.username || owner.fullName || owner.avatar)) {
    return owner;
  }
  return video.ownerDetails || {};
};

export default function Home() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const searchTerm = searchParams.get('search') || '';
  const { isAuthenticated } = useAuth();
  const toast = useToast();
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [activeFilter, setActiveFilter] = useState('All');

  useEffect(() => {
    const fetchVideos = async () => {
      try {
        setLoading(true);
        const res = await videoService.getAllVideos(page, 18);
        const payload = res?.data?.data;
        const list = Array.isArray(payload) ? payload : payload?.videos;
        setVideos(Array.isArray(list) ? list : []);
      } catch (err) {
        console.error('Failed to fetch videos:', err);
        setVideos([]);
      } finally {
        setLoading(false);
      }
    };

    fetchVideos();
  }, [page]);

  const filteredVideos = useMemo(() => {
    const term = (searchTerm || (activeFilter !== 'All' ? activeFilter : '')).toLowerCase();
    if (!term) return videos;
    return videos.filter((video) => {
      const title = (video?.title || '').toLowerCase();
      const description = (video?.description || '').toLowerCase();
      return title.includes(term) || description.includes(term);
    });
  }, [videos, activeFilter, searchTerm]);

  const heroVideo = filteredVideos[0];
  const feedVideos = heroVideo ? filteredVideos.slice(1) : filteredVideos;
  const heroOwner = resolveHeroOwner(heroVideo);
  const heroOwnerName = heroOwner.fullName || heroOwner.username || 'Unknown creator';

  const handleHeroWatchlist = () => {
    if (!heroVideo?._id) return;
    if (!isAuthenticated) {
      toast.info('Sign in to save videos to a playlist.');
      navigate('/login');
      return;
    }
    navigate(`/watch/${heroVideo._id}`);
  };

  return (
    <section className="space-y-5 text-white">
      <div className="rounded-2xl border border-white/10 bg-[#12161C] shadow-[0_24px_60px_rgba(0,0,0,0.45)] relative overflow-hidden lg:h-[235px]">
        {loading ? (
          <div className="h-full p-5 grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-center">
            <div className="space-y-3">
              <div className="h-3 w-36 rounded wn-shimmer" />
              <div className="h-7 w-3/4 rounded wn-shimmer" />
              <div className="h-4 w-56 rounded wn-shimmer" />
              <div className="flex gap-3 pt-1">
                <div className="h-9 w-28 rounded-xl wn-shimmer" />
                <div className="h-9 w-36 rounded-xl wn-shimmer" />
              </div>
            </div>
            <div className="aspect-video w-full rounded-xl wn-shimmer" />
          </div>
        ) : heroVideo ? (
          <>
            {heroVideo.thumbnail && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-2/3 opacity-25 blur-2xl scale-110"
                style={{
                  backgroundImage: `url(${getOptimizedThumbnail(heroVideo.thumbnail)})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
              />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#12161C_38%,rgba(18,22,28,0.88)_65%,rgba(18,22,28,0.45)_100%)]"
            />

            <div className="relative z-10 h-full p-5 md:px-6 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-5">
              <div className="min-w-0 flex-1 flex flex-col justify-center">
                <p className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-white/75">
                  <span className="w-2 h-2 rounded-full bg-[#FF2E54] animate-pulse" />
                  Trending Premiere
                </p>
                <h1 className="font-sora text-xl md:text-2xl lg:text-3xl font-bold leading-snug mt-1.5 line-clamp-2 max-w-2xl">
                  {heroVideo.title}
                </h1>

                <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs text-white/70">
                  {heroOwner.username ? (
                    <Link
                      to={`/channel/${heroOwner.username}`}
                      className="inline-flex items-center gap-2 hover:text-white transition"
                    >
                      <img
                        src={getAvatarSrc(heroOwner.avatar, heroOwnerName)}
                        alt={heroOwnerName}
                        className="w-6 h-6 rounded-full object-cover border border-white/20"
                      />
                      <span className="font-medium text-white/90">{heroOwnerName}</span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <img
                        src={getAvatarSrc(heroOwner.avatar, heroOwnerName)}
                        alt={heroOwnerName}
                        className="w-6 h-6 rounded-full object-cover border border-white/20"
                      />
                      <span className="font-medium text-white/90">{heroOwnerName}</span>
                    </span>
                  )}
                  <span className="text-white/40">•</span>
                  <span>{formatViews(heroVideo.views || 0)}</span>
                  {Number(heroVideo.duration) > 0 && (
                    <>
                      <span className="text-white/40">•</span>
                      <span>{formatDuration(heroVideo.duration)}</span>
                    </>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  <Link
                    to={`/watch/${heroVideo._id}`}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#FF2E54] text-white text-sm font-semibold hover:brightness-110 shadow-[0_8px_22px_rgba(255,46,84,0.28)] transition"
                  >
                    Play Now
                  </Link>
                  <button
                    type="button"
                    onClick={handleHeroWatchlist}
                    className="px-4 py-2 rounded-full bg-white/[0.06] text-white/90 text-sm font-medium border border-white/12 hover:bg-white/[0.12] transition"
                  >
                    + Add to Watchlist
                  </button>
                </div>
              </div>

              <Link to={`/watch/${heroVideo._id}`} className="group block shrink-0 lg:w-[340px]">
                <div className="rounded-xl overflow-hidden border border-white/15 aspect-video bg-black shadow-[0_14px_34px_rgba(0,0,0,0.5)]">
                  <img
                    src={getOptimizedThumbnail(heroVideo.thumbnail) || '/placeholder.png'}
                    alt={heroVideo.title}
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition duration-500"
                  />
                </div>
              </Link>
            </div>
          </>
        ) : (
          <p className="text-white/70 p-6">No featured video available right now.</p>
        )}
      </div>

      <div className="overflow-x-auto wn-no-scrollbar">
        <div className="flex gap-2.5 min-w-max">
          {TOPIC_FILTERS.map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setActiveFilter(filter)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition ${
                activeFilter === filter
                  ? 'bg-white text-[#080A0C] border-white font-semibold'
                  : 'bg-[#12161C] text-white/75 border-white/10 hover:text-white hover:border-white/25'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <VideoGridSkeleton count={8} />
      ) : feedVideos.length === 0 ? (
        <div className="text-center py-16 rounded-2xl bg-[#12161C] border border-white/10">
          <h3 className="text-xl font-semibold text-white">No videos found</h3>
          <p className="text-white/65 mt-2 text-sm">
            Try switching to another category filter to explore more streams.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {feedVideos.map((video) => (
              <VideoCard key={video._id} video={video} />
            ))}
          </div>

          <div className="flex justify-center items-center gap-3 pt-4">
            <button
              type="button"
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="px-4 py-2 text-sm border border-white/15 bg-[#12161C] rounded-lg hover:bg-white/10 disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              Previous
            </button>
            <span className="px-3 py-2 text-sm text-white/75">Page {page}</span>
            <button
              type="button"
              onClick={() => setPage(page + 1)}
              className="px-4 py-2 text-sm border border-white/15 bg-[#12161C] rounded-lg hover:bg-white/10 transition"
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
