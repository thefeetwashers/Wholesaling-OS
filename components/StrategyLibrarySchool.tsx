'use client';
import React, { useState } from 'react';
import {
  STRATEGY_LIBRARY_FRAMING,
  STRATEGY_LIBRARY_LESSONS,
} from '../lib/school';

// Slice 187 — the Strategy Library on /school, below the
// capstone: BRRRR, turnkey rentals with creative financing,
// and commercial & multifamily, in the Creative Finance
// module's exact lesson shape and this page's read-only
// rendering pattern (ThreePowersSchool). No quiz, no progress
// writes, no badge — education only. Every lesson names where
// the money sits and where the risk sits, and none of them
// promises a return or an income figure; "turnkey" is called
// a marketing word in the lesson itself, and BRRRR's branded
// renames (one company's "Peacock Strategy") are named as the
// same mechanics under a new name.
export default function StrategyLibrarySchool() {
  const [idx, setIdx] = useState(0);
  const lesson = STRATEGY_LIBRARY_LESSONS[idx];

  return (
    <div style={{ marginTop: 40, borderTop: '2px solid #334155', paddingTop: 24 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>The Strategy Library</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 6px' }}>
        The hold-side strategies, taught the way the rest of this School teaches: what each one actually
        is, where the money sits, and where the risk sits. BRRRR, turnkey rentals bought with creative
        financing, and commercial &amp; multifamily — the methods other platforms rename and resell,
        written here under their real names. Like the capstone, this library sits outside the bootcamp:
        it tracks no progress and earns no badge.
      </p>
      <p style={{ fontSize: 13, color: '#fca5a5', margin: '0 0 16px' }}>{STRATEGY_LIBRARY_FRAMING}</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {STRATEGY_LIBRARY_LESSONS.map((l, i) => (
          <button
            key={l.slug}
            onClick={() => setIdx(i)}
            style={{
              padding: '8px 12px',
              borderRadius: 999,
              border: `1px solid ${idx === i ? '#0f766e' : '#cbd5e1'}`,
              background: idx === i ? '#0f766e' : '#fff',
              color: idx === i ? '#fff' : '#0f172a',
              fontWeight: idx === i ? 700 : 600,
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            {l.icon} {i + 1}. {l.title}
          </button>
        ))}
      </div>

      <article>
        <h3 style={{ margin: '0 0 4px', fontSize: 20 }}>
          {lesson.icon} {lesson.title}
        </h3>
        <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 4px' }}>{lesson.dek}</p>
        <p style={{ fontSize: 12, color: '#cbd5e1', margin: '0 0 16px' }}>About {lesson.minutes} minutes to read.</p>
        {lesson.steps.map((s, i) => (
          <section key={i} style={{ marginBottom: 16 }}>
            <h4 style={{ margin: '0 0 6px', fontSize: 16 }}>{s.h}</h4>
            {s.body.map((p, j) => (
              <p key={j} style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.6, margin: '0 0 8px' }}>
                {p}
              </p>
            ))}
          </section>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
          {lesson.links.map((l) => (
            <a
              key={l.href + l.label}
              href={l.href}
              style={{ fontSize: 13, fontWeight: 600, color: '#6ee7b7', textDecoration: 'underline' }}
            >
              {l.label} →
            </a>
          ))}
        </div>
        {idx < STRATEGY_LIBRARY_LESSONS.length - 1 && (
          <button
            onClick={() => setIdx(idx + 1)}
            style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', fontWeight: 600, cursor: 'pointer' }}
          >
            Next lesson →
          </button>
        )}
      </article>
    </div>
  );
}
