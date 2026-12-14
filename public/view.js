// Rendering helpers for the Trace console. No state lives here.
import { SENDER, NIBSS, RECV, BANKS, naira, fromMs } from './engine.js';
import { sla, stageOf, refundOverdue, needsApproval, fmtDuration, debitOf, isClosed, APPROVAL_LIMIT, LATE_REVERSAL_PENALTY, REVERSAL_HOURS } from './ops.js';

export const $ = id => document.getElementById(id);
export const formatSecs = s => (s < 0.1 ? 'under 0.1s' : s.toFixed(1) + 's');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtWhen(s) {
  const str = typeof s === 'number' ? fromMs(s) : String(s);
  return `${Number(str.slice(8, 10))} ${MONTHS[Number(str.slice(5, 7)) - 1]}, ${str.slice(11, 16)}`;
}

const svg = (d, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
export const ICON = {
  ok: svg('<path d="M5 10.5l3.2 3.2L15 7" />'),
  bad: svg('<path d="M6 6l8 8M14 6l-8 8" />'),
  idle: svg('<circle cx="10" cy="10" r="2.5" class="fill" />'),
  clock: svg('<circle cx="10" cy="10" r="7" /><path d="M10 6v4l2.5 2" />'),
  alert: svg('<path d="M10 3l8 14H2z" /><path d="M10 8v4M10 14.5v.5" />'),
  check: svg('<circle cx="10" cy="10" r="7" /><path d="M7 10.2l2 2 4-4.2" />'),
  lock: svg('<rect x="4.5" y="9" width="11" height="8" rx="1.5" /><path d="M7 9V6.5a3 3 0 016 0V9" />'),
  link: svg('<path d="M8 12l4-4M7 9l-2 2a2.8 2.8 0 004 4l2-2M13 11l2-2a2.8 2.8 0 00-4-4L9 7" />')
};

const LABEL = {
  search_sender_ledger: 'Kora Bank ledger',
  query_nibss: 'NIBSS NIP switch log',
  query_receiving_bank: 'Receiving bank credit status',
  check_reversals: 'Kora Bank reversal journal'
};
const HEADLINE = {
  switch: 'Stopped at the NIBSS switch',
  receiving_bank: 'Stopped at the receiving bank',
  none: 'Delivered. The money arrived',
  unknown: 'No matching transfer found'
};
export const ACTION_TEXT = {
  reverse_to_customer: f => `Reverse ${naira(f.amount)} to the customer`,
  request_credit: () => 'Request the credit from the receiving bank',
  send_proof_of_credit: () => 'Send proof of credit. No refund due',
  already_reversed: () => 'Tell the customer the refund has landed',
  escalate: () => 'Escalate to a human investigator'
};
export const actionText = f => (ACTION_TEXT[f?.action] || ACTION_TEXT.escalate)(f || {});
export const headlineOf = f => f.needs_account ? 'Account number needed' : f.action === 'already_reversed' ? 'Failed at the switch, already refunded' : (HEADLINE[f.stopped_at] || HEADLINE.unknown);

const initials = n => n.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

// ---------- Chips ----------
const SLA_ICON = { ok: ICON.clock, risk: ICON.clock, breached: ICON.alert, met: ICON.check, late: ICON.alert };
export const slaChip = s => `<span class="chip sla-${s.level}">${SLA_ICON[s.level]}${esc(s.label)}</span>`;
export const stageChip = f => { const s = stageOf(f); return `<span class="chip stage stage-${s.key}">${esc(s.label)}</span>`; };
export const statusChip = st => `<span class="chip status status-${esc(st.toLowerCase().replace(/\s+/g, '-'))}">${esc(st)}</span>`;

// ---------- KPI tiles ----------
// items: [{ label, value, sub, tone: 'crit'|'warn'|'good'|'', icon, goto, filter }]
export function renderKpis(el, items) {
  el.innerHTML = items.map(k => {
    const tag = k.goto ? 'button' : 'div';
    const attrs = k.goto ? ` type="button" data-goto="${esc(k.goto)}"${k.filter ? ` data-filter="${esc(k.filter)}"` : ''}` : '';
    return `<${tag} class="kpi ${k.tone ? 'tone-' + k.tone : ''}"${attrs}>
      <span class="kpi-label">${k.icon ? ICON[k.icon] : ''}${esc(k.label)}</span>
      <span class="kpi-value">${esc(k.value)}</span>
      <span class="kpi-sub">${esc(k.sub || '')}</span>
    </${tag}>`;
  }).join('');
}

// ---------- Queue ----------
export function renderQueue(list, currentId, now) {
  const el = $('queue');
  if (!list.length) { el.innerHTML = '<li class="queue-empty">No disputes match. Clear the search or choose another filter.</li>'; return; }
  el.innerHTML = list.map(c => {
    const f = c.result?.finding || c.triage?.finding;
    const amount = f?.amount ? naira(f.amount) : '—';
    const flag = refundOverdue(c, now) ? `<span class="flag" title="Refund overdue">${ICON.alert}<span class="sr">Refund overdue</span></span>` : '';
    const bank = debitOf(c)?.bank || '';
    return `<li><button type="button" class="queue-item" data-id="${esc(c.id)}" aria-current="${c.id === currentId}">
      <span class="q-row"><strong>${esc(c.name)}</strong><span class="q-amt">${esc(amount)}</span></span>
      <span class="q-row q-meta"><span class="mono">${esc(c.id)}</span><span>${esc(bank || c.channel)}</span><span>${esc(fmtWhen(c.received))}</span></span>
      <span class="q-row q-chips">${isClosed(c) || c.status === 'Pending approval' ? statusChip(c.status) : slaChip(sla(c, now))}${stageChip(f)}${flag}</span>
    </button></li>`;
  }).join('');
}

// ---------- Case header ----------
export function renderHead(c, now) {
  const overdue = refundOverdue(c, now);
  const banner = overdue ? `<div class="banner crit" role="note">${ICON.alert}<div><b>Refund overdue by ${esc(fmtDuration((overdue.hours - REVERSAL_HOURS) * 3600_000))}.</b> This transfer failed at NIBSS ${esc(overdue.hours)} hours ago and has not been reversed. CBN's instant-transfer rules expect a reversal within ${REVERSAL_HOURS} hours, and late reversals have been penalised at ${esc(naira(LATE_REVERSAL_PENALTY))} per transaction.</div></div>` : '';
  $('caseHead').innerHTML = `<div class="case-head">
    <p class="meta"><span class="mono">${esc(c.id)}</span><span>${esc(c.channel)}</span><span>Received ${esc(fmtWhen(c.received))}</span>${statusChip(c.status)}</p>
    <h2 id="caseTitle">${esc(c.name)}</h2>
    <blockquote class="complaint">${esc(c.text)}</blockquote>
    ${banner}
  </div>`;
}

// ---------- Side panels ----------
export function renderSlaBox(c, now) {
  const s = sla(c, now);
  const pct = isClosed(c) ? 100 : Math.max(0, Math.min(100, 100 - (s.left / (72 * 3600_000)) * 100));
  $('slaBox').innerHTML = `${slaChip(s)}
    <div class="meter ${s.level}" role="meter" aria-label="Share of the 72-hour deadline used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span></span></div>
    <dl class="kv compact"><div><dt>Due</dt><dd>${esc(fmtWhen(s.due))}</dd></div><div><dt>Rule</dt><dd>CBN: resolve within 72 hours</dd></div></dl>`;
  // Set through the CSSOM: the page's CSP blocks inline style attributes.
  $('slaBox').querySelector('.meter span').style.width = pct + '%';
}

export function renderCustomer(c) {
  const d = debitOf(c);
  const row = (k, v, mono) => v ? `<div><dt>${esc(k)}</dt><dd${mono ? ' class="mono"' : ''}>${esc(v)}</dd></div>` : '';
  $('custBox').innerHTML = row('Name', c.name) + row('Account', c.account || 'Not given', true) + row('Sent to', d ? `${d.bank}` : '') + row('Prepared by', c.preparedBy) + row('Approved by', c.approvedBy);
}

export function renderTimeline(entries) {
  $('timeline').innerHTML = entries.length ? entries.map(e => `<li><span class="t-dot" aria-hidden="true"></span><div><b>${esc(e.event)}</b><span>${esc(e.actor)} · ${esc(fmtWhen(e.time))}</span>${e.detail ? `<small>${esc(e.detail)}</small>` : ''}</div></li>`).join('') : '<li class="muted">Nothing yet.</li>';
}

// ---------- Money trail ----------
function setStop(id, state, text) {
  const el = $(id);
  el.className = 'stop' + (state === 'idle' ? '' : ' ' + state);
  el.querySelector('.icon').innerHTML = ICON[state];
  el.querySelector('.state').textContent = text;
}

export function trailFrom(steps) {
  const t = { send: ['idle', 'Not checked yet'], sw: ['idle', 'Not checked yet'], recv: ['idle', 'Not checked yet'] };
  for (const s of steps) {
    const r = Array.isArray(s.result) ? s.result[0] : null;
    if (s.name === 'search_sender_ledger') t.send = r ? ['ok', `Debited ${naira(r.amount)}`] : ['bad', 'No debit found'];
    if (s.name === 'query_nibss' && r) {
      t.sw = r.code === '00' ? ['ok', 'Code 00 · delivered'] : ['bad', `Code ${r.code} · ${r.desc}`];
      if (r.code !== '00') t.recv = ['idle', 'Never reached'];
    }
    if (s.name === 'query_receiving_bank') t.recv = r && r.status === 'POSTED' ? ['ok', `Credited · ${r.bank}`] : ['bad', r ? `Not credited · ${r.bank}` : 'No credit record'];
    if (s.name === 'check_reversals' && r) t.send = ['ok', 'Debited, then refunded'];
  }
  return t;
}

export function paintTrail(steps) {
  const t = trailFrom(steps);
  setStop('nSend', ...t.send);
  setStop('nSwitch', ...t.sw);
  setStop('nRecv', ...t.recv);
}

// ---------- Evidence steps ----------
function summarize(name, res) {
  if (!Array.isArray(res) || !res.length) return 'No matching record';
  const r = res[0];
  if (name === 'search_sender_ledger') return res.length > 1 ? `${res.length} debits found. Latest: ${r.ref}, ${naira(r.amount)} to ${r.bank}` : `${r.ref} · ${naira(r.amount)} to ${r.beneficiary} (${r.bank}) at ${r.time}`;
  if (name === 'query_nibss') return `Session ${r.session} · code ${r.code}, ${r.desc}`;
  if (name === 'query_receiving_bank') return `${r.bank} · ${r.status === 'POSTED' ? 'credit posted' : 'credit failed'}${r.note ? ` (${r.note})` : ''}`;
  return `${r.ref} · ${naira(r.amount)} returned at ${r.time}`;
}
const queryText = input => Object.entries(input || {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${v}`).join(', ');

export function stepItem(kind, text, animate = false) {
  const li = document.createElement('li');
  li.className = kind + (animate ? ' enter' : '');
  li.innerHTML = `${kind === 'pending' ? '<span class="spinner" aria-hidden="true"></span>' : '<span class="dot" aria-hidden="true"></span>'}<div class="s-body"><b>${esc(text)}</b></div>`;
  return li;
}

export function toolStep(s, i, animate = false) {
  const li = document.createElement('li');
  li.className = 'done' + (animate ? ' enter' : '');
  const found = Array.isArray(s.result) && s.result.length;
  li.innerHTML = `<span class="num-dot" aria-hidden="true">${i + 1}</span>
    <div class="s-body">
      <div class="s-top"><b>${esc(LABEL[s.name] || s.name)}</b><span class="chip ${found ? 'ev-found' : 'ev-none'}">${found ? `${s.result.length} record${s.result.length > 1 ? 's' : ''}` : 'No record'}</span></div>
      <span class="s-sum">${esc(summarize(s.name, s.result))}</span>
      <details><summary>View query and raw record</summary><code class="query">${esc(s.name)}(${esc(queryText(s.input))})</code><pre>${esc(JSON.stringify(s.result, null, 2))}</pre></details>
    </div>`;
  return li;
}

export function renderSteps(items) {
  const list = $('steps');
  list.replaceChildren(...items);
  if (!items.length) list.innerHTML = '<li class="empty">Run the investigation and Trace will record every system it checks here, with the raw records as evidence.</li>';
}

// ---------- Finding ----------
export function renderResult(c) {
  const box = $('result');
  const r = c.result;
  if (!r) { box.hidden = true; box.innerHTML = ''; return; }
  const f = r.finding;
  const fact = (label, value, cls = '') => value ? `<div><dt>${label}</dt><dd class="${cls}">${esc(value)}</dd></div>` : '';
  const approval = needsApproval(f) ? `<p class="approval-note">${ICON.lock}<span>${f.action === 'reverse_to_customer' ? 'Refunds need a supervisor\'s approval.' : `Decisions on ${esc(naira(APPROVAL_LIMIT))} or more need a supervisor's approval.`} The person who prepares the case cannot approve it.</span></p>` : '';
  box.hidden = false;
  box.innerHTML = `<div class="panel-head"><h3>Finding</h3><span class="chip mode">${esc(r.mode)}${r.model ? ' · ' + esc(r.model) : ''}</span></div>
    <p class="finding">${esc(headlineOf(f))}</p>
    <p class="diagnosis">${esc(f.diagnosis)}</p>
    <dl class="facts">
      ${fact('Recommended action', actionText(f), 'action')}
      ${fact('Amount', f.amount ? naira(f.amount) : '')}
      ${fact('Debit reference', f.debit_ref, 'mono')}
      ${fact('Beneficiary', f.beneficiary)}
      ${fact('NIBSS session ID', f.session_id, 'mono')}
    </dl>
    ${approval}
    <div class="message-head"><h4>Reply to the customer (draft)</h4><button class="btn btn-tertiary small" type="button" id="copy">Copy reply</button></div>
    <p class="message" id="message">${esc(f.customer_message)}</p>`;
}

// ---------- Overview pieces ----------
export function renderAttention(list, now) {
  $('attention').innerHTML = list.length ? `<ul class="attn">${list.map(c => {
    const f = c.triage?.finding;
    return `<li><button type="button" class="attn-item" data-open="${esc(c.id)}">
      <span class="a-main"><b>${esc(c.name)}</b><span class="mono muted">${esc(c.id)}</span></span>
      <span class="a-amt">${f?.amount ? esc(naira(f.amount)) : '—'}</span>
      <span class="a-chips">${slaChip(sla(c, now))}${stageChip(f)}</span>
    </button></li>`;
  }).join('')}</ul>` : '<p class="muted">Nothing is close to its deadline.</p>';
}

export function renderActivity(entries) {
  $('activity').innerHTML = entries.map(e => `<li><span class="av" aria-hidden="true">${esc(e.actor === 'Trace' ? '→' : e.actor.startsWith('Intake') ? '+' : initials(e.actor))}</span><div><b>${esc(e.event)}</b> <span class="mono">${esc(e.caseId)}</span><span class="muted">${esc(e.actor)} · ${esc(fmtWhen(e.time))}</span></div></li>`).join('');
}

// ---------- Approvals ----------
export function renderApprovals(list, user) {
  if (!list.length) {
    $('approvalsBody').innerHTML = '<div class="empty-state"><h2>Nothing waiting for approval</h2><p>When an officer submits a refund, or a decision on ₦1,000,000 or more, it appears here for a supervisor.</p></div>';
    return;
  }
  $('approvalsBody').innerHTML = `<div class="scroll" tabindex="0" role="region" aria-label="Waiting for approval"><table class="data">
    <thead><tr><th scope="col">Case</th><th scope="col">Customer</th><th scope="col" class="num">Amount</th><th scope="col">Recommended action</th><th scope="col">Prepared by</th><th scope="col">Submitted</th><th scope="col"><span class="sr">Open</span></th></tr></thead>
    <tbody>${list.map(c => `<tr><td class="mono">${esc(c.id)}</td><td>${esc(c.name)}</td><td class="num">${esc(naira(c.result.finding.amount || 0))}</td><td>${esc(actionText(c.result.finding))}</td><td>${esc(c.preparedBy)}</td><td>${esc(fmtWhen(c.submittedMs))}</td>
      <td><button class="btn ${user.role === 'Supervisor' && user.name !== c.preparedBy ? 'btn-primary' : 'btn-secondary'} small" type="button" data-open="${esc(c.id)}">${user.role === 'Supervisor' && user.name !== c.preparedBy ? 'Review' : 'View'}</button></td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- Data sources ----------
function table(title, cols, rows) {
  const head = cols.map(([label, , money]) => `<th${money ? ' class="num"' : ''} scope="col">${esc(label)}</th>`).join('');
  const body = rows.map(r => `<tr>${cols.map(([, key, money]) => `<td${money ? ' class="num"' : key === 'session' || key === 'ref' ? ' class="mono"' : ''}>${esc(money ? naira(r[key]) : r[key])}</td>`).join('')}</tr>`).join('');
  return `<section class="table-wrap"><h2>${esc(title)} <span class="muted">${rows.length} records</span></h2><div class="scroll" tabindex="0" role="region" aria-label="${esc(title)}"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></section>`;
}

export function renderSources() {
  const card = (name, sys, count, scope) => `<div class="source"><div class="s-head"><b>${esc(name)}</b><span class="chip ev-found">${ICON.link}Connected · sandbox</span></div><span class="muted">${esc(sys)}</span><dl class="kv compact"><div><dt>Records</dt><dd>${esc(count)}</dd></div><div><dt>Access</dt><dd>${esc(scope)}</dd></div></dl></div>`;
  $('sources').innerHTML =
    card('Kora Bank ledger', 'Core banking · debits', SENDER.filter(r => r.type === 'DEBIT').length, 'One account at a time') +
    card('NIBSS NIP switch', 'Instant transfer log', NIBSS.length, 'By session ID only') +
    card('Receiving banks', `${BANKS.length} partner banks`, RECV.length, 'By session ID only') +
    card('Reversal journal', 'Core banking · reversals', SENDER.filter(r => r.type === 'REVERSAL').length, 'By session ID only');
}

export function renderTables() {
  $('tables').innerHTML =
    table('Kora Bank ledger (sender)', [['Ref', 'ref'], ['Account', 'account'], ['Name', 'name'], ['Type', 'type'], ['Amount', 'amount', 1], ['Time', 'time'], ['To account', 'beneficiary'], ['To bank', 'bank'], ['Session ID', 'session']], [...SENDER].reverse()) +
    table('NIBSS switch log', [['Session ID', 'session'], ['From', 'from'], ['To', 'to'], ['Beneficiary', 'beneficiary'], ['Amount', 'amount', 1], ['Time', 'time'], ['Code', 'code'], ['Result', 'desc']], [...NIBSS].reverse()) +
    table('Receiving banks (credit postings)', [['Bank', 'bank'], ['Account', 'account'], ['Name', 'name'], ['Amount', 'amount', 1], ['Time', 'time'], ['Session ID', 'session'], ['Status', 'status'], ['Note', 'note']], [...RECV].reverse());
}

// ---------- Audit ----------
export function renderAudit(entries, brokenAt) {
  const rows = [...entries].reverse().map(e => `<tr class="${brokenAt && e.seq >= brokenAt ? 'broken' : ''}"><td class="num">${e.seq}</td><td class="num">${esc(fmtWhen(e.time))}</td><td class="mono">${esc(e.caseId)}</td><td>${esc(e.event)}</td><td class="wrap">${esc(e.detail)}</td><td>${esc(e.actor)}<span class="muted block">${esc(e.role)}</span></td><td class="mono hash" title="${esc(e.hash)}">${esc(e.hash.slice(0, 10))}…</td></tr>`).join('');
  $('auditBody').innerHTML = `<div class="scroll" tabindex="0" role="region" aria-label="Audit trail"><table class="data audit"><thead><tr><th scope="col" class="num">#</th><th scope="col" class="num">Time</th><th scope="col">Case</th><th scope="col">Event</th><th scope="col">Detail</th><th scope="col">By</th><th scope="col">Hash</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
