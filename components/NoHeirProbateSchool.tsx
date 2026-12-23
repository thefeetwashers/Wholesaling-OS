'use client';
import React from 'react';
import {
  NO_HEIR_FRAMING,
  NO_HEIR_LESSONS,
} from '../lib/school';

// Slice 187 — When There Is No Heir, on /school below the
// Strategy Library. ONE short probate lesson: the School
// teaches probate as a lead lane (Day 2's records playbook)
// but carried no lesson on who can legally sell an estate
// property, and the no-will, no-known-heirs case is where a
// wholesaler can sign a void contract and lose real money.
// Read-only like the other Slice 185/187 sections — no quiz,
// no progress writes, no badge. The same playbook rides
// inside the Probate Case File (lib/probate-case-file.ts
// NO_HEIR_PLAYBOOK) in the drawer's own pattern. Florida
// guidance only, education not legal advice — the framing
// says so on the lesson's face.
export default function NoHeirProbateSchool() {
  const lesson = NO_HEIR_LESSONS[0];

  return (
    <div style={{ marginTop: 40, borderTop: '2px solid #334155', paddingTop: 24 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>Probate — When There Is No Heir</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 6px' }}>
        One short lesson for the hardest probate situation: the owner died with no will, no trust, and
        no known relatives, and nobody you can find holds title. Who can you lawfully buy from? The rule,
        the four routes that work, and the two traps that cost wholesalers money — the same playbook that
        rides inside every Probate Case File in the office.
      </p>
      <p style={{ fontSize: 13, color: '#fca5a5', margin: '0 0 16px' }}>{NO_HEIR_FRAMING}</p>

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
      </article>
    </div>
  );
}
