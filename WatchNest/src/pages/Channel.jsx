import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { playlistService, subscriptionService, userService, videoService } from '../services/api.service';

export default function Channel() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const [channel, setChannel] = useState(null);
  const [loadingChannel, setLoadingChannel] = useState(true);
  const [channelError, setChannelError] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscribersCount, setSubscribersCount] = useState(0);
  const [subscribing, setSubscribing] = useState(false);
  const [activeTab, setActiveTab] = useState('videos');
  const [videos, setVideos] = useState([]);
  const [loadingVideos, setLoadingVideos] = useState(true);
  const [playlists, setPlaylists] = useState([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [hasLoadedPlaylists, setHasLoadedPlaylists] = useState(false);

  const getAvatarSrc = (avatar, name = 'User') => {
    if (avatar) return avatar;
    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('') || 'U';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='128' height='128'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#1C2128'/><stop offset='100%' stop-color='#101419'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' font-size='44' font-family='Arial, sans-serif' fill='#00F0FF'>${initials}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  };

  useEffect(() => {
    let active = true;
    const fetchChannelData = async () => {
      try {
        setLoadingChannel(true);
        setChannelError('');
        setVideos([]);
        setPlaylists([]);
        setHasLoadedPlaylists(false);
        setActiveTab('videos');

        const profileRes = await userService.getChannelProfile(username);
        if (!active) return;
        const profile = profileRes?.data?.data || null;
        setChannel(profile);
        setIsSubscribed(Boolean(profile?.isSubscribed));
        setSubscribersCount(Number(profile?.subscribersCount) || 0);
        setLoadingChannel(false);

        if (profile?._id) {
          setLoadingVideos(true);
          try {
            const videosRes = await videoService.getChannelVideos(profile._id, 1, 24);
            if (!active) return;
            const payload = videosRes?.data?.data;
            const list = Array.isArray(payload) ? payload : payload?.videos;
            setVideos(Array.isArray(list) ? list : []);
          } catch {
            if (!active) return;
            setVideos([]);
          } finally {
            if (active) setLoadingVideos(false);
          }
        } else {
          setLoadingVideos(false);
        }
      } catch (err) {
        if (!active) return;
        setChannel(null);
        setChannelError(err?.response?.data?.message || 'Channel not found');
        setLoadingChannel(false);
        setLoadingVideos(false);
      }
    };

    if (username) {
      fetchChannelData();
    }

    return () => {
      active = false;
    };
  }, [username]);

  useEffect(() => {
    let active = true;
    const fetchChannelPlaylists = async () => {
      if (!channel?._id || activeTab !== 'playlists' || hasLoadedPlaylists) return;
      try {
        setLoadingPlaylists(true);
        const res = await playlistService.getUserPlaylists(channel._id);
        if (!active) return;
        const list = res?.data?.data;
        setPlaylists(Array.isArray(list) ? list : []);
        setHasLoadedPlaylists(true);
      } catch {
        if (!active) return;
        setPlaylists([]);
      } finally {
        if (active) setLoadingPlaylists(false);
      }
    };

    fetchChannelPlaylists();
    return () => {
      active = false;
    };
  }, [channel?._id, activeTab, hasLoadedPlaylists]);

  const isOwnChannel = Boolean(
    user?._id && channel?._id && String(user._id) === String(channel._id)
  );

  const handleToggleSubscription = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    if (!channel?._id || isOwnChannel || subscribing) return;

    const prevSubscribed = isSubscribed;
    const prevCount = subscribersCount;
    setSubscribing(true);
    setIsSubscribed(!prevSubscribed);
    setSubscribersCount(Math.max(0, prevCount + (prevSubscribed ? -1 : 1)));

    try {
      const res = await subscriptionService.toggleSubscription(channel._id);
      const payload = res?.data?.data;
      if (typeof payload?.isSubscribed === 'boolean') setIsSubscribed(payload.isSubscribed);
      if (typeof payload?.subscribersCount === 'number') {
        setSubscribersCount(payload.subscribersCount);
      }
    } catch {
      setIsSubscribed(prevSubscribed);
      setSubscribersCount(prevCount);
    } finally {
      setSubscribing(false);
    }
  };

  if (loadingChannel) {
    return (
      <div className="flex justify-center items-center min-h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#39FF14]"></div>
      </div>
    );
  }

  if (channelError || !channel) {
    return (
      <div className="max-w-3xl mx-auto bg-[#1C2128]/95 border border-white/10 rounded-2xl p-10 text-center">
        <h1 className="text-2xl font-bold text-white mb-2">Channel Not Found</h1>
        <p className="text-white/65 mb-6">{channelError || 'This channel does not exist.'}</p>
        <Link
          to="/"
          className="inline-block px-5 py-2.5 rounded-lg bg-[#39FF14] text-black font-semibold hover:brightness-110 transition text-sm"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const displayName = channel.fullName || channel.fullname || channel.username || 'Creator';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] overflow-hidden">
        {channel.coverImage ? (
          <img
            src={channel.coverImage}
            alt={`${displayName} banner`}
            className="w-full h-44 sm:h-56 object-cover border-b border-white/10"
          />
        ) : (
          <div className="w-full h-44 sm:h-56 bg-[linear-gradient(135deg,#080A0C_0%,#141B22_55%,#0a1914_100%)] border-b border-white/10" />
        )}

        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={getAvatarSrc(channel.avatar, displayName)}
              alt={displayName}
              className="w-20 h-20 rounded-full object-cover border-2 border-[#00F0FF]/50 bg-[#080A0C]"
            />
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white">{displayName}</h1>
              <p className="text-sm text-white/65">@{channel.username}</p>
              <p className="text-xs text-white/55 mt-1">
                {subscribersCount} {subscribersCount === 1 ? 'subscriber' : 'subscribers'} •{' '}
                {videos.length} {videos.length === 1 ? 'video' : 'videos'}
              </p>
            </div>
          </div>

          {isOwnChannel ? (
            <Link
              to="/profile"
              className="px-5 py-2.5 rounded-full font-semibold text-sm border border-[#00F0FF]/60 text-[#00F0FF] hover:bg-[#00F0FF]/10 transition text-center"
            >
              Manage Channel
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleToggleSubscription}
              disabled={subscribing}
              aria-pressed={isSubscribed}
              className={`px-6 py-2.5 rounded-full font-semibold text-sm transition disabled:opacity-50 disabled:cursor-not-allowed ${
                isSubscribed
                  ? 'bg-[#39FF14]/15 text-[#39FF14] border border-[#39FF14]/60'
                  : 'bg-[#39FF14] text-black hover:brightness-110'
              }`}
            >
              {subscribing ? 'Please wait...' : isSubscribed ? 'Supporter' : 'Subscribe'}
            </button>
          )}
        </div>
      </div>

      <div className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <div className="flex items-center gap-2 mb-6">
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg border transition ${
              activeTab === 'videos'
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/50'
                : 'bg-white/5 text-white/70 border-white/10 hover:text-white'
            }`}
          >
            Videos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('playlists')}
            className={`px-4 py-2 text-sm font-semibold rounded-lg border transition ${
              activeTab === 'playlists'
                ? 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/50'
                : 'bg-white/5 text-white/70 border-white/10 hover:text-white'
            }`}
          >
            Playlists
          </button>
        </div>

        {activeTab === 'videos' ? (
          loadingVideos ? (
            <div className="py-10 text-center text-white/60">Loading videos...</div>
          ) : videos.length === 0 ? (
            <div className="py-10 text-center text-white/60">No published videos yet.</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {videos.map((video) => (
                <Link
                  key={video._id}
                  to={`/watch/${video._id}`}
                  className="border border-white/10 bg-white/[0.03] rounded-xl overflow-hidden hover:border-[#00F0FF]/50 transition group"
                >
                  <img
                    src={video.thumbnail || '/placeholder.png'}
                    alt={video.title}
                    className="w-full h-44 object-cover border-b border-white/10"
                  />
                  <div className="p-3">
                    <h3 className="text-white font-semibold truncate group-hover:text-[#00F0FF] transition">
                      {video.title}
                    </h3>
                    <p className="text-xs text-white/55 mt-1">{video.views || 0} views</p>
                  </div>
                </Link>
              ))}
            </div>
          )
        ) : loadingPlaylists ? (
          <div className="py-10 text-center text-white/60">Loading playlists...</div>
        ) : playlists.length === 0 ? (
          <div className="py-10 text-center text-white/60">No playlists yet.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {playlists.map((playlist) => {
              const videoCount = playlist.videosCount ?? (playlist.videos?.length || 0);
              return (
                <Link
                  key={playlist._id}
                  to={`/playlist/${playlist._id}`}
                  className="border border-white/10 bg-white/[0.03] rounded-xl overflow-hidden hover:border-[#00F0FF]/50 transition group"
                >
                  <div className="relative">
                    {playlist.coverThumbnail ? (
                      <img
                        src={playlist.coverThumbnail}
                        alt={playlist.name}
                        className="w-full h-44 object-cover border-b border-white/10"
                      />
                    ) : (
                      <div className="w-full h-44 bg-[#080A0C] border-b border-white/10 flex items-center justify-center text-xs uppercase tracking-widest text-white/40">
                        Empty Playlist
                      </div>
                    )}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 text-xs rounded bg-black/80 text-white border border-white/15">
                      {videoCount} {videoCount === 1 ? 'video' : 'videos'}
                    </span>
                  </div>
                  <div className="p-3">
                    <h3 className="text-white font-semibold truncate group-hover:text-[#00F0FF] transition">
                      {playlist.name}
                    </h3>
                    {playlist.description && (
                      <p className="text-xs text-white/65 mt-1 line-clamp-2">{playlist.description}</p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
