import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSocket } from '../context/SocketContext';
import { useAuth } from '../context/AuthContext';
import { categoryAPI } from '../services/api';
import { QUESTIONS_PER_MATCH, DEFAULT_QUESTION_TIME_LIMIT, ERROR_CODES, MATCHMAKING_TIMEOUT_SECONDS } from '../constants/rules';
import { normalizeTier, TIERS } from '../constants/tiers';
import { getAvatarUrl } from '../utils/avatar';
import {
  Swords,
  Code,
  Brain,
  Compass,
  Globe,
  Layers,
  Sparkles,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Cpu,
  X,
  Clock,
  RotateCcw,
  HelpCircle,
  CheckCircle,
  WifiOff,
} from 'lucide-react';
import { ServiceCard } from '@/components/ui/service-card';
import RainingLetters, { ScrambledTitle } from '../components/ui/modern-animated-hero-section';

const ICON_MAP = {
  Code,
  Compass,
  Brain,
  Globe,
  Layers,
  Cpu,
};

const COLOR_MAP = {
  technical: '#3b82f6',
  aptitude: '#10b981',
  logical: '#f59e0b',
  'web-dev': '#06b6d4',
  dsa: '#a855f7',
  ml: '#6366f1',
};

const CATEGORY_IMAGE_MAP = {
  dsa: {
    imgSrc: '/images/categories/dsa.jpg',
    imgAlt: 'Data Structures and Algorithms - Binary Tree and Big-O Complexity',
    variant: 'purple',
  },
  logical: {
    imgSrc: '/images/categories/logical.jpg',
    imgAlt: 'Logical Reasoning - Glowing Puzzle Lightbulb and Rubiks Cube',
    variant: 'amber',
  },
  ml: {
    imgSrc: '/images/categories/ml.jpg',
    imgAlt: 'Machine Learning - AI Cybernetic Robot and Neural Network',
    variant: 'blue',
  },
  aptitude: {
    imgSrc: '/images/categories/aptitude.jpg',
    imgAlt: 'Quantitative Aptitude - Financial Calculator and Growth Analytics',
    variant: 'emerald',
  },
  technical: {
    imgSrc: '/images/categories/technical.jpg',
    imgAlt: 'Technical & CS - Laptop, OS, DBMS, COA and Gears',
    variant: 'cyan',
  },
  'web-dev': {
    imgSrc: '/images/categories/web-dev.jpg',
    imgAlt: 'Web Development - Laptop with HTML, CSS, JS, React',
    variant: 'default',
  },
};

const CANONICAL_ORDER = ['dsa', 'logical', 'ml', 'aptitude', 'technical', 'web-dev'];

const CANONICAL_CATEGORIES = [
  {
    _id: 'dsa',
    slug: 'dsa',
    name: 'Data Structures &\nAlgorithms',
    displayName: 'Data Structures & Algorithms',
    description: 'Arrays, trees, graphs, sorting, searching, and asymptotic Big-O analysis.',
    icon: 'Layers',
    color: '#a855f7',
    questionCount: 0,
    playable: false,
  },
  {
    _id: 'logical',
    slug: 'logical',
    name: 'Logical Reasoning',
    displayName: 'Logical Reasoning',
    description: 'Sequences, patterns, deductions, syllogisms, and critical reasoning.',
    icon: 'Brain',
    color: '#f59e0b',
    questionCount: 0,
    playable: false,
  },
  {
    _id: 'ml',
    slug: 'ml',
    name: 'Machine Learning',
    displayName: 'Machine Learning',
    description: 'Supervised learning, neural networks, classification, gradient descent, and model evaluation metrics.',
    icon: 'Cpu',
    color: '#6366f1',
    questionCount: 0,
    playable: false,
  },
  {
    _id: 'aptitude',
    slug: 'aptitude',
    name: 'Quantitative Aptitude',
    displayName: 'Quantitative Aptitude',
    description: 'Arithmetic, speed, distance, time, percentages, and problem solving.',
    icon: 'Compass',
    color: '#10b981',
    questionCount: 0,
    playable: false,
  },
  {
    _id: 'technical',
    slug: 'technical',
    name: 'Technical & CS',
    displayName: 'Technical & CS',
    description: 'Core computer science fundamentals, OS, memory, and programming concepts.',
    icon: 'Code',
    color: '#6366f1',
    questionCount: 0,
    playable: false,
  },
  {
    _id: 'web-dev',
    slug: 'web-dev',
    name: 'Web Development',
    displayName: 'Web Development',
    description: 'HTML5, CSS3, modern JavaScript, browser DOM, and HTTP protocols.',
    icon: 'Globe',
    color: '#06b6d4',
    questionCount: 0,
    playable: false,
  },
];

const ROTATING_TIPS = [
  'Faster answers earn up to +50 speed bonus points.',
  'Daily streaks award escalating XP bonuses up to +50 XP per win.',
  'Both players receive the exact same 5 questions in identical order.',
  'Fair play is monitored — leaving the tab logs a fair play warning.',
  'Weekly rankings reset every Monday at 12:00 AM IST.',
  'Win duels to advance through Bronze, Silver, Gold, Platinum, Diamond, Ace, and Conqueror.',
];

const formatTime = (totalSeconds) => {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
};

export const LobbyPage = ({ onMatchFound }) => {
  const { user } = useAuth();
  const { socket, connected, connectionError } = useSocket();
  const [searchParams] = useSearchParams();
  const categoryParam = searchParams.get('category');
  const [categories, setCategories] = useState(CANONICAL_CATEGORIES);
  const [selectedCategory, setSelectedCategory] = useState(categoryParam || 'dsa');
  const [isSearching, setIsSearching] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [searchTime, setSearchTime] = useState(0);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [showTimeoutModal, setShowTimeoutModal] = useState(false);
  const [queueStatus, setQueueStatus] = useState({ inCategory: 0, totalQueued: 0 });
  const [tipIndex, setTipIndex] = useState(0);

  // Match Found & 3-2-1 Countdown transition
  const [isOpponentFound, setIsOpponentFound] = useState(false);
  const [matchedOpponent, setMatchedOpponent] = useState(null);
  const [pendingMatchData, setPendingMatchData] = useState(null);
  const [countdown, setCountdown] = useState(null);

  const cancelButtonRef = useRef(null);

  // Match Error Feedback (Toast + Inline banner)
  const [matchError, setMatchError] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Load real categories with questionCount & playable flag from MongoDB API (FR-08)
  const loadLiveCategories = useCallback(async () => {
    try {
      const res = await categoryAPI.getAll(false);
      let catList = [...CANONICAL_CATEGORIES];
      if (res.success && res.categories?.length > 0) {
        const dbMap = new Map(res.categories.map((c) => [c.slug, c]));
        catList = CANONICAL_CATEGORIES.map((canonical) => {
          const fromDb = dbMap.get(canonical.slug);
          return fromDb
            ? {
                ...canonical,
                ...fromDb,
                name: canonical.name,
                questionCount: fromDb.questionCount ?? 0,
                playable: fromDb.playable ?? (fromDb.questionCount >= QUESTIONS_PER_MATCH),
              }
            : canonical;
        });
        res.categories.forEach((c) => {
          // Never display test categories or temporary pools on the public frontend
          if (
            c.slug?.startsWith('test-') ||
            c.slug?.startsWith('rematch-test') ||
            /test|rematch pool/i.test(c.name || '')
          ) {
            return;
          }

          if (!catList.find((item) => item.slug === c.slug)) {
            catList.push({
              ...c,
              questionCount: c.questionCount ?? 0,
              playable: c.playable ?? (c.questionCount >= QUESTIONS_PER_MATCH),
            });
          }
        });
      }

      // Sort by canonical order
      catList.sort((a, b) => {
        const idxA = CANONICAL_ORDER.indexOf(a.slug);
        const idxB = CANONICAL_ORDER.indexOf(b.slug);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.name.localeCompare(b.name);
      });

      setCategories(catList);

      // Auto-select preferred category if valid and playable, otherwise keep match or first playable
      const match = categoryParam && catList.find((c) => c.slug === categoryParam || String(c._id) === String(categoryParam));
      if (match && match.playable) {
        setSelectedCategory(match.slug);
        localStorage.setItem('skillduels_selected_category', match.slug);
      } else if (!catList.find((c) => c.slug === selectedCategory)?.playable) {
        const firstPlayable = catList.find((c) => c.playable);
        if (firstPlayable) {
          setSelectedCategory(firstPlayable.slug);
          localStorage.setItem('skillduels_selected_category', firstPlayable.slug);
        }
      }
    } catch (err) {
      console.error('[Lobby] Failed to load categories from database:', err);
      setCategories(CANONICAL_CATEGORIES);
    } finally {
      setLoadingCategories(false);
    }
  }, [categoryParam, selectedCategory]);

  useEffect(() => {
    loadLiveCategories();
  }, [loadLiveCategories]);

  // Sync selected category if URL search query changes
  useEffect(() => {
    if (categoryParam && categories.length > 0) {
      const match = categories.find((c) => c.slug === categoryParam || String(c._id) === String(categoryParam));
      if (match && selectedCategory !== match.slug && match.playable) {
        setSelectedCategory(match.slug);
        localStorage.setItem('skillduels_selected_category', match.slug);
      }
    }
  }, [categoryParam, categories, selectedCategory]);

  // Auto-focus cancel button when search opens (NFR-07)
  useEffect(() => {
    if (isSearching && !isOpponentFound && cancelButtonRef.current) {
      cancelButtonRef.current.focus();
    }
  }, [isSearching, isOpponentFound]);

  // Rotate helpful matchmaking tips every 5 seconds
  useEffect(() => {
    if (!isSearching) return;
    const interval = setInterval(() => {
      setTipIndex((idx) => (idx + 1) % ROTATING_TIPS.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [isSearching]);

  // Matchmaking search timer with 60-second timeout limit
  useEffect(() => {
    let timer;
    if (isSearching && !isOpponentFound) {
      timer = setInterval(() => {
        setSearchTime((t) => {
          if (t + 1 >= (MATCHMAKING_TIMEOUT_SECONDS || 60)) {
            setIsSearching(false);
            if (socket) {
              socket.emit('leave_queue');
            }
            setShowTimeoutModal(true);
            return 0;
          }
          return t + 1;
        });
      }, 1000);
    } else if (!isSearching) {
      setSearchTime(0);
    }
    return () => clearInterval(timer);
  }, [isSearching, isOpponentFound, socket]);

  // Clean up queue on page refresh or navigation
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isSearching && socket) {
        socket.emit('leave_queue');
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (isSearching && socket) {
        socket.emit('leave_queue');
      }
    };
  }, [isSearching, socket]);

  // Handle ESC key to cancel matchmaking or close timeout modal (NFR-07)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showTimeoutModal) {
          setShowTimeoutModal(false);
        } else if (isSearching && !isOpponentFound) {
          handleCancelSearch();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showTimeoutModal, isSearching, isOpponentFound]);

  // 3-2-1 countdown after opponent is found before starting match
  useEffect(() => {
    if (!isOpponentFound || countdown === null) return;
    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown((c) => c - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
    if (countdown === 0 && pendingMatchData) {
      const match = pendingMatchData;
      setIsSearching(false);
      setIsOpponentFound(false);
      setMatchedOpponent(null);
      setPendingMatchData(null);
      setCountdown(null);
      onMatchFound(match);
    }
  }, [isOpponentFound, countdown, pendingMatchData, onMatchFound]);

  // Listen for real Socket.IO events (FR-03, AC-01)
  useEffect(() => {
    if (!socket) return;

    const handleMatchFound = (matchData) => {
      console.log('[Lobby] Match verified and paired by server:', matchData);
      setPendingMatchData(matchData);
      setMatchError(null);

      // Find opponent from matchData payload
      let opp = null;
      if (matchData?.opponent) {
        opp = matchData.opponent;
      } else if (matchData?.players) {
        const otherPlayer = Object.values(matchData.players).find(
          (p) => String(p.userId) !== String(user?._id) && p.username !== user?.username
        );
        if (otherPlayer) opp = otherPlayer;
      }

      setMatchedOpponent(opp || {
        username: 'Rival Challenger',
        rank: 'Bronze',
        tier: 'Bronze',
        xp: 100,
      });

      setIsOpponentFound(true);
      setCountdown(3);
    };

    const handleMatchError = (data) => {
      console.warn('[Lobby] Battle queue error:', data);
      setIsSearching(false);
      setIsOpponentFound(false);

      let msg = data?.message || 'Cannot start duel.';
      if (data?.code === ERROR_CODES.CATEGORY_HAS_NO_QUESTIONS) {
        msg = `No questions found for ${data.category || 'this category'}. Please choose another category or check back later.`;
      } else if (data?.code === ERROR_CODES.CATEGORY_NOT_ENOUGH_QUESTIONS) {
        msg = `${data.category || 'This category'} doesn't have enough questions yet (${data.available || 0} of ${data.required || QUESTIONS_PER_MATCH}).`;
      }

      setMatchError(msg);
      showToast(msg);

      // Refresh category counts from server
      loadLiveCategories();
    };

    const handleQueueLeft = () => {
      setIsSearching(false);
      setIsCancelling(false);
      setIsOpponentFound(false);
    };

    const handleQueueTimeout = (data) => {
      if (isOpponentFound) return;
      console.warn('[Lobby] Matchmaking timed out from server (60s):', data);
      setIsSearching(false);
      setShowTimeoutModal(true);
    };

    const handleQueueStatus = (data) => {
      if (data) {
        setQueueStatus({
          inCategory: data.categoryQueued !== undefined ? data.categoryQueued : (data.inCategory || 0),
          totalQueued: data.totalQueued || 0,
        });
      }
    };

    socket.on('matchFound', handleMatchFound);
    socket.on('match_start', handleMatchFound);
    socket.on('matchError', handleMatchError);
    socket.on('queue_error', handleMatchError);
    socket.on('queue_left', handleQueueLeft);
    socket.on('queue_timeout', handleQueueTimeout);
    socket.on('matchmaking_timeout', handleQueueTimeout);
    socket.on('queue_status', handleQueueStatus);
    socket.on('queue_joined', handleQueueStatus);

    return () => {
      socket.off('matchFound', handleMatchFound);
      socket.off('match_start', handleMatchFound);
      socket.off('matchError', handleMatchError);
      socket.off('queue_error', handleMatchError);
      socket.off('queue_left', handleQueueLeft);
      socket.off('queue_timeout', handleQueueTimeout);
      socket.off('matchmaking_timeout', handleQueueTimeout);
      socket.off('queue_status', handleQueueStatus);
      socket.off('queue_joined', handleQueueStatus);
    };
  }, [socket, user, loadLiveCategories, isOpponentFound]);

  const selectedCategoryDoc = categories.find((c) => c.slug === selectedCategory);
  const isSelectedPlayable = Boolean(
    selectedCategoryDoc &&
      (selectedCategoryDoc.playable !== false) &&
      (selectedCategoryDoc.questionCount === undefined || selectedCategoryDoc.questionCount >= QUESTIONS_PER_MATCH)
  );

  const handleStartSearch = () => {
    if (isSearching) return; // Prevent double click

    if (!selectedCategoryDoc || !isSelectedPlayable) {
      const msg = selectedCategoryDoc?.questionCount === 0
        ? `No questions found for ${selectedCategoryDoc?.name || 'this category'}. Please choose another category or check back later.`
        : `${selectedCategoryDoc?.name || 'This category'} doesn't have enough questions yet (${selectedCategoryDoc?.questionCount || 0} of ${QUESTIONS_PER_MATCH}).`;
      setMatchError(msg);
      showToast(msg);
      return;
    }

    if (!socket || !connected) {
      alert('Connecting to live battle server... Please ensure backend is running.');
      return;
    }

    setMatchError(null);
    setShowTimeoutModal(false);
    setIsOpponentFound(false);
    setMatchedOpponent(null);
    setPendingMatchData(null);
    setCountdown(null);
    setSearchTime(0);
    setIsCancelling(false);
    setIsSearching(true);
    socket.emit('findOpponent', { category: selectedCategory });
  };

  const handleCancelSearch = () => {
    if (!socket || isCancelling || isOpponentFound) return;
    setIsCancelling(true);
    socket.emit('leave_queue');
    setTimeout(() => {
      setIsSearching(false);
      setIsCancelling(false);
      setShowTimeoutModal(false);
      setIsOpponentFound(false);
      setMatchedOpponent(null);
      setPendingMatchData(null);
      setCountdown(null);
      setSearchTime(0);
    }, 250);
  };

  return (
    <div style={{ position: 'relative', minHeight: '100%' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: '#ef4444',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: '10px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            maxWidth: 420,
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            style={{
              background: 'none',
              border: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              marginLeft: 'auto',
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Ambient Matrix Raining Letters Animation inside Arena */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          zIndex: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          opacity: 0.06,
        }}
      >
        <RainingLetters
          overlay={true}
          showTitle={false}
          charCount={280}
          glowColor="#10b981"
        />
      </div>

      <main className="container" style={{ position: 'relative', zIndex: 1, maxWidth: 1040, paddingTop: '5.25rem', paddingBottom: '3.5rem' }}>
      <style>{`
        .arena-category-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 1.25rem;
        }
        @media (max-width: 960px) {
          .arena-category-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 580px) {
          .arena-category-grid {
            grid-template-columns: 1fr;
          }
        }
        .arena-category-card {
          background: #131b2e;
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 20px;
          padding: 1.6rem 1.6rem 1.8rem;
          min-height: 195px;
          display: flex;
          flex-direction: column;
          justifyContent: flex-start;
          text-align: left;
          position: relative;
          cursor: pointer;
          outline: none;
          transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .arena-category-card:hover {
          border-color: rgba(99, 102, 241, 0.4);
          transform: translateY(-2px);
        }
        .arena-category-card.is-selected {
          border: 2px solid #6366f1;
          box-shadow: 0 0 25px rgba(99, 102, 241, 0.25), inset 0 0 15px rgba(99, 102, 241, 0.04);
        }
        .arena-category-card:focus-visible {
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.5);
        }
      `}</style>

      {/* Connection Warning Banner */}
      {!connected && (
        <div
          className="alert alert-warning"
          role="status"
          aria-live="polite"
          style={{
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            borderRadius: 'var(--radius-md)',
            color: '#fef3c7',
            padding: '0.85rem 1.25rem',
          }}
        >
          <div
            style={{
              width: 18,
              height: 18,
              border: '2px solid rgba(245, 158, 11, 0.3)',
              borderTopColor: '#f59e0b',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              flexShrink: 0,
            }}
          />
          <div>
            <strong style={{ color: '#fbbf24' }}>Waking up the game server…</strong>{' '}
            <span style={{ color: '#fde68a' }}>This can take up to a minute after a quiet period. Please wait.</span>
          </div>
        </div>
      )}

      {/* Match Error Inline Notice */}
      {matchError && (
        <div
          className="alert alert-warning"
          role="alert"
          style={{
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(245, 158, 11, 0.15)',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            color: '#fbbf24',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertTriangle size={20} style={{ flexShrink: 0 }} />
            <span>{matchError}</span>
          </div>
          <button
            type="button"
            onClick={() => setMatchError(null)}
            style={{
              background: 'none',
              border: 'none',
              color: '#fbbf24',
              cursor: 'pointer',
              padding: 4,
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Hero Banner */}
      <section style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span className="badge badge-primary">
            <Sparkles size={12} /> Competitive Arena
          </span>
          <span
            title="Real-time matchmaking pool"
            className="badge badge-success"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981', display: 'inline-block', boxShadow: '0 0 8px #10b981' }} />
            {queueStatus.totalQueued > 0
              ? `LIVE • ${queueStatus.totalQueued} in Queue`
              : 'LIVE • Instant 1v1 Battle'}
          </span>
        </div>
        <div style={{ minHeight: '3.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <ScrambledTitle
            phrases={[
              'LIVE 1V1 QUIZ BATTLES',
              'SKILLDUELS ARENA',
              'REAL-TIME CODE COMBAT',
              'PROVE YOUR KNOWLEDGE',
              'CLIMB TO CONQUEROR',
              'ENTER THE ARENA'
            ]}
            style={{
              fontSize: '2.25rem',
              fontWeight: 800,
              letterSpacing: '-0.02em',
              marginBottom: '0.5rem',
              color: '#ffffff',
              textShadow: '0 0 20px rgba(99, 102, 241, 0.5)',
            }}
          />
        </div>
        <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', maxWidth: 560, margin: '0 auto' }}>
          Choose a skill domain, join the matchmaking queue, and duel a peer in real-time with server-authoritative timers!
        </p>
      </section>

      {/* Searching State */}
      {isSearching ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Finding an opponent"
          className="card"
          style={{
            maxWidth: '540px',
            margin: '0 auto',
            textAlign: 'center',
            padding: '2.5rem 2rem',
            position: 'relative',
            background: 'linear-gradient(180deg, #131c2a 0%, #0c131d 100%)',
            border: isOpponentFound ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '20px',
            boxShadow: isOpponentFound
              ? '0 24px 60px rgba(0, 0, 0, 0.7), 0 0 40px rgba(16, 185, 129, 0.2)'
              : '0 24px 60px rgba(0, 0, 0, 0.7), 0 0 40px rgba(99, 102, 241, 0.15)',
            transition: 'all 0.3s ease',
          }}
        >
          <style>{`
            @keyframes swordRipple {
              0% { transform: scale(0.9); opacity: 0.8; }
              50% { transform: scale(1.3); opacity: 0.25; }
              100% { transform: scale(1.6); opacity: 0; }
            }
            .sword-ripple-wrapper {
              position: relative;
            }
            .sword-ripple-ring {
              position: absolute;
              inset: -8px;
              border-radius: 50%;
              border: 2px solid rgba(99, 102, 241, 0.6);
              pointer-events: none;
              animation: swordRipple 2.2s cubic-bezier(0.2, 0.8, 0.2, 1) infinite;
            }
            .sword-ripple-ring.ring-2 {
              animation-delay: 1.1s;
            }
            @keyframes slideInRight {
              from { transform: translateX(30px); opacity: 0; }
              to { transform: translateX(0); opacity: 1; }
            }
            .opponent-slide-in {
              animation: slideInRight 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            }
            @media (prefers-reduced-motion: reduce) {
              .sword-ripple-ring {
                animation: none !important;
                display: none;
              }
              .opponent-slide-in {
                animation: none !important;
              }
            }
          `}</style>

          {/* Connection loss warning */}
          {!connected && (
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                color: '#fbbf24',
                borderRadius: '10px',
                padding: '0.5rem 0.85rem',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                fontWeight: 600,
              }}
            >
              <WifiOff size={16} aria-hidden="true" />
              <span>Connection lost, reconnecting…</span>
            </div>
          )}

          {/* Animated Crossed Swords Badge with Ripple */}
          <div className="sword-ripple-wrapper" style={{ width: 84, height: 84, margin: '0 auto 1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {!isOpponentFound && <div className="sword-ripple-ring ring-1" />}
            {!isOpponentFound && <div className="sword-ripple-ring ring-2" />}
            <div
              style={{
                width: 80,
                height: 80,
                borderRadius: '50%',
                background: isOpponentFound ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'var(--accent-gradient)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isOpponentFound ? '0 0 35px rgba(16, 185, 129, 0.5)' : '0 0 35px var(--accent-glow)',
                transition: 'all 0.3s ease',
                zIndex: 2,
              }}
            >
              <Swords size={38} color="#ffffff" aria-hidden="true" />
            </div>
          </div>

          {/* Accessible Status Text */}
          <div role="status" aria-live="polite">
            <h2 style={{ fontSize: '1.45rem', fontWeight: 800, marginBottom: '0.4rem', color: '#ffffff', letterSpacing: '-0.02em' }}>
              {isOpponentFound ? (
                <span style={{ color: '#34d399', display: 'inline-flex', alignItems: 'center', gap: '8px', justifyContent: 'center' }}>
                  <CheckCircle size={22} aria-hidden="true" /> Opponent Found! Starting in {countdown}...
                </span>
              ) : (
                queueStatus.inCategory > 1
                  ? `${queueStatus.inCategory} searching in ${selectedCategoryDoc?.displayName || selectedCategoryDoc?.name || selectedCategory}`
                  : `Looking for an opponent in ${selectedCategoryDoc?.displayName || selectedCategoryDoc?.name || selectedCategory}…`
              )}
            </h2>
            <p style={{ color: '#cbd5e1', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              {isOpponentFound
                ? 'Both challengers verified. Synchronizing quiz round...'
                : 'Matchmaking in progress. Preparing server-authoritative battle.'}
            </p>
          </div>

          {/* VS Matchup Presentation: You vs Opponent */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: '1rem',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '16px',
              padding: '1.25rem 1rem',
              marginBottom: '1.5rem',
            }}
          >
            {/* Player Side */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
              <img
                src={getAvatarUrl(user?.avatarUrl)}
                alt={user?.displayName || user?.username || 'You'}
                style={{
                  width: '54px',
                  height: '54px',
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '2px solid #6366f1',
                  boxShadow: '0 0 15px rgba(99, 102, 241, 0.35)',
                }}
              />
              <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#ffffff', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.displayName || user?.username || 'You'}
              </span>
              <span
                style={{
                  background: 'rgba(99, 102, 241, 0.15)',
                  color: '#a5b4fc',
                  border: '1px solid rgba(99, 102, 241, 0.3)',
                  padding: '0.15rem 0.6rem',
                  borderRadius: '9999px',
                  fontSize: '0.725rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                }}
              >
                You: {normalizeTier(user?.rank || user?.tier, user?.xp)} · {user?.xp || 0} XP
              </span>
            </div>

            {/* VS Badge */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              {isOpponentFound ? (
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: '#10b981',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: '1.25rem',
                    boxShadow: '0 0 20px rgba(16, 185, 129, 0.6)',
                  }}
                >
                  {countdown}
                </div>
              ) : (
                <div
                  style={{
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    color: '#e2e8f0',
                    width: '36px',
                    height: '36px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    letterSpacing: '0.05em',
                  }}
                >
                  VS
                </div>
              )}
            </div>

            {/* Opponent Side */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
              {isOpponentFound && matchedOpponent ? (
                <div className="opponent-slide-in" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                  <img
                    src={getAvatarUrl(matchedOpponent.avatarUrl)}
                    alt={matchedOpponent.displayName || matchedOpponent.username || 'Rival'}
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid #10b981',
                      boxShadow: '0 0 15px rgba(16, 185, 129, 0.4)',
                    }}
                  />
                  <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#ffffff', maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {matchedOpponent.displayName || matchedOpponent.username || 'Rival'}
                  </span>
                  <span
                    style={{
                      background: 'rgba(16, 185, 129, 0.15)',
                      color: '#6ee7b7',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                      padding: '0.15rem 0.6rem',
                      borderRadius: '9999px',
                      fontSize: '0.725rem',
                      fontWeight: 700,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {normalizeTier(matchedOpponent.rank || matchedOpponent.tier, matchedOpponent.xp)} · Rival
                  </span>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                  <div
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '50%',
                      border: '2px dashed rgba(129, 140, 248, 0.5)',
                      background: 'rgba(99, 102, 241, 0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#818cf8',
                    }}
                  >
                    <HelpCircle size={28} aria-hidden="true" />
                  </div>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', color: '#94a3b8' }}>
                    Searching...
                  </span>
                  <span
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      color: '#94a3b8',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      padding: '0.15rem 0.6rem',
                      borderRadius: '9999px',
                      fontSize: '0.725rem',
                      fontWeight: 600,
                    }}
                  >
                    Waiting for Rival...
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 60-Second Progress Bar & Timer */}
          <div style={{ marginBottom: '1.5rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '0.875rem',
                color: '#cbd5e1',
                fontWeight: 600,
                marginBottom: '0.5rem',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={15} color="#818cf8" aria-hidden="true" />
                {isOpponentFound
                  ? 'Matched!'
                  : `Searching… ${formatTime(searchTime)} (times out at ${formatTime(MATCHMAKING_TIMEOUT_SECONDS)})`}
              </span>
              <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
                {isOpponentFound ? 'Ready' : `${Math.round((searchTime / MATCHMAKING_TIMEOUT_SECONDS) * 100)}%`}
              </span>
            </div>

            <div
              style={{
                height: '6px',
                width: '100%',
                background: 'rgba(255, 255, 255, 0.08)',
                borderRadius: '9999px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: isOpponentFound ? '100%' : `${Math.min(100, (searchTime / MATCHMAKING_TIMEOUT_SECONDS) * 100)}%`,
                  background: isOpponentFound
                    ? 'linear-gradient(90deg, #10b981 0%, #34d399 100%)'
                    : 'linear-gradient(90deg, #6366f1 0%, #a855f7 100%)',
                  borderRadius: '9999px',
                  transition: 'width 1s linear',
                }}
              />
            </div>
          </div>

          {/* Match Details & Rotating Tip (from shared config) */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              marginBottom: '1.75rem',
              fontSize: '0.85rem',
              color: '#94a3b8',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', color: '#cbd5e1', fontWeight: 600 }}>
              <span>Match Settings</span>
              <span style={{ color: '#818cf8' }}>
                {QUESTIONS_PER_MATCH} questions · {DEFAULT_QUESTION_TIME_LIMIT}s each
              </span>
            </div>
            <div style={{ color: '#94a3b8', fontSize: '0.825rem', lineHeight: 1.4 }}>
              💡 {ROTATING_TIPS[tipIndex]}
            </div>
          </div>

          {/* Action Buttons: Cancel & Change Category */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', alignItems: 'center' }}>
            <button
              ref={cancelButtonRef}
              type="button"
              disabled={isCancelling || isOpponentFound}
              onClick={handleCancelSearch}
              className="btn btn-secondary"
              style={{
                width: '100%',
                padding: '0.85rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                opacity: (isCancelling || isOpponentFound) ? 0.6 : 1,
                cursor: (isCancelling || isOpponentFound) ? 'not-allowed' : 'pointer',
              }}
              aria-label="Cancel searching for an opponent"
            >
              {isCancelling ? 'Cancelling…' : 'Cancel Matchmaking'}
            </button>

            <button
              type="button"
              disabled={isCancelling || isOpponentFound}
              onClick={handleCancelSearch}
              style={{
                background: 'none',
                border: 'none',
                color: '#818cf8',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: (isCancelling || isOpponentFound) ? 'not-allowed' : 'pointer',
                textDecoration: 'underline',
                padding: '0.25rem',
              }}
            >
              Change category / Back to Arena
            </button>
          </div>
        </div>
      ) : (
        /* Category Selection & Action Card */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--text-muted)' }}>
              1. Choose Skill Domain
            </h2>

            {loadingCategories ? (
              <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                Loading categories from database...
              </div>
            ) : categories.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                No active categories found. Please create categories and add questions via the Admin Panel.
              </div>
            ) : (
              <div
                className="arena-category-grid"
                role="radiogroup"
                aria-label="Skill domain categories"
              >
                {categories.map((cat) => {
                  const Icon = ICON_MAP[cat.icon] || Code;
                  const color = COLOR_MAP[cat.slug] || '#6366f1';
                  const isSelected = selectedCategory === cat.slug;
                  const isPlayable = Boolean(
                    cat.playable !== false &&
                    (cat.questionCount === undefined || cat.questionCount >= QUESTIONS_PER_MATCH)
                  );
                  const meta = CATEGORY_IMAGE_MAP[cat.slug] || {
                    imgSrc: 'https://images.unsplash.com/photo-1516116211227-bbc13fcf359d?w=400&auto=format&fit=crop&q=80',
                    imgAlt: `${cat.name} domain illustration`,
                    variant: 'default',
                  };

                  return (
                    <div
                      key={cat._id || cat.slug}
                      role="radio"
                      aria-checked={isSelected}
                      aria-disabled={!isPlayable}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          if (isPlayable) {
                            setSelectedCategory(cat.slug);
                            localStorage.setItem('skillduels_selected_category', cat.slug);
                          }
                        }
                      }}
                      style={{ outline: 'none' }}
                    >
                      <ServiceCard
                        title={cat.name}
                        description={cat.description || 'Skill domain questions.'}
                        icon={<Icon size={22} strokeWidth={2.2} />}
                        iconColor={color}
                        selected={isSelected && isPlayable}
                        questionCount={cat.questionCount}
                        playable={isPlayable}
                        minQuestionsRequired={QUESTIONS_PER_MATCH}
                        imgSrc={meta.imgSrc}
                        imgAlt={meta.imgAlt}
                        variant={meta.variant}
                        actionText={isSelected && isPlayable ? 'SELECTED' : isPlayable ? 'SELECT DOMAIN' : 'UNDER QUOTA'}
                        className="min-h-[220px]"
                        onClick={() => {
                          if (isPlayable) {
                            setSelectedCategory(cat.slug);
                            localStorage.setItem('skillduels_selected_category', cat.slug);
                            setMatchError(null);
                          }
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action Card */}
          <div
            className="card lobby-action-box"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1.25rem',
              background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(24, 34, 52, 0.9) 100%)',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.25rem' }}>
                Ready to Duel?
              </h3>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                Mode: <strong>1v1 Live Match</strong> &bull; Category:{' '}
                <strong style={{ color: '#818cf8', textTransform: 'capitalize' }}>
                  {selectedCategoryDoc?.name || selectedCategory}
                </strong>
                {selectedCategoryDoc && (
                  <span style={{ marginLeft: 8, color: isSelectedPlayable ? '#10b981' : '#f59e0b', fontSize: '0.85rem' }}>
                    ({selectedCategoryDoc.questionCount || 0} questions available)
                  </span>
                )}
              </p>
              {!isSelectedPlayable && selectedCategoryDoc && (
                <p style={{ color: '#f59e0b', fontSize: '0.825rem', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <AlertTriangle size={14} />
                  <span>This category needs at least {QUESTIONS_PER_MATCH} active questions to start a duel.</span>
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!connected || loadingCategories || !isSelectedPlayable || isSearching}
              onClick={handleStartSearch}
              className="btn btn-primary lobby-action-button"
              style={{
                fontSize: '1.05rem',
                padding: '0.85rem 2rem',
                opacity: (!connected || loadingCategories || !isSelectedPlayable || isSearching) ? 0.5 : 1,
                cursor: (!connected || loadingCategories || !isSelectedPlayable || isSearching) ? 'not-allowed' : 'pointer',
              }}
              aria-label="Find an opponent and start duel"
            >
              <Swords size={20} />
              <span>Find Opponent</span>
            </button>
          </div>
        </div>
      )}

      {/* Matchmaking Timeout Popup Modal (20s limit) */}
      {showTimeoutModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="matchmaking-timeout-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            backgroundColor: 'rgba(5, 10, 18, 0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
            animation: 'fadeIn 0.2s ease-out',
          }}
          onClick={() => setShowTimeoutModal(false)}
        >
          <div
            style={{
              background: 'linear-gradient(180deg, #131c2a 0%, #0c131d 100%)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: '20px',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.75), 0 0 35px rgba(239, 68, 68, 0.2)',
              maxWidth: '450px',
              width: '100%',
              padding: '2.25rem 2rem',
              textAlign: 'center',
              position: 'relative',
              color: '#f8fafc',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowTimeoutModal(false)}
              aria-label="Close timeout modal"
              style={{
                position: 'absolute',
                top: '16px',
                right: '16px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: 'none',
                borderRadius: '50%',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94a3b8',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.15)';
                e.currentTarget.style.color = '#ffffff';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                e.currentTarget.style.color = '#94a3b8';
              }}
            >
              <X size={16} />
            </button>

            {/* Glowing Icon */}
            <div
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(239, 68, 68, 0.25) 0%, rgba(239, 68, 68, 0.05) 70%)',
                border: '2px solid rgba(239, 68, 68, 0.5)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1.25rem',
                boxShadow: '0 0 25px rgba(239, 68, 68, 0.35)',
              }}
            >
              <Clock size={32} color="#ef4444" />
            </div>

            {/* Pill */}
            <div
              style={{
                display: 'inline-block',
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                padding: '0.25rem 0.85rem',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                marginBottom: '0.75rem',
              }}
            >
              Matchmaking Timeout (1:00)
            </div>

            <h3
              id="matchmaking-timeout-title"
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                marginBottom: '0.65rem',
                color: '#ffffff',
                letterSpacing: '-0.02em',
              }}
            >
              Oops! Matchmaking Timeout
            </h3>

            <p
              style={{
                color: '#94a3b8',
                fontSize: '0.95rem',
                lineHeight: 1.55,
                marginBottom: '1.75rem',
              }}
            >
              No opponent was matched in <strong style={{ color: '#e2e8f0', textTransform: 'capitalize' }}>{selectedCategoryDoc?.displayName || selectedCategoryDoc?.name || selectedCategory}</strong> within the 60-second window. Would you like to try again or return to the Arena?
            </p>

            {/* Action Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => {
                  setShowTimeoutModal(false);
                  handleStartSearch();
                }}
                style={{
                  background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '12px',
                  padding: '0.85rem 1.5rem',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 4px 15px rgba(99, 102, 241, 0.35)',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.boxShadow = '0 6px 20px rgba(99, 102, 241, 0.5)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 4px 15px rgba(99, 102, 241, 0.35)';
                }}
              >
                <RotateCcw size={16} />
                Try Again
              </button>

              <button
                type="button"
                onClick={() => setShowTimeoutModal(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  color: '#cbd5e1',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '12px',
                  padding: '0.75rem 1.5rem',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
                  e.currentTarget.style.color = '#ffffff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
                  e.currentTarget.style.color = '#cbd5e1';
                }}
              >
                Back to Arena
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
    </div>
  );
};
