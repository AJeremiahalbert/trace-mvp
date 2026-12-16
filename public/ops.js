// Operations rules: deadlines, approval limits and the numbers on the dashboard.
// Pure functions, so the browser and the tests use exactly the same logic.
import { toMs, naira } from './engine.js';

export const HOUR = 3600_000;
// CBN (June 2020): disputed or failed web/online transfers must be resolved within 72 hours.
export const SLA_HOURS = 72;
export const RISK_HOURS = 24;
// CBN instant-transfer rules (2018): a failed instant payment should be reversed within 24 hours;
// reports of the circular put the penalty for a late reversal at ₦10,000 per transaction.
export const REVERSAL_HOURS = 24;
export const LATE_REVERSAL_PENALTY = 10000;
// Maker-checker: refunds, and any decision on this amount or more, need a second person.
export const APPROVAL_LIMIT = 1_000_000;

export const isClosed = c => c.status === 'Resolved' || c.status === 'Escalated';
export const deadlineMs = c => toMs(c.received) + SLA_HOURS * HOUR;

export function needsApproval(finding) {
  if (!finding) return false;
  return finding.action === 'reverse_to_customer' || (Number(finding.amount) || 0) >= APPROVAL_LIMIT;
}

export function fmtDuration(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${String(mm).padStart(2, '0')}m`;
  return `${mm}m`;
}

// level: 'ok' | 'risk' | 'breached' | 'met' | 'late'
export function sla(c, now) {
  const due = deadlineMs(c);
  if (isClosed(c) && c.closedMs) {
    const late = c.closedMs > due;
    return { due, level: late ? 'late' : 'met', label: late ? `Closed ${fmtDuration(c.closedMs - due)} late` : 'Closed in time', left: due - c.closedMs };
  }
  const left = due - now;
  if (left < 0) return { due, left, level: 'breached', label: `Overdue ${fmtDuration(-left)}` };
  if (left < RISK_HOURS * HOUR) return { due, left, level: 'risk', label: `${fmtDuration(left)} left` };
  return { due, left, level: 'ok', label: `${fmtDuration(left)} left` };
}

export function debitOf(c) {
  const f = c.triage?.finding;
  if (!f?.debit_ref) return null;
  for (const s of c.triage.steps) {
    if (s.name !== 'search_sender_ledger' || !Array.isArray(s.result)) continue;
    const d = s.result.find(r => r.ref === f.debit_ref);
    if (d) return d;
  }
  return null;
}

// A transfer that failed at the switch and still has not been refunded more than 24 hours later.
export function refundOverdue(c, now) {
  if (isClosed(c) || c.triage?.finding?.action !== 'reverse_to_customer') return null;
  const d = debitOf(c);
  if (!d) return null;
  const age = now - toMs(d.time);
  return age > REVERSAL_HOURS * HOUR ? { hours: Math.floor(age / HOUR), debit: d } : null;
}

export function stageOf(f) {
  if (!f) return { key: 'new', label: 'Not triaged' };
  if (f.needs_account) return { key: 'account', label: 'Needs account no.' };
  if (f.action === 'already_reversed') return { key: 'refunded', label: 'Refunded already' };
  if (f.stopped_at === 'switch') return { key: 'switch', label: 'Failed at NIBSS' };
  if (f.stopped_at === 'receiving_bank') return { key: 'recv', label: 'Not credited' };
  if (f.stopped_at === 'none') return { key: 'delivered', label: 'Delivered' };
  return { key: 'nomatch', label: 'No matching debit' };
}

const median = xs => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function metrics(cases, now) {
  const open = cases.filter(c => !isClosed(c));
  const closed = cases.filter(c => isClosed(c) && c.closedMs);
  const states = open.map(c => sla(c, now));
  const overdueRefunds = open.filter(c => refundOverdue(c, now));
  const value = open.reduce((sum, c) => sum + (Number(c.triage?.finding?.amount) || 0), 0);
  const hours = closed.map(c => (c.closedMs - toMs(c.received)) / HOUR);
  const inTime = closed.filter(c => c.closedMs <= deadlineMs(c)).length;
  return {
    open: open.length,
    pending: cases.filter(c => c.status === 'Pending approval').length,
    value,
    breached: states.filter(s => s.level === 'breached').length,
    risk: states.filter(s => s.level === 'risk').length,
    overdueRefunds: overdueRefunds.length,
    exposure: overdueRefunds.length * LATE_REVERSAL_PENALTY,
    closed: closed.length,
    inTimeRate: closed.length ? inTime / closed.length : null,
    medianHours: median(hours),
    escalated: closed.filter(c => c.status === 'Escalated').length
  };
}

export const money = n => naira(Math.round(n));
export function compactNaira(n) {
  if (n >= 1e9) return '₦' + (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
  if (n >= 1e6) return '₦' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e4) return '₦' + Math.round(n / 1e3) + 'K';
  return naira(n);
}
