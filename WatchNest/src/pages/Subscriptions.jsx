import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { subscriptionService } from '../services/api.service';
import VideoCard from '../components/VideoCard';
import { VideoGridSkeleton } from '../components/VideoCardSkeleton';

const getAvatarSrc = (avatar, name = 'User') => {
  if (avatar) return avatar;
  const initials =
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='100%' height='100%' rx='32' fill='#1C2128'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='22' font-family='Inter, Arial' fill='#00F0FF'>${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

export default function Subscriptions() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const [channels, setChannels] = useState([]);
  const [videos, setVideos] = useState([]);
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    const requestId = ++requestIdRef.current;
    const isInitialPage = page === 1;

    const fetchFeed = async () => {
      if (isInitialPage) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError('');

      try {
        const res = await subscriptionService.getSubscriptionsFeed(page, 12, selectedChannelId);
        if (requestId !== requestIdRef.current) return;

        const payload = res?.data?.data || {};
        const nextChannels = Array.isArray(payload.channels) ? payload.channels : [];
        const nextVideos = Array.isArray(payload.videos) ? payload.videos : [];

        setChannels(nextChannels);
        setVideos((prev) => (isInitialPage ? nextVideos : [...prev, ...nextVideos]));
        setHasMore(Boolean(payload.hasMore));
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setError(err?.response?.data?.message || 'Failed to load subscriptions feed.');
        if (isInitialPage) setVideos([]);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    };

    fetchFeed();
  }, [authLoading, isAuthenticated, page, selectedChannelId]);

  const handleSelectChannel = (channelId) => {
    if (channelId === selectedChannelId) return;
    setSelectedChannelId(channelId);
    setPage(1);
  };

  if (authLoading) {
    return (
      <section className="space-y-6">
        <div className="h-8 w-48 rounded wn-shimmer" />
        <VideoGridSkeleton count={8} />
      </section>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto my-10 rounded-2xl border border-white/10 bg-[#12161C] p-10 text-center shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        <p className="text-xs uppercase tracking-[0.18em] text-[#00F0FF] mb-2">Subscriptions</p>
        <h1 className="font-display tracking-[-0.02em] text-2xl font-bold text-white mb-2">
          Sign in to see your feed
        </h1>
        <p className="text-sm text-white/65 mb-6">
          Follow your favorite WatchNest creators to catch their newest uploads in one place.
        </p>
        <Link
          to="/login"
          className="inline-block px-6 py-2.5 rounded-xl bg-[#39FF14] text-black text-sm font-semibold hover:brightness-110 transition"
        >
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <section className="space-y-6 text-white">
      <div>
        <p className="text-xs uppercase tracking-[0.16em] text-[#00F0FF] mb-1">Feed</p>
        <h1 className="font-display tracking-[-0.02em] text-2xl sm:text-3xl font-bold text-white">
          Subscriptions
        </h1>
      </div>

      {channels.length > 0 && (
        <div className="overflow-x-auto wn-no-scrollbar">
          <div className="flex items-center gap-2.5 min-w-max">
            <button
              type="button"
              onClick={() => handleSelectChannel('')}
              className={`px-4 py-2 rounded-full text-sm font-medium border transition ${
                selectedChannelId === ''
                  ? 'bg-[#39FF14] text-black border-[#39FF14] font-semibold'
                  : 'bg-[#12161C] text-white/80 border-white/10 hover:text-white hover:border-white/25'
              }`}
            >
              All
            </button>
            {channels.map((channel) => {
              const name = channel.fullName || channel.username || 'Creator';
              const active = selectedChannelId === channel._id;
              return (
                <button
                  key={channel._id}
                  type="button"
                  onClick={() => handleSelectChannel(channel._id)}
                  className={`inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full text-sm font-medium border transition ${
                    active
                      ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/55'
                      : 'bg-[#12161C] text-white/85 border-white/10 hover:text-white hover:border-white/25'
                  }`}
                >
                  <img
                    src={getAvatarSrc(channel.avatar, name)}
                    alt={name}
                    className="w-6 h-6 rounded-full object-cover border border-white/15"
                  />
                  <span className="max-w-[140px] truncate">{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loading ? (
        <VideoGridSkeleton count={8} />
      ) : error ? (
        <div className="rounded-2xl border border-white/10 bg-[#12161C] p-10 text-center text-rose-300">
          {error}
        </div>
      ) : videos.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12161C] p-12 text-center">
          <h2 className="font-display text-xl font-semibold text-white mb-2">
            {channels.length === 0
              ? 'You have not subscribed to any channels yet'
              : 'No videos from this channel yet'}
          </h2>
          <p className="text-sm text-white/65 mb-6">
            {channels.length === 0
              ? 'Explore trending streams on Home and subscribe to creators you enjoy.'
              : 'Try selecting All to view uploads from your other subscriptions.'}
          </p>
          {channels.length === 0 ? (
            <Link
              to="/"
              className="inline-block px-5 py-2.5 rounded-xl bg-[#39FF14] text-black text-sm font-semibold hover:brightness-110 transition"
            >
              Browse Home
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => handleSelectChannel('')}
              className="px-5 py-2.5 rounded-xl bg-[#39FF14] text-black text-sm font-semibold hover:brightness-110 transition"
            >
              Show All Subscriptions
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {videos.map((video) => (
              <VideoCard key={video._id} video={video} />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-4">
              <button
                type="button"
                onClick={() => setPage((prev) => prev + 1)}
                disabled={loadingMore}
                className="px-6 py-2.5 rounded-xl border border-[#00F0FF]/50 text-[#00F0FF] text-sm font-semibold hover:bg-[#00F0FF]/10 transition disabled:opacity-50"
              >
                {loadingMore ? 'Loading...' : 'Load More'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
