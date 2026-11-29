import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { leaderboardAPI } from '../services/api';
import { ChevronLeft, Flame, Trophy, Zap, Shield, Sparkles, LogIn } from 'lucide-react';
import PodiumLeaderboard, { normalizeTier } from '../components/ui/podium-leaderboard';
import { getAvatarUrl } from '../utils/avatar';
import { GAME_CONFIG } from '../constants/gameConfig';

export const LeaderboardPage = ({ onBackToArena }) => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const tabParam = searchParams.get('tab');
  const [leaderboardType, setLeaderboardType] = useState(
    tabParam === 'global' ? 'global' : 'weekly'
  );
  const [leaderboardData, setLeaderboardData] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalPlayers, setTotalPlayers] = useState(0);
  const [limit, setLimit] = useState(10);
  const [loading, setLoading] = useState(true);

  // Sync tab if URL search parameter changes
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'global' || tab === 'weekly') {
      setLeaderboardType(tab);
    }
  }, [searchParams]);

  const handleTypeChange = (newType) => {
    setLeaderboardType(newType);
    setCurrentPage(1);
    setSearchParams({ tab: newType });
  };

  // Load Leaderboard
  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    try {
      const fetchFn =
        leaderboardType === 'global' ? leaderboardAPI.getGlobal : leaderboardAPI.getWeekly;
      const res = await fetchFn(currentPage, limit);
      if (res.success) {
        setLeaderboardData(res.leaderboard || []);
        setTotalPages(res.totalPages || 1);
        setTotalPlayers(res.totalPlayers || 0);
      }
    } catch (err) {
      console.warn('Could not load leaderboard:', err.message);
    } finally {
      setLoading(false);
    }
  }, [leaderboardType, currentPage, limit]);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard]);

  // Find current user's entry in leaderboard
  const myEntry = leaderboardData.find((p) => String(p.id) === String(user?._id));
  const topStreakPlayers = [...leaderboardData]
    .filter((p) => (p.streak || 0) > 0)
    .sort((a, b) => (b.streak || 0) - (a.streak || 0))
    .slice(0, 3);

  return (
    <main className="container" style={{ maxWidth: 1040, paddingTop: '5.25rem', paddingBottom: '3.5rem' }}>
      {/* Top Back Link */}
      <div style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          onClick={onBackToArena}
          className="btn btn-secondary"
          style={{
            padding: '0.4rem 0.85rem',
            fontSize: '0.85rem',
            minHeight: 36,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <ChevronLeft size={16} />
          <span>Back to Arena</span>
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '2rem',
          alignItems: 'start',
        }}
      >
        {/* Main: Modern Podium Leaderboard Card */}
        <div style={{ width: '100%', maxWidth: 560, margin: '0 auto' }}>
          <PodiumLeaderboard
            type={leaderboardType}
            onTypeChange={handleTypeChange}
            players={leaderboardData}
            currentUserId={user?._id}
            loading={loading}
            totalPlayers={totalPlayers}
            currentPage={currentPage}
            totalPages={totalPages}
            limit={limit}
            onPageChange={(page) => setCurrentPage(page)}
            onLimitChange={(newLimit) => {
              setLimit(newLimit);
              setCurrentPage(1);
            }}
          />
        </div>

        {/* Side Panels: "Your Rank" & "Top Streaks" */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', width: '100%', maxWidth: 400, margin: '0 auto' }}>
          {/* Card 1: Your Rank Snapshot (or Sign In Prompt for Guests) */}
          <div
            className="card"
            style={{
              background: 'linear-gradient(145deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.9) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <Trophy size={18} color="#818cf8" />
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>Your Standing</h3>
            </div>

            {user ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                  {user?.avatarUrl ? (
                    <img
                      src={getAvatarUrl(user.avatarUrl)}
                      alt="Avatar"
                      style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', border: '2px solid #818cf8' }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        background: 'var(--accent-gradient)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        color: '#ffffff',
                      }}
                    >
                      {(user?.displayName || user?.username || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div style={{ fontWeight: 700, color: '#ffffff', fontSize: '0.95rem' }}>
                      {user?.displayName || user?.username}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                      {normalizeTier(user?.rank, user?.xp || 0)} &bull; <strong style={{ color: '#818cf8' }}>Rank #{myEntry?.position || '—'}</strong>
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '0.6rem',
                    background: 'rgba(0, 0, 0, 0.25)',
                    padding: '0.75rem',
                    borderRadius: '10px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>TOTAL XP</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fcd34d' }}>
                      {(user?.xp || 0).toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>ACTIVE STREAK</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#fdba74', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Flame size={14} color="#f97316" />
                      <span>{user?.streak?.current || 0} {(user?.streak?.current || 0) === 1 ? 'day' : 'days'}</span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div>
                <p style={{ fontSize: '0.875rem', color: '#94a3b8', lineHeight: 1.5, marginBottom: '1.25rem' }}>
                  Ready to test your knowledge and climb the leaderboard? Sign in to compete in live 1v1 duels, earn XP, and unlock rank tiers.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.setItem('skillduels_return_to', `/leaderboard?tab=${leaderboardType}`);
                    navigate('/login');
                  }}
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    fontSize: '0.85rem',
                  }}
                >
                  <LogIn size={16} />
                  <span>Sign In to Compete</span>
                </button>
              </div>
            )}
          </div>

          {/* Card 2: Top Active Streaks */}
          <div
            className="card"
            style={{
              background: 'linear-gradient(145deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.9) 100%)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              padding: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <Flame size={18} color="#f97316" />
              <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>Top Streaks</h3>
            </div>

            {topStreakPlayers.length === 0 ? (
              <p style={{ fontSize: '0.825rem', color: '#94a3b8', margin: 0 }}>
                Play a duel today to begin a daily winning streak!
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {topStreakPlayers.map((tp, idx) => (
                  <div
                    key={tp.id || idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.45rem 0.6rem',
                      background: 'rgba(255, 255, 255, 0.03)',
                      borderRadius: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#94a3b8', width: 14 }}>
                        #{idx + 1}
                      </span>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#ffffff' }}>
                        {tp.displayName || tp.username}
                      </span>
                    </div>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        color: '#fdba74',
                      }}
                    >
                      <Flame size={13} color="#f97316" />
                      {tp.streak} {tp.streak === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Card 3: Scoring Rules */}
          <div
            className="card"
            style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px dashed rgba(255, 255, 255, 0.12)',
              padding: '1rem',
              fontSize: '0.8rem',
              color: '#94a3b8',
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontWeight: 700, color: '#cbd5e1', marginBottom: '0.35rem' }}>
              &bull; Leaderboard Rules:
            </div>
            <div>&bull; Victory awards <strong>+{GAME_CONFIG.xp.win} XP</strong> (completion: +{GAME_CONFIG.xp.participation} XP)</div>
            <div>&bull; Weekly rankings reset every Monday 12:00 AM IST</div>
            <div>&bull; Consecutive battle days grant streak bonuses (up to +{GAME_CONFIG.streak.maxBonus} XP in {GAME_CONFIG.streak.timezone})</div>
          </div>
        </div>
      </div>
    </main>
  );
};

export default LeaderboardPage;
