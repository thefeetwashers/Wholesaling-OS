'use client';
import React, { useState } from 'react';
import {
  CREATIVE_FINANCE_FRAMING,
  CREATIVE_FINANCE_LESSONS,
  CREATIVE_FINANCE_QUIZ,
  CREATIVE_FINANCE_QUIZ_PASS_MARK,
} from '../lib/school';

// Slice 179 — the Creative Finance module on /school, below the
// 7-day bootcamp. Read-only lessons plus a self-check quiz that
// is scored on this page and stored NOWHERE: the module adds no
// bootcamp days, writes no school_progress rows, and sets no
// badge, so every existing student's record is untouched.
// Framing on every lesson: education only, not legal or
// financial advice, verify with a Florida real estate attorney.
export default function CreativeFinanceSchool() {
  const [idx, setIdx] = useState(0);
  const lesson = CREATIVE_FINANCE_LESSONS[idx];
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);

  const submit = () => {
    const s = CREATIVE_FINANCE_QUIZ.reduce((acc, q, i) => acc + (answers[i] === q.answer ? 1 : 0), 0);
    setScore(s);
    setSubmitted(true);
  };

  return (
    <div style={{ marginTop: 40, borderTop: '2px solid #334155', paddingTop: 24 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>Creative Finance Module</h2>
      <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 6px' }}>
        Four lessons on the non-traditional structures — subject-to, seller financing, hybrids, wraps, lease options
        and novations — matched to property types, fenced by the Florida guardrails, and closed out through the
        three exits. This module sits outside the 7-day bootcamp: it tracks no progress and earns no badge.
      </p>
      <p style={{ fontSize: 13, color: '#fca5a5', margin: '0 0 16px' }}>{CREATIVE_FINANCE_FRAMING}</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {CREATIVE_FINANCE_LESSONS.map((l, i) => (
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
            {l.icon} {i + 1}. {l.title.replace('Creative Finance — ', '')}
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
        {idx < CREATIVE_FINANCE_LESSONS.length - 1 && (
          <button
            onClick={() => setIdx(idx + 1)}
            style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', fontWeight: 600, cursor: 'pointer' }}
          >
            Next lesson →
          </button>
        )}
      </article>

      <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, background: '#fff', color: '#0f172a', marginTop: 24 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>Creative Finance self-check — 5 questions</h3>
        <p style={{ fontSize: 13, color: '#475569', margin: '0 0 12px' }}>
          Every answer is taught in the lessons above. This check is scored on this page only — nothing is saved,
          and it earns no badge. {CREATIVE_FINANCE_QUIZ_PASS_MARK} of 5 is a pass.
        </p>
        {CREATIVE_FINANCE_QUIZ.map((q, i) => (
          <fieldset key={i} style={{ border: '1px solid #e2e8f0', borderRadius: 8, margin: '0 0 10px', padding: '10px 12px' }}>
            <legend style={{ fontSize: 14, fontWeight: 700 }}>
              {i + 1}. {q.question}
            </legend>
            {q.options.map((opt, j) => (
              <label key={j} style={{ display: 'block', fontSize: 13, margin: '6px 0', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name={`cfq${i}`}
                  checked={answers[i] === j}
                  onChange={() => setAnswers((p) => ({ ...p, [i]: j }))}
                />{' '}
                {opt}
                {submitted && j === q.answer && <span style={{ color: '#0f766e', fontWeight: 700 }}> ✓</span>}
                {submitted && answers[i] === j && j !== q.answer && <span style={{ color: '#b91c1c', fontWeight: 700 }}> ✕</span>}
              </label>
            ))}
            {submitted && <p style={{ fontSize: 12, color: '#475569', margin: '6px 0 0' }}>{q.why}</p>}
          </fieldset>
        ))}
        {submitted && (
          <p style={{ fontSize: 14, fontWeight: 700, color: score >= CREATIVE_FINANCE_QUIZ_PASS_MARK ? '#0f766e' : '#b91c1c' }}>
            You scored {score} of 5.{' '}
            {score >= CREATIVE_FINANCE_QUIZ_PASS_MARK
              ? 'Passed — you have the shape of these structures and their guardrails.'
              : 'Not yet — read the explanations above and try again.'}
          </p>
        )}
        <button
          onClick={submit}
          disabled={Object.keys(answers).length < CREATIVE_FINANCE_QUIZ.length}
          style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
        >
          {submitted ? 'Score my answers again' : 'Submit my answers'}
        </button>
      </div>
    </div>
  );
}
