'use client';
import React from 'react';
import {
  PEOPLE_SOURCES,
  PEOPLE_SOURCES_INTRO,
  MISSED_LESSON,
  MISSED_LESSON_DEK,
  MISSED_LESSON_TITLE,
} from '../lib/people-sources';

// Slice 181 — People & Sources + "What Most Platforms and
// Software Miss", on /school below the Creative Finance
// module. Read-only education: no progress, no badge, nothing
// stored — the same additive rule as the 179 module. Every
// row carries its honest gap in the open; no firm or person
// is named or recommended anywhere.
export default function CreativePeopleSources() {
  return (
    <div style={{ marginTop: 40, borderTop: '2px solid #334155', paddingTop: 24 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>People &amp; Sources — Who You Need on a Creative Deal</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 16px' }}>{PEOPLE_SOURCES_INTRO}</p>

      <div style={{ display: 'grid', gap: 10 }}>
        {PEOPLE_SOURCES.map((r) => (
          <section key={r.role} style={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 10, padding: '12px 14px' }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{r.role}</h3>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              <strong style={{ color: '#fff' }}>What they do:</strong> {r.whatTheyDo}
            </p>
            <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: '0 0 6px' }}>
              <strong style={{ color: '#fff' }}>Where the platform finds them:</strong> {r.where}{' '}
              {r.href && (
                <a href={r.href} style={{ fontSize: 13, fontWeight: 600, color: '#6ee7b7', textDecoration: 'underline' }}>
                  Open →
                </a>
              )}
            </p>
            <p style={{ fontSize: 13.5, color: '#fde68a', margin: 0 }}>
              <strong>The honest gap:</strong> {r.gap}
            </p>
          </section>
        ))}
      </div>

      <h2 style={{ margin: '32px 0 4px', fontSize: 24 }}>{MISSED_LESSON_TITLE}</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 16px' }}>{MISSED_LESSON_DEK}</p>
      {MISSED_LESSON.map((s) => (
        <section key={s.h} style={{ marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{s.h}</h3>
          {s.body.map((p, j) => (
            <p key={j} style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.6, margin: '0 0 8px' }}>
              {p}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
