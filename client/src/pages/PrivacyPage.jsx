import React from 'react';
import { ChevronLeft, ShieldCheck, Lock, Eye, Database } from 'lucide-react';

export const PrivacyPage = ({ onBack }) => {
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
              background: 'rgba(16, 185, 129, 0.15)',
              display: 'grid',
              placeItems: 'center',
              color: '#34d399',
              border: '1px solid rgba(16, 185, 129, 0.3)',
            }}
          >
            <ShieldCheck size={28} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>
              Privacy Policy
            </h1>
            <p style={{ fontSize: '0.9rem', color: '#94a3b8', margin: '0.2rem 0 0' }}>
              SkillDuels Arena commitment to player privacy & fair gaming
            </p>
          </div>
        </div>

        <div style={{ fontSize: '0.95rem', color: '#cbd5e1', lineHeight: 1.7, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <p>
            SkillDuels is built to provide an enjoyable, transparent, and fair competitive environment for students and software engineers. We value your digital privacy and outline our data collection and protection practices below:
          </p>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#38bdf8', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Database size={18} />
              <span>1. Information We Collect</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              We collect your chosen username, email address, password hash (salted using bcrypt with 10 rounds), avatar preferences, and gameplay telemetry (total XP, duel win/loss records, active daily streaks, and earned badges).
            </p>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#818cf8', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Eye size={18} />
              <span>2. How Your Data Is Used</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              Your data is strictly utilized to power real-time Socket.IO matchmaking, synchronize live in-round battle HUDs, calculate rank tiers (Bronze to Conqueror), and maintain global and weekly leaderboards.
            </p>
          </div>

          <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '1.25rem', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34d399', fontWeight: 700, marginBottom: '0.4rem' }}>
              <Lock size={18} />
              <span>3. Data Security & Third Parties</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.9rem' }}>
              We will never sell, lease, or monetize your personal credentials or match history to third-party advertising or analytics networks. Question solutions and explanations are kept strictly on the server and never exposed prior to round completion.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
};

export default PrivacyPage;
