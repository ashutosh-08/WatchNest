import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { userService } from '../services/api.service';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export default function Settings() {
  const { user, syncUser } = useAuth();
  const toast = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState({ type: '', text: '' });

  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [coverFile, setCoverFile] = useState(null);
  const [coverPreview, setCoverPreview] = useState('');
  const [savingCover, setSavingCover] = useState(false);
  const [brandingFeedback, setBrandingFeedback] = useState({ type: '', text: '' });

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState({ type: '', text: '' });

  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [historyFeedback, setHistoryFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    setFullName(user?.fullName || '');
    setEmail(user?.email || '');
  }, [user?.fullName, user?.email]);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  useEffect(() => {
    return () => {
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

  const validateImageFile = (file) => {
    if (!file) return 'Please select an image file.';
    if (!file.type.startsWith('image/')) return 'Only image files are allowed.';
    if (file.size > MAX_IMAGE_BYTES) return 'Image size must be 5 MB or smaller.';
    return '';
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail) {
      setProfileFeedback({ type: 'error', text: 'Full Name and Email are required.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }

    setSavingProfile(true);
    setProfileFeedback({ type: '', text: '' });
    try {
      const res = await userService.updateAccountDetails(trimmedName, trimmedEmail);
      const updatedUser = res?.data?.data;
      if (updatedUser) syncUser(updatedUser);
      setProfileFeedback({ type: 'success', text: 'Profile details updated.' });
      toast.success('Profile details updated.');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update profile details.';
      setProfileFeedback({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errorMsg = validateImageFile(file);
    if (errorMsg) {
      setBrandingFeedback({ type: 'error', text: errorMsg });
      return;
    }
    setBrandingFeedback({ type: '', text: '' });
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleCoverChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errorMsg = validateImageFile(file);
    if (errorMsg) {
      setBrandingFeedback({ type: 'error', text: errorMsg });
      return;
    }
    setBrandingFeedback({ type: '', text: '' });
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
  };

  const handleSaveAvatar = async () => {
    if (!avatarFile || savingAvatar) return;
    setSavingAvatar(true);
    setBrandingFeedback({ type: '', text: '' });
    try {
      const formData = new FormData();
      formData.append('avatar', avatarFile);
      const res = await userService.updateAvatar(formData);
      const updatedUser = res?.data?.data;
      if (updatedUser) syncUser(updatedUser);
      setAvatarFile(null);
      setAvatarPreview('');
      setBrandingFeedback({ type: 'success', text: 'Avatar updated successfully.' });
      toast.success('Avatar updated successfully.');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update avatar.';
      setBrandingFeedback({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSaveCover = async () => {
    if (!coverFile || savingCover) return;
    setSavingCover(true);
    setBrandingFeedback({ type: '', text: '' });
    try {
      const formData = new FormData();
      formData.append('coverImage', coverFile);
      const res = await userService.updateCoverImage(formData);
      const updatedUser = res?.data?.data;
      if (updatedUser) syncUser(updatedUser);
      setCoverFile(null);
      setCoverPreview('');
      setBrandingFeedback({ type: 'success', text: 'Cover image updated successfully.' });
      toast.success('Cover image updated successfully.');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to update cover image.';
      setBrandingFeedback({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setSavingCover(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!oldPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) {
      setPasswordFeedback({ type: 'error', text: 'All password fields are required.' });
      return;
    }
    if (newPassword.trim().length < 6) {
      setPasswordFeedback({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', text: 'New passwords do not match.' });
      return;
    }

    setSavingPassword(true);
    setPasswordFeedback({ type: '', text: '' });
    try {
      await userService.changePassword(oldPassword, newPassword, confirmPassword);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ type: 'success', text: 'Password changed successfully.' });
      toast.success('Password changed successfully.');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to change password.';
      setPasswordFeedback({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleClearHistory = async () => {
    if (clearingHistory) return;
    setClearingHistory(true);
    setHistoryFeedback({ type: '', text: '' });
    try {
      const res = await userService.clearWatchHistory();
      const updatedUser = res?.data?.data;
      if (updatedUser) syncUser(updatedUser);
      setConfirmClearHistory(false);
      setHistoryFeedback({ type: 'success', text: 'Watch history cleared.' });
      toast.success('Watch history cleared.');
    } catch (err) {
      const msg = err?.response?.data?.message || 'Failed to clear watch history.';
      setHistoryFeedback({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setClearingHistory(false);
    }
  };

  const renderFeedback = (feedback) => {
    if (!feedback.text) return null;
    return (
      <p
        className={`text-sm mt-3 ${
          feedback.type === 'success' ? 'text-[#00FF94]' : 'text-rose-300'
        }`}
      >
        {feedback.text}
      </p>
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.14em] text-[#00F0FF] mb-1">Account</p>
        <h1 className="text-3xl font-bold text-white">Settings</h1>
      </div>

      <section className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <h2 className="text-xl font-semibold text-white mb-4">Profile Details</h2>
        <form onSubmit={handleProfileSubmit} className="space-y-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
              Username
            </label>
            <input
              type="text"
              value={user?.username ? `@${user.username}` : ''}
              readOnly
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C]/70 border border-white/10 text-white/55 text-sm cursor-not-allowed"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C] border border-white/15 text-white text-sm focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C] border border-white/15 text-white text-sm focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-lg bg-[#39FF14] text-black font-semibold text-sm hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
          {renderFeedback(profileFeedback)}
        </form>
      </section>

      <section className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <h2 className="text-xl font-semibold text-white mb-4">Channel Branding</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <p className="text-sm font-medium text-white/85">Avatar</p>
            <img
              src={avatarPreview || user?.avatar || '/image.png'}
              alt="Avatar preview"
              className="w-24 h-24 rounded-full object-cover border border-[#00F0FF]/50 bg-[#080A0C]"
            />
            <input
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="block w-full text-xs text-white/70 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-white/15 file:bg-white/5 file:text-white hover:file:bg-white/10"
            />
            <button
              type="button"
              onClick={handleSaveAvatar}
              disabled={!avatarFile || savingAvatar}
              className="px-4 py-2 rounded-lg bg-[#39FF14] text-black font-semibold text-sm hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingAvatar ? 'Uploading...' : 'Save Avatar'}
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium text-white/85">Cover Image</p>
            {coverPreview || user?.coverImage ? (
              <img
                src={coverPreview || user?.coverImage}
                alt="Cover preview"
                className="w-full h-24 rounded-xl object-cover border border-white/15 bg-[#080A0C]"
              />
            ) : (
              <div className="w-full h-24 rounded-xl border border-white/10 bg-[#080A0C] flex items-center justify-center text-xs text-white/40 uppercase tracking-wider">
                No Cover Image
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handleCoverChange}
              className="block w-full text-xs text-white/70 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-white/15 file:bg-white/5 file:text-white hover:file:bg-white/10"
            />
            <button
              type="button"
              onClick={handleSaveCover}
              disabled={!coverFile || savingCover}
              className="px-4 py-2 rounded-lg bg-[#39FF14] text-black font-semibold text-sm hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingCover ? 'Uploading...' : 'Save Cover'}
            </button>
          </div>
        </div>
        {renderFeedback(brandingFeedback)}
      </section>

      <section className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <h2 className="text-xl font-semibold text-white mb-4">Security</h2>
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
                Current Password
              </label>
              <input
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C] border border-white/15 text-white text-sm focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C] border border-white/15 text-white text-sm focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase tracking-wider text-white/60 mb-1.5">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080A0C] border border-white/15 text-white text-sm focus:outline-none focus:border-[#00F0FF]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPassword}
            className="px-5 py-2.5 rounded-lg bg-[#39FF14] text-black font-semibold text-sm hover:brightness-110 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {savingPassword ? 'Updating...' : 'Change Password'}
          </button>
          {renderFeedback(passwordFeedback)}
        </form>
      </section>

      <section className="bg-[#1C2128]/95 border border-white/10 rounded-2xl shadow-[0_18px_40px_rgba(0,0,0,0.35)] p-6">
        <h2 className="text-xl font-semibold text-white mb-2">Watch History</h2>
        <p className="text-sm text-white/65 mb-4">
          Remove all previously watched videos from your account history.
        </p>
        {confirmClearHistory ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-white/85">Clear your entire watch history?</span>
            <button
              type="button"
              onClick={handleClearHistory}
              disabled={clearingHistory}
              className="px-4 py-2 rounded-lg border border-rose-400/60 bg-rose-500/20 text-rose-200 font-semibold text-sm hover:bg-rose-500/30 transition disabled:opacity-50"
            >
              {clearingHistory ? 'Clearing...' : 'Confirm Clear'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearHistory(false)}
              disabled={clearingHistory}
              className="px-4 py-2 rounded-lg border border-white/15 text-white/75 hover:text-white text-sm transition"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClearHistory(true)}
            className="px-4 py-2 rounded-lg border border-rose-400/50 text-rose-300 hover:bg-rose-500/15 font-semibold text-sm transition"
          >
            Clear Watch History
          </button>
        )}
        {renderFeedback(historyFeedback)}
      </section>
    </div>
  );
}
