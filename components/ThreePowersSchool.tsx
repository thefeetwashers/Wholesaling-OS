'use client';
import React, { useState } from 'react';
import {
  THREE_POWERS_FRAMING,
  THREE_POWERS_LESSONS,
} from '../lib/school';

// Slice 185 — One Deal, Three Powers, on /school below the
// Creative Finance module. Read-only lessons in the Creative
// Finance module's exact shape and rendering pattern, with one
// deliberate difference: there is NO self-check quiz and nothing
// is scored, saved, or badged. This is a guided walk of one deal
// through the three powers — guidance only, no checkmarks, no
// progress claims — the same rule the Creative Deal Path states
// on its face (Slice 181). The Copilot's limits (BYOK, context
// of city/county/flood zone only, thinking aid not advice) are
// stated in the lesson itself, not softened here.
export default function ThreePowersSchool() {
  const [idx, setIdx] = useState(0);
  const lesson = THREE_POWERS_LESSONS[idx];

  return (
    <div style={{ marginTop: 40, borderTop: '2px solid #334155', paddingTop: 24 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>One Deal, Three Powers</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 6px' }}>
        The capstone walk: one deal, end to end, through the three powers this office is built on — find it
        off-market in the distress lanes, structure it creative on the desk, let the AI Copilot check your
        thinking, match a buyer or a fund, and close it at a title company with the Execution Kit. Like the
        Creative Finance module, it sits outside the bootcamp: it tracks no progress and earns no badge.
      </p>
      <p style={{ fontSize: 13, color: '#fca5a5', margin: '0 0 16px' }}>{THREE_POWERS_FRAMING}</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {THREE_POWERS_LESSONS.map((l, i) => (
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
        {idx < THREE_POWERS_LESSONS.length - 1 && (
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
