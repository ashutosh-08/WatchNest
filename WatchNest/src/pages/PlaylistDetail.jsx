import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { playlistService } from '../services/api.service';

export default function PlaylistDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [playlist, setPlaylist] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingIds, setRemovingIds] = useState([]);

  const fetchPlaylist = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await playlistService.getPlaylistById(id);
      setPlaylist(res?.data?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load playlist');
      setPlaylist(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchPlaylist();
    }
  }, [id]);

  const isOwner = Boolean(
    user?._id && playlist?.creator?._id && String(user._id) === String(playlist.creator._id)
  );

  const handleRemoveVideo = async (videoId) => {
    if (!isOwner || !videoId || removingIds.includes(videoId)) return;
    setRemovingIds((prev) => [...prev, videoId]);
    try {
      await playlistService.removeVideoFromPlaylist(id, videoId);
      setPlaylist((prev) =>
        prev
          ? {
              ...prev,
              videos: (prev.videos || []).filter((video) => video._id !== videoId),
            }
          : prev
      );
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to remove video from playlist');
    } finally {
      setRemovingIds((prev) => prev.filter((item) => item !== videoId));
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#39FF14]"></div>
      </div>
    );
  }

  if (error || !playlist) {
    return (
      <div className="max-w-4xl mx-auto bg-[#1C2128]/95 border border-white/10 rounded-2xl p-8 text-center">
        <p className="text-rose-300 mb-4">{error || 'Playlist not found'}</p>
        <Link
          to="/"
          className="inline-block px-4 py-2 rounded-lg border border-[#00F0FF]/50 text-[#00F0FF] hover:bg-[#00F0FF]/10 transition text-sm"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  const videos = Array.isArray(playlist.videos) ? playlist.videos : [];
  const creatorName = playlist?.creator?.fullName || playlist?.creator?.username || 'Unknown creator';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.14em] text-[#00F0FF] mb-2">Playlist</p>
            <h1 className="text-3xl font-bold text-white">{playlist.name}</h1>
            {playlist.description && (
              <p className="text-white/75 mt-2 max-w-2xl">{playlist.description}</p>
            )}
            <div className="flex items-center gap-3 mt-4 text-sm text-white/70">
              <span>By {creatorName}</span>
              <span>•</span>
              <span>
                {videos.length} {videos.length === 1 ? 'video' : 'videos'}
              </span>
            </div>
          </div>
          <Link
            to="/profile"
            className="px-4 py-2 rounded-lg border border-white/15 text-white/80 hover:text-white hover:bg-white/10 transition text-sm"
          >
            My Profile
          </Link>
        </div>
      </div>

      <div className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        {videos.length === 0 ? (
          <div className="py-12 text-center text-white/60">No videos in this playlist yet.</div>
        ) : (
          <div className="space-y-4">
            {videos.map((video, index) => {
              const isRemoving = removingIds.includes(video._id);
              const ownerName =
                video?.ownerDetails?.fullName || video?.ownerDetails?.username || 'Unknown creator';
              return (
                <div
                  key={video._id}
                  className="border border-white/10 bg-white/[0.03] rounded-xl p-4 flex flex-col sm:flex-row gap-4 items-start sm:items-center"
                >
                  <span className="text-sm font-mono text-white/45 w-6 text-center hidden sm:block">
                    {index + 1}
                  </span>
                  <Link to={`/watch/${video._id}`} className="shrink-0">
                    <img
                      src={video.thumbnail || '/placeholder.png'}
                      alt={video.title}
                      className="w-44 h-24 object-cover rounded-lg border border-white/10"
                    />
                  </Link>
                  <div className="flex-1 min-w-0">
                    <Link
                      to={`/watch/${video._id}`}
                      className="text-lg font-semibold text-white hover:text-[#00F0FF] transition block truncate"
                    >
                      {video.title}
                    </Link>
                    <p className="text-sm text-white/65 mt-1">{ownerName}</p>
                    <p className="text-xs text-white/50 mt-0.5">{video.views || 0} views</p>
                  </div>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleRemoveVideo(video._id)}
                      disabled={isRemoving}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-400/50 text-rose-300 hover:bg-rose-500/15 transition disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isRemoving ? 'Removing...' : 'Remove'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
