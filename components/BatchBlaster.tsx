// Slice 134 — BatchBlaster: throttled batch SMS blaster (BYOK).
//
// Rendered INSIDE the SmsInbox view — not a standalone page.
// Human tap only: Send starts only on click, Stop halts
// immediately. One recipient per send-buyer-blast call, one every
// interval — the pacing lives here, with setTimeout.
//
// Honest limits, stated in the UI:
//   * The queue runs in this tab — if the tab closes, the queue
//     stops (a server-side queue is a later step).
//   * Invalid numbers are dropped before sending and reported —
//     never sent to.
//   * Numbers matching one of THIS wholesaler's own cash buyers
//     with sms_opt_out = true are filtered out and reported; the
//     dispatcher re-checks opt-out at send time too.
//   * Slice 145 — consent is a GATE, not a filter on opt-out
//     alone. A pasted number is sent to ONLY when it has a
//     consent basis on file: it is one of this wholesaler's own
//     cash buyers (not opted out) or one of their leads with
//     consent on file (express_consent / requested_contact).
//     Numbers on this wholesaler's do-not-contact leads, on the
//     platform blocklist, or with no record at all are REJECTED
//     with a per-number reason shown in the UI — never silently
//     dropped, never sent. WhatsApp keeps its stricter rule:
//     the number must be a buyer on file who has not opted out
//     of WhatsApp. The dispatcher re-checks every one of these
//     gates server-side at send time (fail closed), so a
//     bypassed client cannot text a stranger.
//   * The from-number comes from the caller's own
//     wholesaler_provider_settings row (twilio_from_number,
//     explicit column select — never a star select). It is never
//     invented here; with none saved, the dispatcher resolves the
//     caller's own number when it sends.
//   * Every send is logged by the dispatcher server-side — the
//     browser does NOT write to sms_messages (no double-logging).
//   * Nothing is reported sent unless the dispatcher says so; a
//     not-deployed function or unconnected provider halts the
//     queue with that honest message.
//
// Slice 143 — SMSGate + WhatsApp. A channel picker (SMS via the
// wholesaler's picked SMS provider, SMSGate included, or
// WhatsApp as its own channel). Every send passes provider +
// channel through to the dispatcher. WhatsApp goes ONLY to
// pasted numbers that match one of this wholesaler's own cash
// buyers AND have not opted out of WhatsApp — a number with no
// buyer row has no consent record and is skipped, never
// assumed. A WhatsApp broadcast carries the wholesaler's own
// approved Meta template name + language; a free-form WhatsApp
// broadcast is refused before anything sends (business-initiated
// WhatsApp REQUIRES an approved template).

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';
import {
  parsePastedNumbers,
  normalizeSmsPhones,
  loadBuyerSmsConsentPhones,
  loadBuyerWhatsappOptOutPhones,
  loadLeadConsentPhones,
  isOptedOutPhone,
  invokeSendBuyerBlast,
} from '../lib/sms';
import { checkBlocklist } from '../lib/outreach';

const MIN_INTERVAL_SEC = 5;
const MAX_INTERVAL_SEC = 120;
const DEFAULT_INTERVAL_SEC = 20;

// Slice 143 — display labels for the picked SMS provider (the
// dispatcher resolves the provider itself; this is only the
// label shown next to the SMS channel choice).
const SMS_PROVIDER_LABELS: Record<string, string> = {
  twilio: 'Twilio',
  telnyx: 'Telnyx',
  textbee: 'TextBee',
  httpsms: 'httpSMS',
  smsgate: 'SMSGate',
};

type BlastChannel = 'sms' | 'whatsapp';

function clampInterval(v: number): number {
  if (Number.isNaN(v)) return DEFAULT_INTERVAL_SEC;
  return Math.min(MAX_INTERVAL_SEC, Math.max(MIN_INTERVAL_SEC, Math.round(v)));
}

export default function BatchBlaster({ userId }: { userId: string }) {
  const [numbersText, setNumbersText] = useState('');
  const [message, setMessage] = useState('');
  const [intervalSec, setIntervalSec] = useState(DEFAULT_INTERVAL_SEC);
  const [fromNumber, setFromNumber] = useState<string | null>(null);
  const [fromState, setFromState] = useState<'loading' | 'saved' | 'missing' | 'unknown'>('loading');
  // Slice 145 — SMS consent basis: the caller's own buyer
  // phones on file + opted-out subset (see `parsed`).
  const [buyerOnFile, setBuyerOnFile] = useState<Set<string>>(new Set());
  const [optedOut, setOptedOut] = useState<Set<string>>(new Set());
  const [optOutUnknown, setOptOutUnknown] = useState(false);
  // Slice 145 — the caller's own leads: DNC numbers and
  // numbers with consent on file (see `parsed`).
  const [dncLeads, setDncLeads] = useState<Set<string>>(new Set());
  const [consentedLeads, setConsentedLeads] = useState<Set<string>>(new Set());
  const [leadConsentUnknown, setLeadConsentUnknown] = useState(false);
  // Slice 145 — platform-blocklist hits among the pasted
  // numbers, checked per number (debounced, below). 'unknown'
  // means the check did not complete — the dispatcher
  // re-checks the blocklist server-side at send time, so a
  // blocklisted number is still stopped there, never sent.
  const [blockedPhones, setBlockedPhones] = useState<Set<string>>(new Set());
  const [blocklistState, setBlocklistState] = useState<'idle' | 'checking' | 'done' | 'unknown'>('idle');
  // Slice 143 — channel + WhatsApp. The SMS provider label
  // comes from the caller's own provider status (RPC, masked
  // only); WhatsApp readiness needs the Slice 143 RPC fields —
  // before they exist the status is unknown, never "ready".
  const [channel, setChannel] = useState<BlastChannel>('sms');
  const [smsProvider, setSmsProvider] = useState<string | null>(null);
  const [waFromNumber, setWaFromNumber] = useState<string | null>(null);
  const [waReady, setWaReady] = useState(false);
  const [waUnknown, setWaUnknown] = useState(false);
  const [waOptedOut, setWaOptedOut] = useState<Set<string>>(new Set());
  const [waOnFile, setWaOnFile] = useState<Set<string>>(new Set());
  const [waOptOutUnknown, setWaOptOutUnknown] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateLanguage, setTemplateLanguage] = useState('');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done' | 'stopped'>('idle');
  const [sent, setSent] = useState(0);
  const [failed, setFailed] = useState(0);
  // Slice 145 — numbers the dispatcher skipped at send time
  // (opted out / do-not-contact / blocklisted / no consent on
  // file) are counted apart from sends: a skip is never
  // reported as sent.
  const [skipped, setSkipped] = useState(0);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState('');

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRef = useRef(false);
  const sentRef = useRef(0);
  const failedRef = useRef(0);
  const skippedRef = useRef(0);
  const indexRef = useRef(0);
  const totalRef = useRef(0);

  // The sending number is the dispatcher's own-keys resolution —
  // read here only to show it. Explicit column, own row only.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (!supabaseConfigured || !supabase) {
          if (live) setFromState('unknown');
          return;
        }
        const { data, error } = await supabase
          .from('wholesaler_provider_settings')
          .select('twilio_from_number')
          .eq('user_id', userId)
          .maybeSingle();
        if (!live) return;
        if (error) {
          // Column lands with the Slice 134 migration; before it
          // applies the select errors — unknown, never invented.
          setFromState('unknown');
          return;
        }
        const num =
          data && typeof (data as { twilio_from_number?: unknown }).twilio_from_number === 'string'
            ? ((data as { twilio_from_number: string }).twilio_from_number as string).trim()
            : '';
        if (num) {
          setFromNumber(num);
          setFromState('saved');
        } else {
          setFromState('missing');
        }
      } catch {
        if (live) setFromState('unknown');
      }
    })();
    return () => {
      live = false;
    };
  }, [userId]);

  // The caller's own buyer SMS consent state, for the
  // pre-send filter. The dispatcher re-checks at send time.
  useEffect(() => {
    let live = true;
    loadBuyerSmsConsentPhones(userId)
      .then((r) => {
        if (!live) return;
        setBuyerOnFile(r.onFile);
        setOptedOut(r.optedOut);
        setOptOutUnknown(r.optOutUnknown);
      })
      .catch(() => {
        if (live) setOptOutUnknown(true);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  // Slice 145 — the caller's own lead DNC / consent state,
  // for the pre-send filter. The dispatcher re-checks at send
  // time; an unreadable list reads as unknown, never as "no
  // DNC leads".
  useEffect(() => {
    let live = true;
    loadLeadConsentPhones(userId)
      .then((r) => {
        if (!live) return;
        setDncLeads(r.dnc);
        setConsentedLeads(r.consented);
        setLeadConsentUnknown(r.unknown);
      })
      .catch(() => {
        if (live) setLeadConsentUnknown(true);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  // Slice 143 — the caller's own provider status (picked SMS
  // provider + WhatsApp readiness) through the RPC only — never
  // select('*'), so no full key ever reaches the browser. A
  // missing RPC, or an RPC without the Slice 143 fields, leaves
  // the status unknown instead of claiming anything.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (!supabaseConfigured || !supabase) {
          if (live) setWaUnknown(true);
          return;
        }
        const { data, error } = await supabase.rpc('get_provider_key_status');
        if (!live) return;
        if (error) {
          setWaUnknown(true);
          return;
        }
        const row = (Array.isArray(data) ? data[0] : data) as {
          sms_provider?: string | null;
          has_whatsapp_keys?: boolean;
          whatsapp_enabled?: boolean | null;
          whatsapp_from_number?: string | null;
        } | null;
        if (!row) {
          setWaUnknown(true);
          return;
        }
        if (typeof row.sms_provider === 'string' && row.sms_provider.trim() !== '') {
          setSmsProvider(row.sms_provider.trim());
        }
        if (typeof row.whatsapp_from_number === 'string' && row.whatsapp_from_number.trim() !== '') {
          setWaFromNumber(row.whatsapp_from_number.trim());
        }
        if (row.has_whatsapp_keys === undefined) {
          setWaUnknown(true);
        } else {
          setWaReady(row.has_whatsapp_keys === true && row.whatsapp_enabled === true);
        }
      } catch {
        if (live) setWaUnknown(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [userId]);

  // Slice 143 — the caller's own WhatsApp opt-out / on-file
  // phones, for the WhatsApp pre-send filter (see `parsed`).
  useEffect(() => {
    let live = true;
    loadBuyerWhatsappOptOutPhones(userId)
      .then((r) => {
        if (!live) return;
        setWaOptedOut(r.optedOut);
        setWaOnFile(r.onFile);
        setWaOptOutUnknown(r.optOutUnknown);
      })
      .catch(() => {
        if (live) setWaOptOutUnknown(true);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  // A running queue stops with the tab — clear the timer on unmount.
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const parsed = useMemo(() => {
    const entries = parsePastedNumbers(numbersText);
    const { valid, invalid } = normalizeSmsPhones(entries);
    // Slice 145 — one reason per rejected number, for the
    // picked channel. Order is the gate order: DNC first, then
    // the platform blocklist, then the channel opt-out, then
    // the consent basis. A number with no reason is eligible.
    // isOptedOutPhone is reused here as the phone-membership
    // test (E.164 / digits-only / raw) — the set, not the
    // name, decides what it means.
    const reasonFor = (p: string): string | null => {
      if (isOptedOutPhone(p, dncLeads)) return 'on your do-not-contact list';
      if (isOptedOutPhone(p, blockedPhones)) return 'on the do-not-contact blocklist';
      if (channel === 'whatsapp') {
        if (isOptedOutPhone(p, waOptedOut)) return 'opted out of WhatsApp';
        if (!isOptedOutPhone(p, waOnFile)) return 'no WhatsApp opt-in on file';
        return null;
      }
      if (isOptedOutPhone(p, optedOut)) return 'opted out of texts';
      // SMS consent basis: a buyer on file (not opted out) or
      // a lead with consent on file. A pasted number in
      // neither set has no consent record and is rejected.
      if (!isOptedOutPhone(p, buyerOnFile) && !isOptedOutPhone(p, consentedLeads)) {
        return 'no consent on file';
      }
      return null;
    };
    const rejected: { phone: string; reason: string }[] = [];
    const eligible: string[] = [];
    for (const p of valid) {
      const reason = reasonFor(p);
      if (reason) rejected.push({ phone: p, reason });
      else eligible.push(p);
    }
    return { valid, invalid, eligible, rejected };
  }, [numbersText, channel, optedOut, buyerOnFile, dncLeads, consentedLeads, blockedPhones, waOptedOut, waOnFile]);

  // Slice 145 — platform-blocklist check over the pasted
  // numbers, debounced 500ms after the last edit so typing
  // does not fire a request per keystroke. One hashed-phone
  // check per valid number; a failed or unconfigured check
  // leaves blocklistState 'unknown' and the dispatcher — the
  // real gate — re-checks the blocklist server-side at send
  // time, so a blocklisted number is still stopped there.
  const validKey = parsed.valid.join(',');
  useEffect(() => {
    if (!validKey) {
      setBlockedPhones(new Set());
      setBlocklistState('idle');
      return;
    }
    setBlocklistState('checking');
    let live = true;
    const t = setTimeout(() => {
      void (async () => {
        const blocked = new Set<string>();
        let unknown = false;
        for (const p of validKey.split(',').filter(Boolean)) {
          try {
            const result = await checkBlocklist(undefined, p);
            if (result === 'blocked') blocked.add(p);
            else if (result !== 'clear') unknown = true;
          } catch {
            unknown = true;
          }
        }
        if (!live) return;
        setBlockedPhones(blocked);
        setBlocklistState(unknown ? 'unknown' : 'done');
      })();
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validKey]);

  const stopQueue = (note: string) => {
    stopRef.current = true;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const done = sentRef.current + failedRef.current + skippedRef.current;
    setPhase('stopped');
    setCurrent(null);
    setResult(`${note} Stopped at ${done} of ${totalRef.current} — sent ${sentRef.current}, skipped ${skippedRef.current}, failed ${failedRef.current}.`);
  };

  const startSend = () => {
    if (phase === 'running') return;
    const body = message.trim();
    if (!body) {
      setResult('Write the message first — nothing was sent.');
      return;
    }
    // Slice 143 — a WhatsApp broadcast is a template send only:
    // business-initiated WhatsApp REQUIRES an approved Meta
    // template. No template name + language = no send, never a
    // free-form WhatsApp broadcast.
    if (channel === 'whatsapp') {
      if (templateName.trim() === '' || templateLanguage.trim() === '') {
        setResult('WhatsApp broadcasts need your approved Meta template name and language — free-form WhatsApp broadcasts are not allowed. Nothing was sent.');
        return;
      }
    }
    // Slice 145 — `parsed.eligible` is already channel-aware:
    // SMS needs a consent basis on file, WhatsApp needs a
    // buyer on file who has not opted out of WhatsApp, and
    // both exclude DNC leads and blocklisted numbers.
    const list = parsed.eligible;
    if (list.length === 0) {
      setResult(
        channel === 'whatsapp'
          ? 'No numbers to send to on WhatsApp — paste valid numbers that match your own buyers with a WhatsApp opt-in on file, and that are not opted out, do-not-contact, or blocklisted. Nothing was sent.'
          : 'No numbers to send to — paste valid numbers with a consent basis on file (your own buyer, or a lead with consent recorded) that are not opted out, do-not-contact, or blocklisted. Nothing was sent.',
      );
      return;
    }
    const intervalMs = clampInterval(intervalSec) * 1000;
    stopRef.current = false;
    sentRef.current = 0;
    failedRef.current = 0;
    skippedRef.current = 0;
    indexRef.current = 0;
    totalRef.current = list.length;
    setSent(0);
    setFailed(0);
    setSkipped(0);
    setTotal(list.length);
    setCurrentIndex(0);
    setCurrent(list[0]);
    setResult('');
    setPhase('running');

    const step = async () => {
      if (stopRef.current) return;
      const i = indexRef.current;
      if (i >= list.length) {
        setPhase('done');
        setCurrent(null);
        setResult(
          `Done — sent ${sentRef.current} of ${list.length}, ${skippedRef.current} skipped by the dispatcher (opted out / do-not-contact / blocklisted / no consent on file — none sent), ${failedRef.current} failed.`,
        );
        return;
      }
      const to = list[i];
      setCurrent(to);
      setCurrentIndex(i + 1);
      // Slice 143 — every send passes provider + channel through
      // so the dispatcher logs them; the dispatcher is the
      // authority on whether that provider/channel is actually
      // connected. SMS passes the picked provider (SMSGate
      // included) when it is known; WhatsApp passes the template
      // name + language the wholesaler supplied.
      const res =
        channel === 'whatsapp'
          ? await invokeSendBuyerBlast({
              channel: 'whatsapp',
              provider: 'whatsapp',
              to,
              to_number: to,
              body,
              // Slice 143 — the dispatcher's contract: the
              // template rides as whatsapp_template { name,
              // language }. NOTE (integration gap, see report):
              // the dispatcher as written only accepts channel
              // 'sms' | 'email' and resolves the provider
              // server-side, so a WhatsApp send fails closed
              // with its "channel must be 'sms' or 'email'"
              // message until it accepts the UI's channel +
              // provider. This payload deliberately does NOT
              // downgrade to channel 'sms' — that would mis-send
              // a WhatsApp blast as an SMS.
              whatsapp_template: { name: templateName.trim(), language: templateLanguage.trim() },
            })
          : await invokeSendBuyerBlast({
              channel: 'sms',
              ...(smsProvider ? { provider: smsProvider } : {}),
              to,
              to_number: to,
              body,
            });
      if (stopRef.current) return;
      if (res.notDeployed || res.notConfigured) {
        // A missing function or unconnected provider halts the
        // queue — hammering it once per recipient would be worse.
        stopQueue(res.error || 'Sending stopped.');
        return;
      }
      if (!res.ok && res.error && /channel must be/i.test(res.error)) {
        // Slice 143 — a deterministic channel rejection (the
        // dispatcher does not accept this channel yet) halts
        // the queue the same way: every further recipient
        // would fail identically.
        stopQueue(res.error);
        return;
      }
      // Slice 145 — a single-recipient invoke the dispatcher
      // SKIPPED (opted out / do-not-contact / blocklisted / no
      // consent on file) still answers ok with sent 0 and
      // skipped 1: it counts as skipped, never as sent.
      // Slice 148 — the log is the truth: the dispatcher answers
      // ok with sent 0 when the provider send itself failed (Nov 29,
      // 2026: TextBee with no device paired — BatchBlaster reported
      // "sent 1 of 1" while the sms_messages row said failed). So a
      // send counts ONLY when the dispatcher reports sent > 0; ok
      // with sent 0 and skipped 0 is a failure, never a send.
      if (res.ok && (res.skipped ?? 0) > 0 && (res.sent ?? 0) === 0) {
        skippedRef.current += 1;
        setSkipped(skippedRef.current);
      } else if (res.ok && (res.sent ?? 0) > 0) {
        sentRef.current += 1;
        setSent(sentRef.current);
      } else {
        failedRef.current += 1;
        setFailed(failedRef.current);
      }
      indexRef.current = i + 1;
      if (indexRef.current >= list.length) {
        setPhase('done');
        setCurrent(null);
        setResult(
          `Done — sent ${sentRef.current} of ${list.length}, ${skippedRef.current} skipped by the dispatcher (opted out / do-not-contact / blocklisted / no consent on file — none sent), ${failedRef.current} failed.`,
        );
        return;
      }
      timerRef.current = setTimeout(step, intervalMs);
    };
    void step();
  };

  // The list the Send button counts: the eligible numbers for
  // the picked channel (parsed is channel-aware).
  const sendList = parsed.eligible;
  const smsLabel = smsProvider ? SMS_PROVIDER_LABELS[smsProvider] || smsProvider : 'your SMS provider';

  const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, boxSizing: 'border-box', fontSize: 13 };
  const labelStyle: React.CSSProperties = { display: 'block', fontSize: 13, marginBottom: 10 };

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginTop: 16 }}>
      <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Batch blaster — one message at a time, on your accounts</h3>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 8px' }}>
        Paste numbers, write one message, and send it to each number in turn, paced so carriers
        don&apos;t see a burst. Human tap only — Send starts on your click, Stop halts immediately.
      </p>
      {/* Slice 143 — channel picker: SMS via the wholesaler's
          picked SMS provider (SMSGate included), or WhatsApp as
          its own channel. WhatsApp sends the wholesaler's own
          approved Meta template — never free-form. */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button
          type="button"
          onClick={() => setChannel('sms')}
          disabled={phase === 'running'}
          aria-pressed={channel === 'sms'}
          style={{ padding: '8px 14px', borderRadius: 999, fontSize: 13.5, background: channel === 'sms' ? '#0f172a' : '#fff', color: channel === 'sms' ? '#fff' : '#0f172a', border: '1px solid #cbd5e1', cursor: 'pointer' }}
        >
          SMS via {smsLabel}
        </button>
        <button
          type="button"
          onClick={() => setChannel('whatsapp')}
          disabled={phase === 'running'}
          aria-pressed={channel === 'whatsapp'}
          style={{ padding: '8px 14px', borderRadius: 999, fontSize: 13.5, background: channel === 'whatsapp' ? '#0f172a' : '#fff', color: channel === 'whatsapp' ? '#fff' : '#0f172a', border: '1px solid #cbd5e1', cursor: 'pointer' }}
        >
          WhatsApp
        </button>
      </div>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 8px' }}>
        {channel === 'sms' ? (
          <>
            Sending from:{' '}
            {fromState === 'loading' && 'checking your provider settings…'}
            {fromState === 'saved' && fromNumber}
            {fromState === 'missing' &&
              'no sending number saved — connect your own SMS provider in My Providers first. The dispatcher will not invent one.'}
            {fromState === 'unknown' &&
              'could not be checked yet — the provider-settings column is not applied yet. The dispatcher resolves your own number when it sends; nothing is invented here.'}
          </>
        ) : (
          <>
            Sending on WhatsApp from:{' '}
            {waUnknown
              ? 'could not be checked yet — the WhatsApp settings update has not been applied yet. Connect WhatsApp in My Providers first; nothing is invented here.'
              : waReady
                ? waFromNumber || 'your WhatsApp number'
                : 'WhatsApp is not set up — connect your own WhatsApp number in My Providers first (phone number ID + access token, then turn sending on). The dispatcher will not invent one.'}
          </>
        )}
      </p>
      <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 12px' }}>
        The queue runs in this tab — if the tab closes, the queue stops (a server-side queue is a
        later step). Sends are logged server-side by the dispatcher — this page never writes to the
        message log directly.
      </p>
      <label style={labelStyle}>
        Numbers — one per line or comma-separated
        <textarea
          style={{ ...inputStyle, minHeight: 90 }}
          value={numbersText}
          onChange={(e) => setNumbersText(e.target.value)}
          placeholder={'One number per line, or separated by commas'}
          disabled={phase === 'running'}
        />
      </label>
      {/* Slice 145 — every exclusion is named, none is silent:
          invalid numbers, opted-out numbers, do-not-contact
          leads, blocklisted numbers, and (SMS) numbers with no
          consent on file — or (WhatsApp) numbers with no
          WhatsApp opt-in on file. Rejected numbers are listed
          with their reason, never silently dropped. The
          dispatcher re-checks all of these server-side at send
          time, so a number that slips past this list is still
          stopped there. */}
      <p style={{ fontSize: 13, margin: '0 0 10px' }}>
        {parsed.valid.length} valid, {parsed.invalid.length} invalid dropped
        {parsed.invalid.length > 0 ? ' — invalid numbers are never sent to' : ''}
        {', '}
        {parsed.rejected.length} rejected — opted out, do-not-contact, blocklisted, or no consent on file
        {channel === 'whatsapp' ? ' (WhatsApp needs a buyer on file who has not opted out of WhatsApp)' : ' (SMS needs a buyer on file or a lead with consent recorded)'}
        {optOutUnknown ? ' — the opt-out list could not be checked yet (the opt-out column is not applied yet), so filtering may be incomplete; the dispatcher re-checks at send time' : ''}
        {leadConsentUnknown ? ' — the lead consent list could not be checked yet, so filtering may be incomplete; the dispatcher re-checks at send time' : ''}
        {blocklistState === 'checking' ? ' — blocklist check still running; the dispatcher re-checks at send time' : ''}
        {blocklistState === 'unknown' ? ' — the blocklist check did not complete, so filtering may be incomplete; the dispatcher re-checks at send time' : ''}
        {waOptOutUnknown && channel === 'whatsapp' ? ' — the WhatsApp opt-out list could not be checked yet (the opt-out column is not applied yet), so filtering may be incomplete; the dispatcher re-checks at send time' : ''}
        {parsed.eligible.length > 0 ? ` — ${parsed.eligible.length} will receive it${channel === 'whatsapp' ? ' on WhatsApp' : ''}` : ' — none to send to yet'}
      </p>
      {parsed.rejected.length > 0 && (
        <p style={{ fontSize: 13, margin: '0 0 10px' }}>
          Rejected — not sent to:{' '}
          {parsed.rejected.slice(0, 20).map((r) => `${r.phone} (${r.reason})`).join('; ')}
          {parsed.rejected.length > 20 ? `; and ${parsed.rejected.length - 20} more.` : '.'}
        </p>
      )}
      <label style={labelStyle}>
        Message
        <textarea
          style={{ ...inputStyle, minHeight: 80 }}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write the text…"
          disabled={phase === 'running'}
        />
      </label>
      {channel === 'whatsapp' && (
        <>
          <p style={{ fontSize: 13, color: '#cbd5e1', margin: '0 0 10px' }}>
            WhatsApp business-initiated messages REQUIRE an approved Meta template — free-form
            WhatsApp broadcasts are not allowed. Enter your own template name and language below;
            the message above is sent with that template.
          </p>
          <label style={labelStyle}>
            Your approved Meta template name
            <input
              style={inputStyle}
              type="text"
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Your approved template name"
              disabled={phase === 'running'}
            />
          </label>
          <label style={labelStyle}>
            Template language
            <input
              style={inputStyle}
              type="text"
              value={templateLanguage}
              onChange={(e) => setTemplateLanguage(e.target.value)}
              placeholder="Template language, e.g. en_US"
              disabled={phase === 'running'}
            />
          </label>
        </>
      )}
      <label style={labelStyle}>
        Seconds between sends ({MIN_INTERVAL_SEC}–{MAX_INTERVAL_SEC})
        <input
          style={inputStyle}
          type="number"
          min={MIN_INTERVAL_SEC}
          max={MAX_INTERVAL_SEC}
          value={intervalSec}
          onChange={(e) => setIntervalSec(clampInterval(Number(e.target.value)))}
          disabled={phase === 'running'}
        />
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={startSend}
          disabled={phase === 'running' || sendList.length === 0 || !message.trim()}
          style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#0f172a', color: '#fff', cursor: 'pointer' }}
        >
          {phase === 'running' ? 'Sending…' : `Send to ${sendList.length} number${sendList.length === 1 ? '' : 's'}${channel === 'whatsapp' ? ' on WhatsApp' : ''}`}
        </button>
        <button
          type="button"
          onClick={() => stopQueue('Stopped by you.')}
          disabled={phase !== 'running'}
          style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', color: '#0f172a', cursor: 'pointer' }}
        >
          Stop
        </button>
      </div>
      {phase === 'running' && (
        <p style={{ fontSize: 13, margin: '10px 0 0' }}>
          Sent {sent} of {total}
          {skipped > 0 ? `, ${skipped} skipped by the dispatcher` : ''}
          {failed > 0 ? `, ${failed} failed` : ''}
          {current ? ` — now sending to ${current} (${currentIndex} of ${total})` : ''}
        </p>
      )}
      {phase === 'stopped' && (
        <p style={{ fontSize: 13, margin: '10px 0 0' }}>
          Stopped at {sent + skipped + failed} of {total} — sent {sent}, skipped {skipped}, failed {failed}.
        </p>
      )}
      {result && <p style={{ fontSize: 13, margin: '10px 0 0' }}>{result}</p>}
    </div>
  );
}
