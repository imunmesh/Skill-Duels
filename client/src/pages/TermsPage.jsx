import React from 'react';
import { ChevronLeft, FileText, Swords, ShieldAlert, Award } from 'lucide-react';

export const TermsPage = ({ onBack }) => {
  return (
    <main className="container" style={{ maxWidth: 860, paddingTop: '5.25rem', paddingBottom: '4rem' }}>
      {/* Top Back Link */}
      <div style={{ marginBottom: '1.5rem' }}>
        <button
          type="button"
          onClick={onBack}
          className="btn btn-secondary"
          style={{
            padding: '0.4rem 0.85rem',
            fontSize: '0.85rem',
            minHeight: 36,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: '#cbd5e1',
          }}
        >
          <ChevronLeft size={16} />
          <span>Back to Arena</span>
        </button>
      </div>

      <div
        className="card"
        style={{
          background: 'linear-gradient(180deg, #131c2a 0%, #0c131d 100%)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '16px',
          padding: '2.5rem',
          color: '#f8fafc',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              background: 'rgba(14, 165, 233, 0.15)',
              display: 'grid',
              placeItems: 'center',
              color: '#38bdf8',
              border: '1px solid rgba(14, 165, 233, 0.3)',
            }}
          >
            <FileText size={28} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
              Terms of Use
            </h1>
            <p style={{ fontSize: '0.9rem', color: '#94a3b8', margin: '0.2rem 0 0' }}>
              SkillDuels Arena rules of engagement & competitive integrity
            </p>
          </div>
        </div>

        <div style={{ fontSize: '0.95rem', color: '#cbd5e1', lineHeight: 1.7, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <p>
            By accessing or playing in the SkillDuels Arena, you agree to abide by our competitive fair-play standards and community terms:
          </p>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f59e0b', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Swords size={18} />
              <span>1. Fair Play & Prohibited Conduct</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              Using automated answering bots, reverse-engineering client scripts to scrape questions, exploiting network drops, or colluding with other players to manipulate matchmaking and win rates is strictly prohibited. Coordinated win-trading results in rank forfeiture.
            </p>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ef4444', fontWeight: 700, marginBottom: '0.4rem' }}>
              <ShieldAlert size={18} />
              <span>2. Anti-Cheat Telemetry</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              SkillDuels enforces live browser focus and visibility tracking during active 20-second battle rounds. Switching tabs or opening background developer tools triggers warning strikes. Accumulating 3 strikes results in immediate disqualification and a forfeit loss.
            </p>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#818cf8', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Award size={18} />
              <span>3. Match Progression & Rematches</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              XP progression and badges are server-authoritative. Players may challenge an opponent to a rematch within the 15-second post-duel window. To prevent farming, consecutive rematches are capped at 5 per player pair in a rolling 24-hour cycle.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
};

export default TermsPage;
