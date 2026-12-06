import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import HomeScreen from './components/HomeScreen';
import chaptersIndex from './data/chapters/chapters_index.json';
import { auth } from './firebase';
import {
  addFriendByProfile,
  compareFriendEntries,
  ensureAndSyncUserProfile,
  fetchFriends,
  isUserOnline,
  PRESENCE_HEARTBEAT_MS,
  removeFriend,
  signInWithGoogle,
  signOutUser,
  subscribeToFriendsPresence,
  subscribeToUserProfile,
  syncAllProgressToCloud,
  updateUserPresence,
  updateUserProfile,
} from './services/AccountService';
import { recordDailyActivity, setCurriculumChaptersRef, stopSpeaking } from './utils';
import { FOUNDATIONS_CHAPTERS } from './data/foundationsData';

// Lazy-load secondary screens and modals to keep initial mobile bundle minimal
const ChapterBlueprint = lazy(() => import('./components/ChapterBlueprint'));
const HangulSpeedBlitz = lazy(() => import('./components/modes/HangulSpeedBlitz'));
const PatternRecognition = lazy(() => import('./components/modes/PatternRecognition'));
const CloseProduction = lazy(() => import('./components/modes/CloseProduction'));
const BossMix = lazy(() => import('./components/modes/BossMix'));
const ProgressiveDifficulty = lazy(() => import('./components/modes/ProgressiveDifficulty'));
const ImprovedReading = lazy(() => import('./components/modes/ImprovedReading'));
const ChapterReading = lazy(() => import('./components/modes/ChapterReading'));
const ChapterTexts = lazy(() => import('./components/modes/ChapterTexts'));
const LotReviewDeck = lazy(() => import('./components/modes/LotReviewDeck'));
const FoundationModule = lazy(() => import('./components/modes/FoundationModule'));
const FoundationReviewDeck = lazy(() => import('./components/modes/FoundationReviewDeck'));
const PostSprintStats = lazy(() => import('./components/PostSprintStats'));
const VocabularyLibrary = lazy(() => import('./components/VocabularyLibrary'));
const AnalysisBoard = lazy(() => import('./components/AnalysisBoard'));
const HanjaDictionary = lazy(() => import('./components/HanjaDictionary'));
const XPBreakdown = lazy(() => import('./components/XPBreakdown'));
const LeaderboardModal = lazy(() => import('./components/LeaderboardModal'));
const FriendsModal = lazy(() => import('./components/FriendsModal'));
const UserProfileModal = lazy(() => import('./components/UserProfileModal'));
const AccountModal = lazy(() => import('./components/AccountModal'));

function ScreenFallback() {
  return (
    <div className="flex items-center justify-center min-h-[100dvh] bg-pitch text-gray-400 text-sm">
      Loading...
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState('home');
  const [homeTab, setHomeTab] = useState('dashboard');
  const [selectedChapter, setSelectedChapter] = useState(null);
  const [selectedFoundation, setSelectedFoundation] = useState(null);
  const [activeLotType, setActiveLotType] = useState('srs_due');
  const [showBlueprint, setShowBlueprint] = useState(false);
  const [sprintStats, setSprintStats] = useState(null);
  const [chapters, setChapters] = useState([]);
  const [loading, setLoading] = useState(true);

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [selectedPublicProfile, setSelectedPublicProfile] = useState(null);
  const lastPresenceWriteRef = useRef(0);
  const markedOfflineRef = useRef(false);

  const refreshFriends = async (targetUid = user?.uid) => {
    if (!targetUid) {
      setFriends([]);
      return;
    }
    setLoadingFriends(true);
    try {
      const list = await fetchFriends(targetUid);
      setFriends(list);
    } catch (err) {
      console.error('Failed to load friends:', err);
    } finally {
      setLoadingFriends(false);
    }
  };

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const synced = await ensureAndSyncUserProfile(firebaseUser);
          setProfile(synced);
          void refreshFriends(firebaseUser.uid);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setProfile(null);
        setFriends([]);
        setSelectedPublicProfile(null);
      }
    });
    return unsubscribe;
  }, []);

  // Broadcast live online/offline presence while signed in
  const signedInUid = user?.uid || '';
  const hasSyncedProfile = Boolean(profile?.uid);
  useEffect(() => {
    if (!signedInUid || !hasSyncedProfile) return undefined;

    const sendPresence = (online, force = false) => {
      const now = Date.now();
      if (online && !force && !markedOfflineRef.current && now - lastPresenceWriteRef.current < 25000) {
        return;
      }
      lastPresenceWriteRef.current = now;
      markedOfflineRef.current = !online;
      void updateUserPresence(signedInUid, online);
    };

    if (document.visibilityState !== 'hidden') {
      sendPresence(true, true);
    }

    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendPresence(true);
      }
    }, PRESENCE_HEARTBEAT_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendPresence(true);
      }
    };

    const handlePageHide = () => {
      sendPresence(false, true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [signedInUid, hasSyncedProfile]);

  // Live friend presence updates while FriendsModal is open
  const friendUidsKey = useMemo(
    () =>
      friends
        .map((f) => f.uid || f.id)
        .filter(Boolean)
        .slice(0, 30)
        .sort()
        .join(','),
    [friends]
  );

  useEffect(() => {
    if (!showFriends || !signedInUid || !friendUidsKey) return undefined;
    const uids = friendUidsKey.split(',').filter(Boolean);
    return subscribeToFriendsPresence(uids, (friendUid, updatedEntry) => {
      setFriends((prev) =>
        prev
          .map((f) => ((f.uid || f.id) === friendUid ? { ...f, ...updatedEntry } : f))
          .sort((a, b) => compareFriendEntries(a, b))
      );
    });
  }, [showFriends, signedInUid, friendUidsKey]);

  // Live presence & profile updates while UserProfileModal is open
  const selectedProfileUid = selectedPublicProfile?.uid || selectedPublicProfile?.id || '';
  useEffect(() => {
    if (!signedInUid || !selectedProfileUid) return undefined;
    return subscribeToUserProfile(selectedProfileUid, (updatedEntry) => {
      setSelectedPublicProfile((prev) => {
        if (!prev || (prev.uid || prev.id) !== selectedProfileUid) return prev;
        return { ...prev, ...updatedEntry };
      });
    });
  }, [signedInUid, selectedProfileUid]);

  const onlineFriendsCount = useMemo(
    () => friends.filter((f) => isUserOnline(f)).length,
    [friends]
  );

  // Load all chapters in a single bundled fetch (with multi-file fallback)
  useEffect(() => {
    let cancelled = false;
    const loadChapters = async () => {
      try {
        const bundleRes = await fetch('/data/chapters_bundle.json');
        if (bundleRes.ok) {
          const bundled = await bundleRes.json();
          if (!cancelled && Array.isArray(bundled) && bundled.length > 0) {
            setCurriculumChaptersRef(bundled);
            setChapters(bundled);
            setLoading(false);
            return;
          }
        }
        throw new Error('Bundle unavailable');
      } catch {
        try {
          const loadedChapters = await Promise.all(
            chaptersIndex.chapters.map(async (meta) => {
              const response = await fetch(`/data/chapters/${meta.file}`);
              if (!response.ok) throw new Error(`Failed to load ${meta.file}`);
              return response.json();
            })
          );
          if (!cancelled) {
            setCurriculumChaptersRef(loadedChapters);
            setChapters(loadedChapters);
          }
        } catch (err) {
          console.error('Error loading chapters:', err);
        } finally {
          if (!cancelled) setLoading(false);
        }
      }
    };
    loadChapters();
    return () => {
      cancelled = true;
    };
  }, []);

  // Recompute and sync chapter summary once full chapters finish loading
  const chaptersLoadedCount = chapters.length;
  const didPostLoadSyncRef = useRef(false);
  useEffect(() => {
    if (!signedInUid || !hasSyncedProfile || chaptersLoadedCount === 0 || didPostLoadSyncRef.current) {
      return;
    }
    didPostLoadSyncRef.current = true;
    syncAllProgressToCloud(user, profile)
      .then((synced) => {
        if (synced && synced !== profile) setProfile(synced);
      })
      .catch(() => {});
  }, [signedInUid, hasSyncedProfile, chaptersLoadedCount, user, profile]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.key === 'b' || e.key === 'B') && selectedChapter && !showAccount && !showLeaderboard && !showFriends && !selectedPublicProfile) {
        setShowBlueprint(!showBlueprint);
      }
      if (e.key === 'Escape') {
        if (selectedPublicProfile) {
          setSelectedPublicProfile(null);
          return;
        }
        if (showFriends) {
          setShowFriends(false);
          return;
        }
        if (showLeaderboard) {
          setShowLeaderboard(false);
          return;
        }
        if (showAccount) {
          setShowAccount(false);
          return;
        }
        stopSpeaking();
        setScreen('home');
        setSelectedChapter(null);
        setSelectedFoundation(null);
        setShowBlueprint(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showBlueprint, selectedChapter, showAccount, showLeaderboard, showFriends, selectedPublicProfile]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign in failed:', err);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (user?.uid) {
      await updateUserPresence(user.uid, false);
    }
    await signOutUser();
    setShowAccount(false);
    setShowFriends(false);
    setSelectedPublicProfile(null);
  };

  const handleSaveProfile = async ({ displayName, username, photoUrl }) => {
    if (!user) return;
    const updated = await updateUserProfile(user, { displayName, username, photoUrl });
    setProfile(updated);
  };

  const handleAddFriend = async (targetEntry) => {
    if (!user) return;
    const added = await addFriendByProfile(user, targetEntry);
    setFriends((prev) => {
      if (prev.some((f) => (f.uid || f.id) === added.uid)) return prev;
      return [...prev, added];
    });
    void refreshFriends(user.uid);
  };

  const handleRemoveFriend = async (friendUid) => {
    if (!user?.uid || !friendUid) return;
    await removeFriend(user.uid, friendUid);
    setFriends((prev) => prev.filter((f) => (f.uid || f.id) !== friendUid));
  };

  const handleChapterSelect = (chapterId) => {
    const chapter = chapters.find(c => c.id === chapterId);
    setSelectedChapter(chapter);
    setShowBlueprint(true);
  };

  const handleStartSprint = () => {
    setShowBlueprint(false);
    if (selectedChapter.mode === 'hangul_speed_blitz') {
      setScreen('hangul_blitz');
    } else if (selectedChapter.mode === 'pattern_recognition') {
      setScreen('pattern_recognition');
    } else if (selectedChapter.mode === 'cloze_production') {
      setScreen('cloze_production');
    }
  };

  const handleFoundationSelect = (foundationId, initialTab = 'study') => {
    const found = FOUNDATIONS_CHAPTERS.find((c) => c.id === foundationId);
    if (!found) return;
    stopSpeaking();
    setSelectedFoundation({ chapter: found, initialTab });
    setScreen('foundation_module');
  };

  const handleBossMix = () => {
    setScreen('boss_mix');
  };

  const handleChapterReadingSelect = (chapterId) => {
    const chapterIndex = chapters.findIndex(c => c.id === chapterId);
    if (chapterIndex === -1) return;

    const targetChapter = chapters[chapterIndex];
    setSelectedChapter({
      ...targetChapter,
      index: chapterIndex,
    });
    setScreen('chapter_reading');
  };

  const handleChapterTexts = (chapterId) => {
    const chapterIndex = chapters.findIndex(c => c.id === chapterId);
    if (chapterIndex === -1) return;

    setSelectedChapter({
      id: chapterId,
      title: chapters[chapterIndex].title,
      chapter: chapters[chapterIndex].chapter,
      index: chapterIndex,
    });
    setScreen('chapter_texts');
  };

  const handleProgressiveDifficulty = () => {
    setScreen('progressive_difficulty');
  };

  const handleImprovedReading = () => {
    setScreen('improved_reading');
  };

  const handleSprintComplete = async (stats) => {
    const history = JSON.parse(localStorage.getItem('sprintHistory') || '[]');
    history.push({
      ...stats,
      chapterId: selectedChapter?.id || selectedFoundation?.chapter?.id || stats?.chapterId,
      timestamp: Date.now(),
    });
    localStorage.setItem('sprintHistory', JSON.stringify(history));
    recordDailyActivity();

    setSprintStats(stats);
    setScreen('post_sprint');

    if (user) {
      try {
        const synced = await syncAllProgressToCloud(user, profile, { force: true });
        if (synced) setProfile(synced);
      } catch (err) {
        console.error('Failed to sync sprint XP:', err);
      }
    }
  };

  const handleSyncProgress = async (options = {}) => {
    if (!user) return null;
    const synced = await syncAllProgressToCloud(user, profile, options);
    if (synced) setProfile(synced);
    return synced;
  };

  const handleBackToHome = () => {
    stopSpeaking();
    setScreen('home');
    setSelectedChapter(null);
    setSelectedFoundation(null);
    setSprintStats(null);
    if (user) {
      syncAllProgressToCloud(user, profile)
        .then((synced) => {
          if (synced) setProfile(synced);
        })
        .catch(() => {});
    }
  };

  return (
    <div className="app bg-pitch text-text min-h-[100dvh] flex flex-col">
      {loading && (
        <div className="flex items-center justify-center min-h-[100dvh]">
          <div className="text-center px-4">
            <p className="text-text mb-2 font-semibold">Loading chapters...</p>
            <div className="text-sm text-gray-400 tabular-nums">
              {chaptersIndex.total_chapters} chapters · {chaptersIndex.total_words.toLocaleString()} words
            </div>
          </div>
        </div>
      )}

      {!loading && (
        <>
          <Suspense fallback={null}>
            {showBlueprint && selectedChapter && (
              <ChapterBlueprint
                chapter={selectedChapter}
                onStart={handleStartSprint}
                onClose={() => setShowBlueprint(false)}
              />
            )}

            {showLeaderboard && (
              <LeaderboardModal
                isOpen={showLeaderboard}
                onClose={() => setShowLeaderboard(false)}
                user={user}
                authLoading={authLoading}
                onSignIn={handleSignIn}
                onOpenAccount={() => setShowAccount(true)}
                onSelectUser={(entry) => setSelectedPublicProfile(entry)}
              />
            )}

            {showFriends && (
              <FriendsModal
                isOpen={showFriends}
                onClose={() => setShowFriends(false)}
                user={user}
                authLoading={authLoading}
                onSignIn={handleSignIn}
                friends={friends}
                loadingFriends={loadingFriends}
                onRefreshFriends={() => refreshFriends(user?.uid)}
                onAddFriend={handleAddFriend}
                onSelectUser={(entry) => setSelectedPublicProfile(entry)}
              />
            )}

            {selectedPublicProfile && (
              <UserProfileModal
                isOpen={Boolean(selectedPublicProfile)}
                onClose={() => setSelectedPublicProfile(null)}
                targetUser={selectedPublicProfile}
                currentUser={user}
                isFriend={friends.some((f) => (f.uid || f.id) === (selectedPublicProfile.uid || selectedPublicProfile.id))}
                onAddFriend={handleAddFriend}
                onRemoveFriend={handleRemoveFriend}
                onOpenOwnProfile={() => {
                  setShowLeaderboard(false);
                  setShowFriends(false);
                  setShowAccount(true);
                }}
              />
            )}

            {showAccount && (
              <AccountModal
                isOpen={showAccount}
                onClose={() => setShowAccount(false)}
                user={user}
                profile={profile}
                chapters={chapters}
                authLoading={authLoading}
                onSignIn={handleSignIn}
                onSignOut={handleSignOut}
                onSaveProfile={handleSaveProfile}
                onSyncNow={() => handleSyncProgress({ force: true })}
              />
            )}
          </Suspense>

          {screen === 'home' && (
            <HomeScreen
              chapters={chapters}
              foundationsChapters={FOUNDATIONS_CHAPTERS}
              homeTab={homeTab}
              onHomeTabChange={setHomeTab}
              user={user}
              profile={profile}
              friendsCount={friends.length}
              onlineFriendsCount={onlineFriendsCount}
              onOpenLeaderboard={() => setShowLeaderboard(true)}
              onOpenFriends={() => {
                setShowFriends(true);
                if (user?.uid) void refreshFriends(user.uid);
              }}
              onOpenAccount={() => setShowAccount(true)}
              onSelectFoundation={handleFoundationSelect}
              onReviewFoundations={() => setScreen('foundation_review')}
              onChapterSelect={handleChapterSelect}
              onChapterReadingSelect={handleChapterReadingSelect}
              onChapterTexts={handleChapterTexts}
              onBossMix={handleBossMix}
              onProgressiveDifficulty={handleProgressiveDifficulty}
              onImprovedReading={handleImprovedReading}
              onVocabLibrary={() => setScreen('vocab_library')}
              onAnalysis={() => setScreen('analysis_board')}
              onHanja={() => setScreen('hanja_dict')}
              onXPBreakdown={() => setScreen('xp_breakdown')}
              onReviewLot={(lotType) => {
                setActiveLotType(lotType);
                setScreen('lot_review');
              }}
            />
          )}

          {screen !== 'home' && (
            <Suspense fallback={<ScreenFallback />}>
              {screen === 'hangul_blitz' && (
                <HangulSpeedBlitz
                  cards={selectedChapter.cards}
                  chapterId={selectedChapter.id}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                  onOpenBlueprint={() => setShowBlueprint(true)}
                />
              )}

              {screen === 'pattern_recognition' && (
                <PatternRecognition
                  cards={selectedChapter.cards}
                  chapterId={selectedChapter.id}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                  onOpenBlueprint={() => setShowBlueprint(true)}
                />
              )}

              {screen === 'cloze_production' && (
                <CloseProduction
                  cards={selectedChapter.cards}
                  chapterId={selectedChapter.id}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                  onOpenBlueprint={() => setShowBlueprint(true)}
                />
              )}

              {screen === 'boss_mix' && (
                <BossMix
                  chapters={chapters}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                />
              )}

              {screen === 'chapter_reading' && (
                <ChapterReading
                  chapter={selectedChapter}
                  chapters={chapters}
                  onBack={handleBackToHome}
                  onSelectChapter={(chId) => handleChapterReadingSelect(chId)}
                  user={user}
                  onSyncProgress={handleSyncProgress}
                />
              )}

              {screen === 'chapter_texts' && (
                <ChapterTexts
                  chapter={selectedChapter}
                  chapterIndex={selectedChapter?.index}
                  chapters={chapters}
                  onBack={handleBackToHome}
                />
              )}

              {screen === 'progressive_difficulty' && (
                <ProgressiveDifficulty
                  chapters={chapters}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                />
              )}

              {screen === 'improved_reading' && (
                <ImprovedReading onBack={handleBackToHome} />
              )}

              {screen === 'post_sprint' && (
                <PostSprintStats stats={sprintStats} onBack={handleBackToHome} />
              )}

              {screen === 'vocab_library' && (
                <VocabularyLibrary
                  chapters={chapters}
                  onBack={handleBackToHome}
                  user={user}
                  onSyncProgress={handleSyncProgress}
                />
              )}

              {screen === 'analysis_board' && (
                <AnalysisBoard chapters={chapters} onBack={handleBackToHome} />
              )}

              {screen === 'hanja_dict' && (
                <HanjaDictionary chapters={chapters} onBack={handleBackToHome} />
              )}

              {screen === 'xp_breakdown' && (
                <XPBreakdown chapters={chapters} onBack={handleBackToHome} />
              )}

              {screen === 'lot_review' && (
                <LotReviewDeck
                  lotType={activeLotType}
                  chapters={chapters}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                />
              )}

              {screen === 'foundation_module' && (
                <FoundationModule
                  chapter={selectedFoundation?.chapter}
                  initialTab={selectedFoundation?.initialTab}
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                />
              )}

              {screen === 'foundation_review' && (
                <FoundationReviewDeck
                  onComplete={handleSprintComplete}
                  onBack={handleBackToHome}
                />
              )}
            </Suspense>
          )}
        </>
      )}
    </div>
  );
}
