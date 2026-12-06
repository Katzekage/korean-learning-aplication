import React, { useState, useEffect, useRef } from 'react';
import { X, LogOut, Check, RefreshCw, Link2, Lock, Sparkles, Palette, Calendar, Layers } from 'lucide-react';
import AvatarBadge from './AvatarBadge';
import {
  AVATAR_PRESETS,
  checkUsernameAvailability,
  computeDisplayStreak,
  computeStatsFromLocal,
  DISPLAY_NAME_MAX,
  formatAccountAge,
  formatCooldownRemaining,
  getCooldownStatus,
  isValidPhotoUrlValue,
  isValidUsernameFormat,
  NAME_CHANGE_COOLDOWN_DAYS,
  normalizeUsernameInput,
  PHOTO_URL_MAX,
  USERNAME_MAX,
} from '../services/AccountService';
import {
  APP_THEMES,
  calculateXPLevel,
  CEFR_COLORS,
  computeChapterProgressSummary,
  DEFAULT_FOUNDATIONS_COUNT,
  getLotSummary,
  getPreferredTheme,
  setPreferredTheme,
} from '../utils';

function formatReadableError(err, fallback) {
  const raw = err?.message || '';
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) return parsed.error;
    } catch {
      // fall through to raw message
    }
  }
  return raw || fallback;
}

export default function AccountModal({
  isOpen,
  onClose,
  user,
  profile,
  chapters = [],
  authLoading,
  onSignIn,
  onSignOut,
  onSaveProfile,
  onSyncNow,
  localStats,
}) {
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState({ state: 'idle', message: '' });
  const [photoUrl, setPhotoUrl] = useState('preset:tiger');
  const [customUrl, setCustomUrl] = useState('');
  const [showCustomUrl, setShowCustomUrl] = useState(false);
  const [liveLocal, setLiveLocal] = useState(() => localStats || computeStatsFromLocal());
  const [liveLots, setLiveLots] = useState(() => getLotSummary());
  const [liveChapterSummary, setLiveChapterSummary] = useState(() =>
    computeChapterProgressSummary(chapters)
  );
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedToast, setSavedToast] = useState(false);
  const [activeTheme, setActiveTheme] = useState(() => getPreferredTheme());

  const handleSelectTheme = (themeId) => {
    const applied = setPreferredTheme(themeId);
    setActiveTheme(applied);
  };

  const sessionInitRef = useRef({ open: false, uid: null });

  // Refresh live local stats whenever modal opens or progress changes
  useEffect(() => {
    if (!isOpen) return;
    const refresh = () => {
      setLiveLocal(computeStatsFromLocal());
      setLiveLots(getLotSummary());
      setLiveChapterSummary(computeChapterProgressSummary(chapters));
    };
    refresh();
    window.addEventListener('vocab-progress-updated', refresh);
    return () => window.removeEventListener('vocab-progress-updated', refresh);
  }, [isOpen, chapters]);

  // Initialize draft fields once per open / account switch (never clobber user typing)
  useEffect(() => {
    if (!isOpen) {
      sessionInitRef.current = { open: false, uid: null };
      return;
    }
    const uid = user?.uid || null;
    if (sessionInitRef.current.open && sessionInitRef.current.uid === uid) {
      return;
    }
    sessionInitRef.current = { open: true, uid };

    const initialName = profile?.displayName || user?.displayName || '';
    const initialUsername = profile?.username || '';
    const initialPhoto =
      profile?.photoUrl !== undefined
        ? profile.photoUrl
        : (user?.photoURL ?? 'preset:tiger');
    const isCustomHttps =
      /^https:\/\/.+/i.test(initialPhoto) && initialPhoto !== (user?.photoURL || '');

    setDisplayName(initialName);
    setUsername(initialUsername);
    setUsernameStatus({ state: 'idle', message: '' });
    setPhotoUrl(initialPhoto);
    setCustomUrl(isCustomHttps ? initialPhoto : '');
    setShowCustomUrl(isCustomHttps);
    setErrorMsg('');
    setSavedToast(false);
    setSyncDone(false);
  }, [isOpen, user, profile]);

  // If profile finishes loading while modal is open and username draft was still empty, populate username
  useEffect(() => {
    if (!isOpen || !user) return;
    if (!username && profile?.username) {
      setUsername(profile.username);
    }
  }, [isOpen, user, profile?.username, username]);

  // Live debounced username availability check
  useEffect(() => {
    if (!isOpen || !user?.uid) return;
    const clean = normalizeUsernameInput(username);
    const currentOwned = profile?.username || '';
    if (!clean) {
      setUsernameStatus({ state: 'idle', message: '' });
      return;
    }
    if (clean === currentOwned) {
      setUsernameStatus({ state: 'owned', message: 'Current username' });
      return;
    }
    if (!isValidUsernameFormat(clean)) {
      setUsernameStatus({
        state: 'invalid',
        message: '3–20 chars: lowercase letters, numbers, or _',
      });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ state: 'checking', message: 'Checking availability...' });
    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailability(clean, user.uid);
        if (cancelled) return;
        if (res.available) {
          setUsernameStatus({ state: 'available', message: `@${clean} is available` });
        } else {
          setUsernameStatus({ state: 'taken', message: res.reason || `@${clean} is taken` });
        }
      } catch {
        if (!cancelled) setUsernameStatus({ state: 'idle', message: '' });
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, user?.uid, username, profile?.username]);

  if (!isOpen) return null;

  const displayNameCooldown = getCooldownStatus(profile?.displayNameUpdatedAt);
  const usernameCooldown = getCooldownStatus(profile?.usernameUpdatedAt);

  const handleSelectPreset = (presetId) => {
    setPhotoUrl(presetId);
    setCustomUrl('');
    setShowCustomUrl(false);
    setErrorMsg('');
    setSavedToast(false);
  };

  const handleUseGooglePhoto = () => {
    if (!user?.photoURL) return;
    setPhotoUrl(user.photoURL);
    setCustomUrl('');
    setShowCustomUrl(false);
    setErrorMsg('');
    setSavedToast(false);
  };

  const handleCustomUrlChange = (val) => {
    setCustomUrl(val);
    setSavedToast(false);
    const trimmed = val.trim();
    if (trimmed === '') {
      setPhotoUrl(user?.photoURL || 'preset:tiger');
      setErrorMsg('');
      return;
    }
    if (trimmed.length > PHOTO_URL_MAX) {
      setErrorMsg(`Image URL must be ${PHOTO_URL_MAX} characters or less.`);
      return;
    }
    if (!/^https:\/\/.+/i.test(trimmed)) {
      setErrorMsg('Image URL must start with https://');
      return;
    }
    setErrorMsg('');
    setPhotoUrl(trimmed);
  };

  const handleManualSync = async () => {
    if (!onSyncNow) return;
    setSyncing(true);
    setErrorMsg('');
    try {
      await onSyncNow();
      setLiveLocal(computeStatsFromLocal());
      setLiveLots(getLotSummary());
      setLiveChapterSummary(computeChapterProgressSummary(chapters));
      setSyncDone(true);
      setTimeout(() => setSyncDone(false), 2500);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Failed to sync progress.'));
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    const cleanUsername = normalizeUsernameInput(username);

    if (!trimmedName) {
      setErrorMsg('Please enter a display name.');
      return;
    }
    if (trimmedName.length > DISPLAY_NAME_MAX) {
      setErrorMsg(`Display name must be ${DISPLAY_NAME_MAX} characters or less.`);
      return;
    }
    if (!isValidUsernameFormat(cleanUsername)) {
      setErrorMsg('Username must be 3–20 lowercase letters, numbers, or underscores (_).');
      return;
    }
    if (
      cleanUsername !== (profile?.username || '') &&
      usernameStatus.state === 'taken'
    ) {
      setErrorMsg(`Username @${cleanUsername} is already taken.`);
      return;
    }
    if (showCustomUrl && customUrl.trim() && !isValidPhotoUrlValue(customUrl.trim())) {
      setErrorMsg('Please enter a valid https:// image URL or pick an avatar.');
      return;
    }

    const nextPhoto =
      showCustomUrl && customUrl.trim() ? customUrl.trim() : photoUrl;

    setSaving(true);
    setErrorMsg('');
    try {
      await onSaveProfile({
        displayName: trimmedName,
        username: cleanUsername,
        photoUrl: nextPhoto,
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Failed to save profile.'));
    } finally {
      setSaving(false);
    }
  };

  // Prefer live local learning stats so counts stay consistent with the home dashboard
  const shownXP = Math.max(liveLocal.totalXP || 0, profile?.totalXP || 0);
  const shownXPLevel = calculateXPLevel(shownXP).level;
  const shownClass = liveLocal.masteredWords >= (profile?.masteredWords || 0)
    ? liveLocal.cefrLevel
    : (profile?.cefrLevel || liveLocal.cefrLevel);
  const shownKnown = Math.max(liveLocal.masteredWords || 0, profile?.masteredWords || 0);
  const shownPurple =
    (liveLocal.masteredWords || 0) >= (profile?.masteredWords || 0)
      ? (liveLocal.purpleWords || 0)
      : (profile?.purpleWords ?? liveLocal.purpleWords ?? 0);
  const shownLegendary =
    (liveLocal.masteredWords || 0) >= (profile?.masteredWords || 0)
      ? (liveLocal.legendaryWords || 0)
      : (profile?.legendaryWords ?? liveLocal.legendaryWords ?? 0);
  const shownAscendant = Math.max(liveLocal.ascendantWords || 0, profile?.ascendantWords || 0);
  const shownInProgress = Math.max(
    0,
    Math.max(liveLocal.learnedWords || 0, profile?.learnedWords || 0) - shownKnown
  );
  const shownStreak = Math.max(
    liveLocal.dailyStreak || 0,
    profile ? computeDisplayStreak(profile.dailyStreak, profile.lastActiveDate) : 0
  );
  const shownWeeklyXP =
    profile && profile.weekKey === liveLocal.weekKey
      ? Math.max(liveLocal.weeklyXP || 0, profile.weeklyXP || 0)
      : (liveLocal.weeklyXP || 0);

  const isGooglePhotoActive = Boolean(user?.photoURL && photoUrl === user.photoURL && !showCustomUrl);
  const previewHandle = normalizeUsernameInput(username) || profile?.username || '';
  const authCreatedMs = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : 0;
  const accountAge = formatAccountAge(
    profile?.createdAt || (Number.isFinite(authCreatedMs) && authCreatedMs > 0 ? authCreatedMs : null)
  );

  return (
    <div
      className="fixed inset-0 bg-pitch/90 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-gray-800 rounded-2xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-gray-800/80 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-lg font-bold text-text">
            {user ? 'Profile' : 'Sign In'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-text hover:bg-gray-900 transition-colors"
            aria-label="Close profile dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="p-5 sm:p-6 space-y-5 text-center overflow-y-auto">
            <div className="mx-auto w-14 h-14 rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center text-2xl">
              ⚡
            </div>
            <div className="space-y-2">
              <h3 className="text-lg font-bold text-text">Save Progress & Join the Leaderboard</h3>
              <p className="text-sm text-gray-400 leading-relaxed">
                Sign in with Google to claim your unique username, add friends, sync your known words and XP across devices, and compete by Class and Level.
              </p>
            </div>
            <div className="bg-gray-950/70 border border-gray-800 rounded-xl px-4 py-3 text-xs sm:text-sm text-gray-300 tabular-nums">
              Class <strong className="text-text">{liveLocal.cefrLevel}</strong> ·{' '}
              <strong className="text-accent">Lv {calculateXPLevel(liveLocal.totalXP).level}</strong> ·{' '}
              <span>{liveLocal.masteredWords} known</span> ·{' '}
              <span className="chapter-completed-text font-semibold">
                {liveChapterSummary.completedChapters} ch done
              </span>{' '}
              · <span className="text-gray-200">{liveChapterSummary.currentChapter}</span> ·{' '}
              <span className="lot-purple-text font-semibold">{shownPurple} 7d+</span> ·{' '}
              <span className="lot-legendary-text font-semibold">{shownLegendary} 30d+</span> ·{' '}
              <span className="relic-ascendant-text font-semibold">{shownAscendant} ascendant</span> ·{' '}
              <span>{liveLocal.dailyStreak}d streak</span>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="w-full py-3.5 px-5 bg-accent text-pitch font-bold text-base rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {authLoading ? 'Signing in...' : 'Sign in with Google'}
            </button>

            <div className="pt-3 border-t border-gray-800/80 text-left space-y-2">
              <div className="text-xs font-semibold text-gray-400 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-accent" />
                <span>Theme Mode</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {APP_THEMES.map((theme) => {
                  const selected = activeTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => handleSelectTheme(theme.id)}
                      className={`px-2 py-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-colors ${
                        selected
                          ? 'border-accent bg-accent/15 text-text'
                          : 'border-gray-800 bg-gray-950 text-gray-400 hover:border-gray-600'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-full border flex items-center justify-center"
                        style={{ backgroundColor: theme.swatchBg, borderColor: theme.swatchBorder }}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: theme.swatchAccent }}
                        />
                      </span>
                      <span className="truncate max-w-full">{theme.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* Identity Preview */}
              <div className="flex items-center gap-3.5">
                <AvatarBadge
                  photoUrl={photoUrl}
                  displayName={displayName.trim() || 'Korean Learner'}
                  size="lg"
                  presenceStatus="online"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-text truncate text-base">
                      {displayName.trim() || 'Korean Learner'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.75)]" />
                      <span>Online</span>
                    </span>
                  </div>
                  <div className="text-xs text-gray-400 truncate">
                    {previewHandle ? (
                      <span className="font-mono text-gray-300">@{previewHandle}</span>
                    ) : null}
                    {previewHandle ? ' · ' : ''}
                    {user.email}
                  </div>
                  <div className="text-xs font-semibold mt-1 tabular-nums flex items-center gap-1.5 flex-wrap">
                    <span style={{ color: CEFR_COLORS[shownClass] || CEFR_COLORS.A0 }}>Class {shownClass}</span>
                    <span className="text-gray-600">·</span>
                    <span className="text-accent">Lv {shownXPLevel}</span>
                    <span className="text-gray-600">·</span>
                    <span className="text-gray-400">{shownXP.toLocaleString()} XP</span>
                  </div>
                  {accountAge && (
                    <div className="text-[11px] text-gray-500 mt-1 flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3 h-3 text-gray-400 shrink-0" />
                      <span>Member for {accountAge.durationLabel} · Joined {accountAge.dateLabel}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 4-Metric Hairline Strip + Exponential SRS Milestones */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 divide-x divide-gray-800/80 bg-gray-950/60 border border-gray-800/80 rounded-xl py-2.5 text-center">
                  <div className="px-1">
                    <div className="text-sm sm:text-base font-bold text-amber-400 tabular-nums">
                      {shownStreak}d
                    </div>
                    <div className="text-[11px] text-gray-400">Streak</div>
                  </div>
                  <div className="px-1">
                    <div className="text-sm sm:text-base font-bold text-accent tabular-nums">
                      +{shownWeeklyXP.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-gray-400">Week XP</div>
                  </div>
                  <div className="px-1">
                    <div className="text-sm sm:text-base font-bold text-emerald-400 tabular-nums">
                      {shownKnown.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      Known ({liveLots.foundationKnownCount}/{DEFAULT_FOUNDATIONS_COUNT} fnd)
                    </div>
                  </div>
                  <div className="px-1">
                    <div className="text-sm sm:text-base font-bold text-blue-400 tabular-nums">
                      {shownInProgress.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-gray-400">Pot / Studied</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="px-2.5 py-2 rounded-xl border lot-purple min-w-0">
                    <div className="text-[11px] font-bold lot-purple-text truncate">
                      7d+ Purple
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                      <strong className="text-sm sm:text-base font-extrabold lot-purple-text">
                        {shownPurple.toLocaleString()}
                      </strong>
                      <span className="text-[10px] text-gray-400 truncate">7–29d</span>
                    </div>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl border lot-legendary min-w-0">
                    <div className="text-[11px] font-bold lot-legendary-text truncate">
                      30d+ Gold
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                      <strong className="text-sm sm:text-base font-extrabold lot-legendary-text">
                        {shownLegendary.toLocaleString()}
                      </strong>
                      <span className="text-[10px] text-gray-400 truncate">30–59d</span>
                    </div>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl border relic-ascendant min-w-0 overflow-hidden">
                    <div className="text-[11px] font-bold relic-ascendant-text flex items-center gap-1 truncate">
                      <Sparkles className="w-3 h-3 shrink-0 drop-shadow-[0_0_4px_rgba(239,68,68,0.5)]" />
                      <span className="truncate">Ascendant</span>
                    </div>
                    <div className="flex items-baseline gap-1 mt-0.5 tabular-nums">
                      <strong className="text-sm sm:text-base font-extrabold relic-ascendant-text">
                        {shownAscendant.toLocaleString()}
                      </strong>
                      <span className="text-[10px] relic-ascendant-sub opacity-80 truncate">21d+/60d+</span>
                    </div>
                  </div>
                </div>

                {/* Chapter Progress Summary */}
                <div className="px-3.5 py-2.5 rounded-xl border border-gray-800/80 bg-gray-950/60 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-gray-400 inline-flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>Current Chapter</span>
                    </div>
                    <div className="text-sm font-bold text-text truncate tabular-nums mt-0.5">
                      {liveChapterSummary.currentChapter}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-bold chapter-completed-text">
                      {liveChapterSummary.completedChapters} / {liveChapterSummary.totalChapters} done
                    </div>
                    <div className="text-[10px] text-gray-400">
                      Foundations {liveChapterSummary.completedFoundationChapters}/{liveChapterSummary.totalFoundationChapters} · Ch {liveChapterSummary.completedVocabChapters}/{liveChapterSummary.totalVocabChapters}
                      {liveChapterSummary.ascendantChapters > 0 && (
                        <span className="relic-ascendant-text font-semibold ml-1.5">
                          · {liveChapterSummary.ascendantChapters} asc
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Display Name (Public name, 30-day cooldown) */}
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label htmlFor="profile-name" className="text-xs font-semibold text-gray-300">
                    Display Name
                  </label>
                  <span className="text-[11px] text-gray-500 tabular-nums">
                    {displayNameCooldown.canChange ? (
                      `${displayName.length}/${DISPLAY_NAME_MAX}`
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        <Lock className="w-3 h-3" />
                        {formatCooldownRemaining(displayNameCooldown.remainingMs)} left
                      </span>
                    )}
                  </span>
                </div>
                <input
                  id="profile-name"
                  type="text"
                  maxLength={DISPLAY_NAME_MAX}
                  value={displayName}
                  disabled={!displayNameCooldown.canChange}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    setSavedToast(false);
                  }}
                  placeholder="Enter your display name"
                  className={`w-full px-3.5 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm focus:outline-none focus:border-accent ${
                    !displayNameCooldown.canChange ? 'text-gray-400 opacity-75 cursor-not-allowed' : 'text-text'
                  }`}
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  {displayNameCooldown.canChange
                    ? `Public name shown on leaderboard (${NAME_CHANGE_COOLDOWN_DAYS}-day cooldown after changing).`
                    : `Next display name change available in ${formatCooldownRemaining(displayNameCooldown.remainingMs)}.`}
                </p>
              </div>

              {/* Unique Username (Friend handle, 30-day cooldown) */}
              <div>
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <label htmlFor="profile-username" className="text-xs font-semibold text-gray-300">
                    Unique Username
                  </label>
                  <span className="text-[11px] text-gray-500 tabular-nums">
                    {usernameCooldown.canChange ? (
                      `${username.length}/${USERNAME_MAX}`
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        <Lock className="w-3 h-3" />
                        {formatCooldownRemaining(usernameCooldown.remainingMs)} left
                      </span>
                    )}
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-mono select-none">
                    @
                  </span>
                  <input
                    id="profile-username"
                    type="text"
                    maxLength={USERNAME_MAX}
                    value={username}
                    disabled={!usernameCooldown.canChange}
                    onChange={(e) => {
                      setUsername(normalizeUsernameInput(e.target.value));
                      setSavedToast(false);
                    }}
                    placeholder="your_username"
                    className={`w-full pl-8 pr-3.5 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm font-mono focus:outline-none focus:border-accent ${
                      !usernameCooldown.canChange ? 'text-gray-400 opacity-75 cursor-not-allowed' : 'text-text'
                    }`}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <p className="text-[11px] text-gray-500">
                    {usernameCooldown.canChange
                      ? `Unique handle so friends can add you (${NAME_CHANGE_COOLDOWN_DAYS}-day cooldown).`
                      : `Next username change available in ${formatCooldownRemaining(usernameCooldown.remainingMs)}.`}
                  </p>
                  {usernameCooldown.canChange && usernameStatus.state !== 'idle' && usernameStatus.state !== 'owned' && (
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        usernameStatus.state === 'available'
                          ? 'text-accent'
                          : usernameStatus.state === 'taken' || usernameStatus.state === 'invalid'
                            ? 'text-red-400'
                            : 'text-gray-400'
                      }`}
                    >
                      {usernameStatus.message}
                    </span>
                  )}
                </div>
              </div>

              {/* Avatar Picker */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-300">Avatar</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomUrl((v) => !v);
                      setErrorMsg('');
                    }}
                    className="text-xs text-gray-400 hover:text-accent inline-flex items-center gap-1 transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{showCustomUrl ? 'Hide custom URL' : 'Custom URL'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {user.photoURL && (
                    <button
                      type="button"
                      onClick={handleUseGooglePhoto}
                      className={`h-11 px-2.5 rounded-xl flex items-center gap-1.5 border transition-colors ${
                        isGooglePhotoActive
                          ? 'border-accent bg-accent/15 text-text'
                          : 'border-gray-800 bg-gray-950 text-gray-400 hover:border-gray-600'
                      }`}
                      title="Use your Google profile photo"
                      aria-label="Use Google profile photo"
                    >
                      <AvatarBadge photoUrl={user.photoURL} displayName={displayName || 'Google'} size="xs" />
                      <span className="text-xs font-semibold">Google</span>
                    </button>
                  )}

                  {AVATAR_PRESETS.map((preset) => {
                    const selected = !showCustomUrl && photoUrl === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`w-11 h-11 rounded-xl flex items-center justify-center text-lg border transition-colors ${
                          selected
                            ? 'border-accent bg-accent/15'
                            : 'border-gray-800 bg-gray-950 hover:border-gray-600'
                        }`}
                        title={preset.label}
                        aria-label={`Select ${preset.label} avatar`}
                      >
                        {preset.glyph}
                      </button>
                    );
                  })}
                </div>

                {showCustomUrl && (
                  <div className="mt-2.5">
                    <input
                      id="profile-photo-url"
                      type="url"
                      maxLength={PHOTO_URL_MAX}
                      value={customUrl}
                      onChange={(e) => handleCustomUrlChange(e.target.value)}
                      placeholder="https://example.com/avatar.jpg"
                      className="w-full px-3.5 py-2 bg-gray-950 border border-gray-800 rounded-xl text-text text-xs focus:outline-none focus:border-accent"
                    />
                  </div>
                )}
              </div>

              {errorMsg && (
                <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/60 rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}

              {/* Settings: Appearance Theme Mode */}
              <div className="pt-3 border-t border-gray-800/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-300 flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-accent" />
                    <span>Settings · Theme Mode</span>
                  </span>
                  <span className="text-[11px] text-gray-400">
                    {APP_THEMES.find((t) => t.id === activeTheme)?.label || 'Dark'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {APP_THEMES.map((theme) => {
                    const selected = activeTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => handleSelectTheme(theme.id)}
                        className={`px-2 py-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-colors ${
                          selected
                            ? 'border-accent bg-accent/15 text-text'
                            : 'border-gray-800 bg-gray-950 text-gray-400 hover:border-gray-600'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border flex items-center justify-center"
                          style={{ backgroundColor: theme.swatchBg, borderColor: theme.swatchBorder }}
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: theme.swatchAccent }}
                          />
                        </span>
                        <span className="truncate max-w-full">{theme.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Cloud Sync Row */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-gray-800/80 text-xs">
                <span className="text-gray-400">
                  {syncDone
                    ? 'All vocab & progress synced'
                    : syncing
                      ? 'Syncing to cloud...'
                      : 'Cloud backup'}
                </span>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={syncing}
                  className="px-3 py-1.5 rounded-lg border border-gray-800 bg-gray-950 hover:border-accent text-gray-200 font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-accent ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncDone ? 'Synced' : 'Sync now'}</span>
                </button>
              </div>
            </div>

            {/* Always-Visible Action Footer */}
            <div className="px-5 py-3.5 border-t border-gray-800/80 bg-gray-950/60 flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={onSignOut}
                className="py-2.5 px-3.5 rounded-xl border border-gray-800 bg-gray-900/80 text-gray-300 hover:text-white hover:border-red-500/60 font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="py-2.5 px-5 bg-accent text-pitch font-bold text-sm rounded-xl hover:bg-opacity-90 active:scale-[0.98] transition-transform disabled:opacity-60 inline-flex items-center justify-center gap-1.5 min-w-[132px]"
              >
                {savedToast ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Saved</span>
                  </>
                ) : saving ? (
                  'Saving...'
                ) : (
                  'Save Changes'
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
