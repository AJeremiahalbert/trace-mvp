import { ALL_CASES, SENDER, DEMO_NOW, STAFF, toMs, fromMs, ruleInvestigate, parseComplaint, naira } from './engine.js';
import { isClosed, sla, needsApproval, refundOverdue, stageOf, metrics, debitOf, compactNaira, fmtDuration, HOUR } from './ops.js';
import { createAuditLog, toCsv } from './audit.js';
import { barChart, lineChart, watch, hideTip } from './charts.js';
import {
  $, esc, formatSecs, actionText, headlineOf, fmtWhen, ICON, renderKpis, renderQueue, renderHead, renderSlaBox, renderCustomer,
  renderTimeline, paintTrail, stepItem, toolStep, renderSteps, renderResult, renderAttention, renderActivity,
  renderApprovals, renderSources, renderTables, renderAudit
} from './view.js';

const STEP_DELAY_MS = 320;
const UNDO_MS = 6000;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, reduceMotion ? 0 : ms));

// The demo clock starts at DEMO_NOW and then runs in real time.
const pageLoad = Date.now();
const nowMs = () => toMs(DEMO_NOW) + (Date.now() - pageLoad);
const stamp = () => fromMs(nowMs());

const audit = createAuditLog();

const state = {
  cases: [],
  currentId: null,
  view: 'overview',
  filter: 'open',
  sort: 'deadline',
  query: '',
  running: false,
  aiAvailable: false,
  useAi: true,
  user: 'officer',
  nextId: 1068,
  undo: null,
  tamper: null,
  brokenAt: null
};
const user = () => STAFF[state.user];
const byId = id => state.cases.find(c => c.id === id);
const current = () => byId(state.currentId);

// ---------- Sample history ----------
function seedCases() {
  const officer = STAFF.officer.name, supervisor = STAFF.supervisor.name;
  const events = [];
  const ev = (ms, actor, role, caseId, event, detail = '') => events.push({ time: fromMs(ms), actor, role, caseId, event, detail });
  let pendingSeeded = 0;

  state.cases = ALL_CASES.map(raw => {
    const c = { ...raw, status: 'Open', result: null, triage: ruleInvestigate(raw) };
    const rec = toMs(c.received);
    const f = c.triage.finding;
    ev(rec, `Intake · ${c.channel}`, 'System', c.id, 'Complaint logged', c.text.length > 90 ? c.text.slice(0, 87) + '…' : c.text);
    ev(rec + 20_000, 'Trace', 'Agent', c.id, 'Triaged on arrival', headlineOf(f));

    if (c.closedHours) {
      c.closedMs = rec + c.closedHours * HOUR;
      const invMs = rec + Math.min(c.closedHours * 0.4, 3) * HOUR;
      c.result = { ...c.triage, mode: 'Rule engine', secs: 0.4 + (c.closedHours % 1), notes: [] };
      c.preparedBy = officer;
      ev(invMs, officer, STAFF.officer.role, c.id, 'Investigated', `Rule engine: ${headlineOf(f)}`);
      if (f.action === 'escalate') {
        c.status = 'Escalated';
        ev(c.closedMs, officer, STAFF.officer.role, c.id, 'Escalated', 'Sent to a human investigator');
      } else if (needsApproval(f)) {
        c.status = 'Resolved';
        c.approvedBy = supervisor;
        ev(c.closedMs - 0.5 * HOUR, officer, STAFF.officer.role, c.id, 'Submitted for approval', actionText(f));
        ev(c.closedMs, supervisor, STAFF.supervisor.role, c.id, 'Approved', actionText(f));
      } else {
        c.status = 'Resolved';
        ev(c.closedMs, officer, STAFF.officer.role, c.id, 'Closed', actionText(f));
      }
    } else if (!/^TRC-104[2-5]$/.test(c.id) && f.action === 'reverse_to_customer' && pendingSeeded < 2) {
      // Two refunds are already waiting for a supervisor when the demo opens.
      pendingSeeded++;
      const invMs = Math.min(rec + 1.2 * HOUR, toMs(DEMO_NOW) - 40 * 60_000);
      c.result = { ...c.triage, mode: 'Rule engine', secs: 0.6, notes: [] };
      c.status = 'Pending approval';
      c.preparedBy = officer;
      c.submittedMs = invMs + 4 * 60_000;
      ev(invMs, officer, STAFF.officer.role, c.id, 'Investigated', `Rule engine: ${headlineOf(f)}`);
      ev(c.submittedMs, officer, STAFF.officer.role, c.id, 'Submitted for approval', actionText(f));
    }
    return c;
  });
  events.sort((a, b) => a.time.localeCompare(b.time));
  events.forEach(e => audit.append(e));
  state.currentId = state.cases.find(c => c.id === 'TRC-1042').id;
}

function log(caseId, event, detail = '') {
  const u = user();
  return audit.append({ time: stamp(), actor: u.name, role: u.role, caseId, event, detail }).then(() => { refreshAuditDependent(); });
}

// ---------- Views ----------
const VIEWS = {
  overview: ['Overview', 'Transfer disputes at Kora Bank, against the CBN 72-hour deadline'],
  cases: ['Disputes', 'Investigate, decide and reply'],
  approvals: ['Approvals', 'Second-person sign-off on refunds and large decisions'],
  analytics: ['Analytics', 'Where transfers fail, and how fast the desk resolves them'],
  audit: ['Audit trail', 'Append-only, hash-chained record of every action'],
  data: ['Data sources', 'The systems Trace can query, and what they hold']
};

function selectView(name, { focus = true } = {}) {
  state.view = name;
  hideTip();
  document.querySelectorAll('.nav [data-view]').forEach(b => {
    if (b.dataset.view === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== 'view-' + name; });
  $('pageTitle').textContent = VIEWS[name][0];
  $('pageSub').textContent = VIEWS[name][1];
  renderView();
  if (focus) $('main').focus({ preventScroll: true });
}

function renderView() {
  renderNav();
  if (state.view === 'overview') renderOverview();
  if (state.view === 'cases') renderCasesView();
  if (state.view === 'approvals') renderApprovals(state.cases.filter(c => c.status === 'Pending approval'), user());
  if (state.view === 'analytics') renderAnalytics();
  if (state.view === 'audit') renderAudit(audit.entries, state.brokenAt);
}

function renderNav() {
  const m = metrics(state.cases, nowMs());
  $('navOpen').textContent = m.open;
  $('navPending').textContent = m.pending;
  $('navPending').hidden = !m.pending;
}

// ---------- Overview ----------
function kpiItems(m) {
  return [
    { label: 'Open disputes', value: String(m.open), sub: `${compactNaira(m.value)} under investigation`, goto: 'cases', filter: 'open' },
    { label: 'Past CBN deadline', value: String(m.breached), sub: 'Older than 72 hours', tone: m.breached ? 'crit' : 'good', icon: m.breached ? 'alert' : 'check', goto: 'cases', filter: 'breached' },
    { label: 'Due within 24 hours', value: String(m.risk), sub: 'Act on these today', tone: m.risk ? 'warn' : '', icon: 'clock', goto: 'cases', filter: 'risk' },
    { label: 'Refunds overdue', value: String(m.overdueRefunds), sub: m.overdueRefunds ? `${naira(m.exposure)} penalty exposure` : 'All failed transfers refunded', tone: m.overdueRefunds ? 'crit' : 'good', icon: m.overdueRefunds ? 'alert' : 'check', goto: 'cases', filter: 'refund' },
    { label: 'Awaiting approval', value: String(m.pending), sub: 'Maker-checker queue', icon: 'lock', goto: 'approvals' },
    { label: 'Resolved within 72h', value: m.inTimeRate == null ? '–' : Math.round(m.inTimeRate * 100) + '%', sub: m.medianHours == null ? '' : `Median ${fmtDuration(m.medianHours * HOUR)} to resolve`, goto: 'analytics' }
  ];
}

function ageRows(now) {
  const open = state.cases.filter(c => !isClosed(c));
  const b = [0, 0, 0, 0];
  open.forEach(c => { const h = (now - toMs(c.received)) / HOUR; b[h < 24 ? 0 : h < 48 ? 1 : h < 72 ? 2 : 3]++; });
  return [
    { label: 'Under 24 hours', value: b[0] },
    { label: '24 to 48 hours', value: b[1] },
    { label: '48 to 72 hours', value: b[2], tone: 'warn', note: 'Due within 24 hours' },
    { label: 'Over 72 hours', value: b[3], tone: 'crit', note: 'Past the CBN deadline' }
  ];
}

function stopRows() {
  const order = [['switch', 'Failed at NIBSS'], ['recv', 'Not credited by bank'], ['delivered', 'Delivered'], ['refunded', 'Refunded already'], ['nomatch', 'No matching debit'], ['account', 'Needs account no.']];
  const counts = {};
  state.cases.forEach(c => { const k = stageOf(c.result?.finding || c.triage?.finding).key; counts[k] = (counts[k] || 0) + 1; });
  const notes = { switch: 'Customer is owed a refund', recv: 'Receiving bank must post the credit', delivered: 'Money arrived; send proof of credit', refunded: 'Customer already has the money back' };
  return order.map(([k, label]) => ({ label, value: counts[k] || 0, note: notes[k] })).filter(r => r.value);
}

function renderOverview() {
  const now = nowMs();
  const m = metrics(state.cases, now);
  renderKpis($('kpis'), kpiItems(m));
  const attn = state.cases.filter(c => !isClosed(c) && c.status !== 'Pending approval').sort((a, b) => sla(a, now).left - sla(b, now).left).slice(0, 6);
  renderAttention(attn, now);
  barChart($('chartAge'), ageRows(now), { title: 'Age of open disputes', valueName: 'Open disputes' });
  barChart($('chartStop'), stopRows(), { title: 'Where the money stopped', valueName: 'Disputes' });
  renderActivity([...audit.entries].reverse().slice(0, 7));
}

// ---------- Analytics ----------
const SHORT_CODE = { '91': 'Bank unavailable', '96': 'System fault', '97': 'Timeout' };
function renderAnalytics() {
  const now = nowMs();
  const m = metrics(state.cases, now);
  const all = state.cases;
  const value = all.reduce((s, c) => s + (Number(c.triage?.finding?.amount) || 0), 0);
  const invest = all.filter(c => c.result).map(c => c.result.secs);
  renderKpis($('kpis2'), [
    { label: 'Disputes, last 14 days', value: String(all.length), sub: `${compactNaira(value)} disputed in total` },
    { label: 'Resolved within 72h', value: m.inTimeRate == null ? '–' : Math.round(m.inTimeRate * 100) + '%', sub: `${m.closed} closed disputes`, tone: m.inTimeRate != null && m.inTimeRate < 0.9 ? 'warn' : 'good', icon: m.inTimeRate != null && m.inTimeRate < 0.9 ? 'alert' : 'check' },
    { label: 'Median time to resolve', value: m.medianHours == null ? '–' : fmtDuration(m.medianHours * HOUR), sub: 'From complaint to decision' },
    { label: 'Escalated to a person', value: m.closed ? Math.round((m.escalated / m.closed) * 100) + '%' : '–', sub: 'Trace could not settle these' },
    { label: 'Investigation time', value: invest.length ? formatSecs(invest.reduce((a, b) => a + b, 0) / invest.length) : '–', sub: 'Average per dispute, Trace' }
  ]);

  // Complaints per day, last 14 days (Lagos dates)
  const days = [];
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  for (let i = 13; i >= 0; i--) {
    const ms = now - i * 24 * HOUR;
    const date = fromMs(ms).slice(0, 10);
    const wd = new Date(toMs(date + ' 12:00:00')).getUTCDay();
    days.push({ date, label: `${DAY_NAMES[wd]} ${Number(date.slice(8))}`, full: `${FULL[wd]} ${fmtWhen(date + ' 00:00:00').split(',')[0]}`, value: all.filter(c => c.received.startsWith(date)).length });
  }
  lineChart($('chartVolume'), days, { title: 'Complaints received per day, last 14 days' });

  const countBy = (fn) => { const o = {}; all.forEach(c => { const k = fn(c); if (k) o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  barChart($('chartBank'), countBy(c => debitOf(c)?.bank).map(([label, value]) => ({ label, value })), { title: 'Disputes by receiving bank', valueName: 'Disputes' });

  const codes = {};
  all.forEach(c => c.triage.steps.forEach(s => { if (s.name === 'query_nibss' && s.result[0] && s.result[0].code !== '00') { const r = s.result[0]; codes[r.code] = codes[r.code] || { desc: r.desc, n: 0 }; codes[r.code].n++; } }));
  barChart($('chartCode'), Object.entries(codes).sort((a, b) => b[1].n - a[1].n).map(([code, v]) => ({ label: `${code} · ${SHORT_CODE[code] || v.desc}`, value: v.n, note: `NIBSS code ${code}: ${v.desc}` })), { title: 'Switch failures by NIBSS code', valueName: 'Failed transfers' });

  barChart($('chartChannel'), countBy(c => c.channel).map(([label, value]) => ({ label, value })), { title: 'Complaints by channel', valueName: 'Complaints' });

  const closed = all.filter(c => isClosed(c) && c.closedMs);
  const rb = [0, 0, 0, 0, 0];
  closed.forEach(c => { const h = (c.closedMs - toMs(c.received)) / HOUR; rb[h < 12 ? 0 : h < 24 ? 1 : h < 48 ? 2 : h < 72 ? 3 : 4]++; });
  barChart($('chartResolve'), [
    { label: 'Under 12 hours', value: rb[0] }, { label: '12 to 24 hours', value: rb[1] }, { label: '24 to 48 hours', value: rb[2] },
    { label: '48 to 72 hours', value: rb[3] }, { label: 'Over 72 hours', value: rb[4], tone: 'crit', note: 'Missed the CBN deadline' }
  ], { title: 'Time to resolve', valueName: 'Closed disputes' });
}

// ---------- Disputes: filters and queue ----------
function filters(now) {
  return [
    ['open', 'Open', c => !isClosed(c)],
    ['risk', 'Due < 24h', c => !isClosed(c) && c.status !== 'Pending approval' && ['risk', 'breached'].includes(sla(c, now).level)],
    ['breached', 'Overdue', c => !isClosed(c) && sla(c, now).level === 'breached'],
    ['refund', 'Refund overdue', c => Boolean(refundOverdue(c, now))],
    ['pending', 'Awaiting approval', c => c.status === 'Pending approval'],
    ['closed', 'Closed', c => isClosed(c)],
    ['all', 'All', () => true]
  ];
}

function matches(c, q) {
  if (!q) return true;
  const d = debitOf(c);
  const hay = [c.id, c.name, c.account, c.text, c.channel, d?.session, d?.ref, d?.bank].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
}

function visibleCases(now) {
  const fs = filters(now);
  const fn = state.query ? (() => true) : (fs.find(f => f[0] === state.filter) || fs[0])[2];
  const list = state.cases.filter(c => fn(c) && matches(c, state.query));
  const sorters = {
    deadline: (a, b) => (isClosed(a) - isClosed(b)) || (sla(a, now).left - sla(b, now).left),
    newest: (a, b) => b.received.localeCompare(a.received),
    amount: (a, b) => (Number(b.triage?.finding?.amount) || 0) - (Number(a.triage?.finding?.amount) || 0)
  };
  return list.sort(sorters[state.sort]);
}

function renderFilters(now) {
  $('filters').innerHTML = filters(now).map(([key, label, fn]) => {
    const n = state.cases.filter(fn).length;
    const tone = (key === 'breached' || key === 'refund') && n ? ' crit' : key === 'risk' && n ? ' warn' : '';
    return `<button type="button" class="fchip${tone}" data-filter="${key}" aria-pressed="${!state.query && state.filter === key}">${esc(label)}<span>${n}</span></button>`;
  }).join('');
}

function renderCasesView() {
  const now = nowMs();
  renderFilters(now);
  const list = visibleCases(now);
  $('queueCount').textContent = state.query ? `${list.length} result${list.length === 1 ? '' : 's'} for “${state.query}”` : `${list.length} dispute${list.length === 1 ? '' : 's'}`;
  renderQueue(list, state.currentId, now);
  showCase();
}

// ---------- One dispute ----------
function renderActionbar() {
  const c = current();
  const u = user();
  const bar = $('actionbar');
  if (state.running) {
    bar.innerHTML = '<button class="btn btn-primary" type="button" disabled aria-busy="true"><span class="spinner" aria-hidden="true"></span>Investigating…</button><span class="note">Checking the Kora Bank ledger, NIBSS and the receiving bank</span>';
    return;
  }
  if (isClosed(c)) {
    const next = state.cases.find(x => x.status === 'Open' && !x.result);
    bar.innerHTML = `<span class="note">${ICON.check}${c.status === 'Resolved' ? 'Closed' : 'Escalated'} and recorded in the audit trail.</span>` + (next ? '<button class="btn btn-primary" type="button" data-act="next">Open next dispute</button>' : '');
    return;
  }
  if (c.status === 'Pending approval') {
    const canApprove = u.role === 'Supervisor' && u.name !== c.preparedBy;
    if (canApprove) {
      bar.innerHTML = `<button class="btn btn-primary" type="button" data-act="approve">${c.result.finding.action === 'reverse_to_customer' ? `Approve refund of ${esc(naira(c.result.finding.amount))}` : 'Approve decision'}</button><button class="btn btn-secondary" type="button" data-act="sendback">Send back to officer</button>`;
    } else {
      const why = u.name === c.preparedBy ? 'You prepared this case, so a supervisor must approve it.' : 'Switch to the Supervisor user to approve it.';
      bar.innerHTML = `<span class="note">${ICON.lock}Waiting for approval. Prepared by ${esc(c.preparedBy)}. ${esc(why)}</span>`;
    }
    return;
  }
  if (c.result) {
    const primary = needsApproval(c.result.finding)
      ? '<button class="btn btn-primary" type="button" data-act="submit">Submit for approval</button>'
      : '<button class="btn btn-primary" type="button" data-act="close">Approve and close</button>';
    bar.innerHTML = `${primary}<button class="btn btn-secondary" type="button" data-act="escalate">Escalate</button><button class="btn btn-tertiary" type="button" data-act="run">Run again</button>`;
    return;
  }
  const toggle = state.aiAvailable
    ? `<label class="toggle"><input type="checkbox" id="useAi" ${state.useAi ? 'checked' : ''}> Use the AI agent (Claude)</label>`
    : '<span class="toggle off">AI agent not configured on this server, so the rule engine will run</span>';
  bar.innerHTML = `<button class="btn btn-primary" type="button" data-act="run">Run investigation</button>${toggle}`;
}

function showCase({ focus = false } = {}) {
  const c = current();
  if (!c) return;
  const now = nowMs();
  renderHead(c, now);
  renderSlaBox(c, now);
  renderCustomer(c);
  renderTimeline(audit.entries.filter(e => e.caseId === c.id));
  renderActionbar();
  if (!state.running) {
    const steps = c.result ? c.result.steps : [];
    paintTrail(steps);
    renderSteps(c.result ? [...(c.result.notes || []).map(n => stepItem('note', n)), ...steps.map((s, i) => toolStep(s, i))] : []);
    $('timer').innerHTML = c.result ? `${esc(c.result.mode)} · ${steps.length} checks in <b>${formatSecs(c.result.secs)}</b>` : '';
    $('trailHint').textContent = c.result ? headlineOf(c.result.finding) : `Trace's first look: ${stageOf(c.triage?.finding).label.toLowerCase()}. Run the investigation for the evidence.`;
    renderResult(c);
  }
  if (focus) {
    $('case').focus({ preventScroll: true });
    if (window.matchMedia('(max-width: 1100px)').matches) $('case').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }
}

function openCase(id) {
  state.currentId = id;
  if (state.view !== 'cases') selectView('cases', { focus: false });
  else renderCasesView();
  showCase({ focus: true });
}

// ---------- Investigation ----------
async function askAgent(c) {
  const res = await fetch('/api/investigate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ case: { name: c.name, account: c.account || undefined, text: c.text } })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Server answered ${res.status}`);
  return body;
}

async function investigate() {
  const c = current();
  if (state.running || c.status !== 'Open') return;
  state.running = true;
  c.result = null;
  showCase();
  $('result').hidden = true;
  paintTrail([]);
  const useAi = state.aiAvailable && state.useAi;
  const pending = stepItem('pending', useAi ? 'Claude is reading the complaint and choosing which systems to check' : 'Reading the complaint', true);
  renderSteps([pending]);
  $('timer').textContent = '';
  const notes = [];
  const t0 = performance.now();
  let out, mode;
  if (useAi) {
    try { out = await askAgent(c); mode = 'AI agent'; } catch (err) {
      notes.push(`The AI agent did not answer (${err.message}), so the rule engine ran instead`);
    }
  }
  if (!out) { out = ruleInvestigate(c); mode = 'Rule engine'; }
  const secs = (performance.now() - t0) / 1000;
  pending.remove();
  notes.forEach(n => $('steps').append(stepItem('note', n, true)));
  for (let i = 0; i < out.steps.length; i++) {
    await wait(STEP_DELAY_MS);
    $('steps').append(toolStep(out.steps[i], i, true));
    paintTrail(out.steps.slice(0, i + 1));
  }
  c.result = { ...out, mode, secs, notes };
  state.running = false;
  await log(c.id, 'Investigated', `${mode}: ${headlineOf(out.finding)}`);
  renderCasesView();
}

// ---------- Decisions (with undo) ----------
async function decide(kind) {
  const c = current();
  const u = user();
  const f = c.result.finding;
  const before = { status: c.status, closedMs: c.closedMs, preparedBy: c.preparedBy, approvedBy: c.approvedBy, submittedMs: c.submittedMs };
  let message, event, detail = actionText(f);
  if (kind === 'close') { c.status = 'Resolved'; c.closedMs = nowMs(); c.preparedBy = u.name; event = 'Closed'; message = `${c.id} closed.`; }
  if (kind === 'escalate') { c.status = 'Escalated'; c.closedMs = nowMs(); c.preparedBy = c.preparedBy || u.name; event = 'Escalated'; detail = 'Sent to a human investigator'; message = `${c.id} escalated.`; }
  if (kind === 'submit') { c.status = 'Pending approval'; c.preparedBy = u.name; c.submittedMs = nowMs(); event = 'Submitted for approval'; message = `${c.id} sent to a supervisor.`; }
  if (kind === 'approve') { c.status = 'Resolved'; c.approvedBy = u.name; c.closedMs = nowMs(); event = 'Approved'; message = `${c.id} approved and closed.`; }
  if (kind === 'sendback') { c.status = 'Open'; c.submittedMs = undefined; event = 'Sent back to officer'; detail = 'Supervisor asked for another look'; message = `${c.id} sent back.`; }
  await log(c.id, event, detail);
  renderView();
  showToast(message, async () => {
    Object.assign(c, before);
    await log(c.id, 'Decision undone', `Reverted: ${event}`);
    renderView();
  });
}

function showToast(text, onUndo) {
  clearTimeout(state.undo?.timer);
  $('toastText').textContent = text;
  $('toast').hidden = false;
  state.undo = { onUndo, timer: setTimeout(hideToast, UNDO_MS) };
}
function hideToast() { $('toast').hidden = true; state.undo = null; }

function refreshAuditDependent() {
  if (state.view === 'audit') renderAudit(audit.entries, state.brokenAt);
  if (state.view === 'overview') renderActivity([...audit.entries].reverse().slice(0, 7));
  if (state.view === 'cases' && current()) renderTimeline(audit.entries.filter(e => e.caseId === state.currentId));
}

// ---------- New complaint ----------
function setFormError(msg) {
  $('newError').textContent = msg;
  $('newError').hidden = !msg;
  $('newText').setAttribute('aria-invalid', msg ? 'true' : 'false');
}

async function addComplaint(e) {
  e.preventDefault();
  const text = $('newText').value.trim();
  if (text.length < 10) { setFormError('Write the complaint first. A sentence or two is enough.'); $('newText').focus(); return; }
  const { acct } = parseComplaint(text);
  const known = SENDER.find(r => r.account === acct);
  const c = {
    id: 'TRC-' + state.nextId++, name: known ? known.name : 'Walk-in customer', account: acct || '', channel: $('newChannel').value,
    received: stamp(), text, status: 'Open', result: null
  };
  c.triage = ruleInvestigate(c);
  state.cases = [c, ...state.cases];
  state.currentId = c.id;
  $('newText').value = '';
  setFormError('');
  state.filter = 'open';
  state.query = '';
  $('search').value = '';
  await audit.append({ time: c.received, actor: `Intake · ${c.channel}`, role: 'System', caseId: c.id, event: 'Complaint logged', detail: text.slice(0, 90) });
  await audit.append({ time: stamp(), actor: 'Trace', role: 'Agent', caseId: c.id, event: 'Triaged on arrival', detail: headlineOf(c.triage.finding) });
  renderCasesView();
  showCase({ focus: true });
}

// ---------- Audit tools ----------
async function verifyChain() {
  const r = await audit.verify();
  state.brokenAt = r.ok ? null : r.brokenAt;
  $('chainStatus').className = 'chain-status ' + (r.ok ? 'ok' : 'crit');
  $('chainStatus').innerHTML = r.ok
    ? `${ICON.check}<span><b>Chain intact.</b> All ${r.count} entries match their hashes, checked ${esc(fmtWhen(nowMs()))}.</span>`
    : `${ICON.alert}<span><b>Chain broken at entry #${r.brokenAt}.</b> That entry was changed after it was written, so every hash after it no longer matches.</span>`;
  renderAudit(audit.entries, state.brokenAt);
}

async function toggleTamper() {
  await audit.settled();
  if (state.tamper) {
    state.tamper.entry.detail = state.tamper.original;
    state.tamper = null;
    $('tamper').textContent = 'Simulate tampering';
  } else {
    const entry = audit.entries.find(e => e.event === 'Approved') || audit.entries[Math.floor(audit.entries.length / 2)];
    state.tamper = { entry, original: entry.detail };
    entry.detail = entry.detail.replace(/₦[\d,]+/, '₦9,500,000') || entry.detail + ' (edited)';
    if (entry.detail === state.tamper.original) entry.detail += ' (edited)';
    $('tamper').textContent = 'Undo the tampering';
  }
  await verifyChain();
}

function exportCsv() {
  const blob = new Blob([toCsv(audit.entries)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `trace-audit-${stamp().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- User switch ----------
function setUser(key) {
  state.user = key;
  const u = user();
  $('userName').textContent = u.name;
  $('avatar').textContent = u.name.split(' ').map(w => w[0]).join('');
  document.body.dataset.role = key;
  renderView();
}

// ---------- Clock ----------
function tick() {
  const s = stamp();
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(toMs(s) + HOUR).getUTCDay()];
  $('clock').textContent = `${wd} ${fmtWhen(s)}`;
}

// ---------- Events ----------
document.querySelector('.nav').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) selectView(b.dataset.view); });
document.addEventListener('click', e => {
  const go = e.target.closest('[data-goto]');
  if (go) { if (go.dataset.filter) { state.filter = go.dataset.filter; state.query = ''; $('search').value = ''; } selectView(go.dataset.goto); return; }
  const open = e.target.closest('[data-open]');
  if (open) openCase(open.dataset.open);
});
$('actionbar').addEventListener('click', e => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  if (act === 'run') investigate();
  else if (act === 'next') openCase(state.cases.find(x => x.status === 'Open' && !x.result).id);
  else decide(act);
});
$('actionbar').addEventListener('change', e => { if (e.target.id === 'useAi') state.useAi = e.target.checked; });
$('filters').addEventListener('click', e => {
  const b = e.target.closest('[data-filter]');
  if (!b) return;
  state.filter = b.dataset.filter; state.query = ''; $('search').value = '';
  renderCasesView();
});
$('sortSelect').addEventListener('change', e => { state.sort = e.target.value; renderCasesView(); });
$('queue').addEventListener('click', e => {
  const btn = e.target.closest('.queue-item');
  if (!btn || state.running) return;
  state.currentId = btn.dataset.id;
  renderQueue(visibleCases(nowMs()), state.currentId, nowMs());
  showCase({ focus: true });
});
$('search').addEventListener('input', e => {
  state.query = e.target.value.trim();
  if (state.view !== 'cases') selectView('cases', { focus: false }); else renderCasesView();
});
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('search').focus(); }
  if (e.key === 'Escape' && document.activeElement === $('search')) { $('search').value = ''; state.query = ''; renderView(); }
});
$('result').addEventListener('click', async e => {
  if (e.target.id !== 'copy') return;
  try { await navigator.clipboard.writeText($('message').textContent); e.target.textContent = 'Copied'; }
  catch { e.target.textContent = 'Select the text to copy it'; }
});
$('newForm').addEventListener('submit', addComplaint);
$('newText').addEventListener('input', () => { if (!$('newError').hidden) setFormError(''); });
$('undo').addEventListener('click', () => { state.undo?.onUndo(); clearTimeout(state.undo?.timer); hideToast(); });
$('roleSelect').addEventListener('change', e => setUser(e.target.value));
$('verifyChain').addEventListener('click', verifyChain);
$('exportCsv').addEventListener('click', exportCsv);
{
  const t = document.createElement('button');
  t.className = 'btn btn-tertiary'; t.type = 'button'; t.id = 'tamper'; t.textContent = 'Simulate tampering';
  t.title = 'Demo: quietly edit one past entry, then verify the chain';
  t.addEventListener('click', toggleTamper);
  document.querySelector('.audit-actions').append(t);
}

// ---------- Start ----------
seedCases();
renderSources();
renderTables();
['chartAge', 'chartStop', 'chartVolume', 'chartBank', 'chartCode', 'chartChannel', 'chartResolve'].forEach(id => watch($(id)));
tick();
setInterval(() => {
  tick();
  if (state.running) return;
  if (state.view === 'overview') renderOverview();
  if (state.view === 'cases') { renderFilters(nowMs()); renderQueue(visibleCases(nowMs()), state.currentId, nowMs()); renderSlaBox(current(), nowMs()); }
  renderNav();
}, 30_000);
audit.settled().then(() => { selectView(location.hash === '#disputes' ? 'cases' : 'overview', { focus: false }); });
fetch('/api/health').then(r => r.json()).then(h => {
  state.aiAvailable = Boolean(h.ai);
  $('aiPill').classList.toggle('on', state.aiAvailable);
  $('aiText').textContent = state.aiAvailable ? 'Claude agent online' : 'Rule engine only';
  if (!state.running && state.view === 'cases') renderActionbar();
}).catch(() => {
  $('aiText').textContent = 'Rule engine only';
});
