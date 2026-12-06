import React, { useState, useEffect, useMemo } from 'react';
import { X, Users, Search, UserPlus, Check, RefreshCw, ChevronRight } from 'lucide-react';
import AvatarBadge from './AvatarBadge';
import {
  compareFriendEntries,
  findUserByUsername,
  isUserOnline,
  normalizeUsernameInput,
} from '../services/AccountService';
import { calculateXPLevel, CEFR_COLORS } from '../utils';

export default function FriendsModal({
  isOpen,
  onClose,
  user,
  authLoading,
  onSignIn,
  friends = [],
  loadingFriends = false,
  onRefreshFriends,
  onAddFriend,
  onSelectUser,
}) {
  const [usernameInput, setUsernameInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [foundUser, setFoundUser] = useState(null);
  const [addingUid, setAddingUid] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return undefined;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [isOpen]);

  const sortedFriends = useMemo(
    () => [...friends].sort((a, b) => compareFriendEntries(a, b, now)),
    [friends, now]
  );

  const onlineCount = useMemo(
    () => sortedFriends.filter((f) => isUserOnline(f, now)).length,
    [sortedFriends, now]
  );

  if (!isOpen) return null;

  const friendUidSet = new Set(friends.map((f) => f.uid || f.id));

  const handleSearch = async (e) => {
    e.preventDefault();
    const clean = normalizeUsernameInput(usernameInput);
    if (!clean) {
      setSearchError('Enter a username to search.');
      setFoundUser(null);
      return;
    }

    setSearching(true);
    setSearchError('');
    setFoundUser(null);
    try {
      const result = await findUserByUsername(clean);
      if (!result) {
        setSearchError(`No user found with @${clean}`);
        return;
      }
      setFoundUser(result);
    } catch (err) {
      setSearchError(err?.message || 'Could not search username.');
    } finally {
      setSearching(false);
    }
  };

  const handleQuickAdd = async (entry) => {
    if (!entry?.uid || addingUid) return;
    setAddingUid(entry.uid);
    setSearchError('');
    try {
      await onAddFriend?.(entry);
    } catch (err) {
      setSearchError(err?.message || 'Could not add friend.');
    } finally {
      setAddingUid('');
    }
  };

  const renderClassAndLevel = (entry) => {
    const cefrClass = entry?.cefrLevel || 'A0';
    const color = CEFR_COLORS[cefrClass] || CEFR_COLORS.A0;
    const xpLevel = entry?.xpLevel ?? calculateXPLevel(entry?.totalXP || 0).level;
    return (
      <span className="text-xs font-bold tabular-nums inline-flex items-center gap-1.5">
        <span style={{ color }}>Class {cefrClass}</span>
        <span className="text-gray-600">·</span>
        <span className="text-accent">Lv {xpLevel}</span>
      </span>
    );
  };

  const foundIsMe = Boolean(user?.uid && foundUser?.uid === user.uid);
  const foundIsFriend = Boolean(foundUser?.uid && friendUidSet.has(foundUser.uid));

  return (
    <div
      className="fixed inset-0 bg-pitch/90 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-gray-800 rounded-2xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-800/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Users className="w-5 h-5 text-accent shrink-0" />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-text truncate">
                Friends{user ? ` (${friends.length})` : ''}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {user && (
              <button
                type="button"
                onClick={onRefreshFriends}
                disabled={loadingFriends}
                className="p-2 rounded-lg bg-gray-900 border border-gray-800 text-gray-400 hover:text-accent hover:border-accent disabled:opacity-50"
                aria-label="Refresh friend list"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loadingFriends ? 'animate-spin text-accent' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-gray-400 hover:text-text hover:bg-gray-900 transition-colors"
              aria-label="Close friends dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {!user ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-full bg-accent/15 border border-accent/40 flex items-center justify-center">
              <Users className="w-6 h-6 text-accent" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-text">Connect With Study Friends</h3>
              <p className="text-sm text-gray-400">
                Sign in with Google to add friends by their unique username and check each other&apos;s Class and Level.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="w-full py-3 px-5 bg-accent text-pitch font-bold text-sm rounded-xl hover:bg-opacity-90 disabled:opacity-60"
            >
              {authLoading ? 'Signing in...' : 'Sign in with Google'}
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {/* Add Friend by Username */}
            <div className="space-y-2.5">
              <label htmlFor="friend-username-search" className="text-xs font-semibold text-gray-300 block">
                Add Friend by Username
              </label>
              <form onSubmit={handleSearch} className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 text-sm font-mono select-none">
                    @
                  </span>
                  <input
                    id="friend-username-search"
                    type="text"
                    value={usernameInput}
                    onChange={(e) => {
                      setUsernameInput(e.target.value.replace(/^@+/, '').toLowerCase());
                      setSearchError('');
                    }}
                    placeholder="username"
                    maxLength={20}
                    className="w-full pl-7 pr-3 py-2.5 bg-gray-950 border border-gray-800 rounded-xl text-sm text-text font-mono placeholder-gray-500 focus:outline-none focus:border-accent"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="px-4 py-2.5 rounded-xl bg-accent text-pitch font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 hover:bg-opacity-90 disabled:opacity-60 shrink-0"
                >
                  <Search className="w-4 h-4" />
                  <span>{searching ? 'Finding...' : 'Find'}</span>
                </button>
              </form>

              {searchError && (
                <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/60 rounded-xl px-3 py-2">
                  {searchError}
                </p>
              )}

              {foundUser && (
                <div className="p-3 rounded-xl bg-gray-950 border border-accent/40 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectUser?.(foundUser)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
                  >
                    <AvatarBadge
                      photoUrl={foundUser.photoUrl}
                      displayName={foundUser.displayName}
                      size="sm"
                      presenceStatus={foundIsMe || isUserOnline(foundUser, now) ? 'online' : 'offline'}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-bold text-text group-hover:text-accent truncate transition-colors">
                          {foundUser.displayName}
                        </span>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            foundIsMe || isUserOnline(foundUser, now)
                              ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.7)]'
                              : 'bg-gray-500'
                          }`}
                          title={foundIsMe || isUserOnline(foundUser, now) ? 'Online' : 'Offline'}
                        />
                      </div>
                      <div className="text-[11px] font-mono text-gray-400 truncate">
                        @{foundUser.username}
                      </div>
                      <div className="mt-0.5">{renderClassAndLevel(foundUser)}</div>
                    </div>
                  </button>

                  {foundIsMe ? (
                    <span className="text-xs text-gray-400 font-semibold px-2.5 py-1.5 rounded-lg bg-gray-900 border border-gray-800 shrink-0">
                      You
                    </span>
                  ) : foundIsFriend ? (
                    <span className="text-xs text-accent font-semibold px-2.5 py-1.5 rounded-lg bg-accent/10 border border-accent/30 inline-flex items-center gap-1 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      Added
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleQuickAdd(foundUser)}
                      disabled={addingUid === foundUser.uid}
                      className="px-3 py-2 rounded-lg bg-accent text-pitch font-bold text-xs inline-flex items-center gap-1 hover:bg-opacity-90 disabled:opacity-60 shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{addingUid === foundUser.uid ? 'Adding...' : 'Add'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Friends List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-gray-400">
                <span>Your Friend List</span>
                {sortedFriends.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] tabular-nums">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        onlineCount > 0 ? 'bg-emerald-400' : 'bg-gray-600'
                      }`}
                    />
                    <span className={onlineCount > 0 ? 'text-emerald-400' : 'text-gray-500'}>
                      {onlineCount} online
                    </span>
                  </span>
                )}
              </div>

              {loadingFriends && sortedFriends.length === 0 ? (
                <div className="py-8 text-center text-sm text-gray-500">
                  Loading friends...
                </div>
              ) : sortedFriends.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs sm:text-sm text-gray-500 bg-gray-950/60 border border-gray-800/80 rounded-xl">
                  No friends added yet. Search a username above or click any learner on the Leaderboard!
                </div>
              ) : (
                <div className="border border-gray-800 rounded-xl divide-y divide-gray-800/80 bg-gray-950/60 overflow-hidden">
                  {sortedFriends.map((friend) => {
                    const online = isUserOnline(friend, now);
                    return (
                      <button
                        key={friend.uid}
                        type="button"
                        onClick={() => onSelectUser?.(friend)}
                        className="w-full px-3.5 py-3 flex items-center justify-between gap-3 hover:bg-gray-900/70 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarBadge
                            photoUrl={friend.photoUrl}
                            displayName={friend.displayName}
                            size="sm"
                            presenceStatus={online ? 'online' : 'offline'}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-sm font-semibold text-text truncate">
                                {friend.displayName}
                              </span>
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  online
                                    ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.75)]'
                                    : 'bg-gray-500'
                                }`}
                                title={online ? 'Online' : 'Offline'}
                                aria-label={online ? 'Online' : 'Offline'}
                              />
                            </div>
                            <div className="text-[11px] text-gray-400 truncate flex items-center gap-1.5">
                              {friend.username && (
                                <span className="font-mono truncate">@{friend.username}</span>
                              )}
                              {friend.username && <span className="text-gray-600">·</span>}
                              <span className={online ? 'text-emerald-400 font-medium' : 'text-gray-500'}>
                                {online ? 'Online' : 'Offline'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {renderClassAndLevel(friend)}
                          <ChevronRight className="w-4 h-4 text-gray-600" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
