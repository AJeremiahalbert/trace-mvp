// Run with: npm test
import assert from 'node:assert/strict';
import { SAMPLE_CASES, ALL_CASES, CLOSED_CASES, HAND_WRITTEN_IDS, SENDER, ruleInvestigate, parseComplaint, parseFinding, toMs, fromMs } from '../public/engine.js';
import { sla, needsApproval, refundOverdue, metrics, fmtDuration, HOUR } from '../public/ops.js';
import { createAuditLog, toCsv } from '../public/audit.js';

const expected = {
  'TRC-1042': { action: 'request_credit', stopped_at: 'receiving_bank' },
  'TRC-1043': { action: 'reverse_to_customer', stopped_at: 'switch' },
  'TRC-1044': { action: 'send_proof_of_credit', stopped_at: 'none' },
  'TRC-1045': { action: 'already_reversed', stopped_at: 'switch' }
};

for (const id of HAND_WRITTEN_IDS) {
  const c = ALL_CASES.find(x => x.id === id);
  const { finding, steps } = ruleInvestigate(c);
  assert.equal(finding.action, expected[id].action, `${id} action`);
  assert.equal(finding.stopped_at, expected[id].stopped_at, `${id} stopped_at`);
  assert.ok(steps.length >= 2, `${id} used tools`);
  console.log(`ok  ${id}  ${finding.action}`);
}

// Every generated dispute leads Trace to the answer it was built for.
for (const c of ALL_CASES) assert.equal(ruleInvestigate(c).finding.action, c.expect, `${c.id} expected ${c.expect}`);
assert.ok(SAMPLE_CASES.length >= 25 && CLOSED_CASES.length >= 15, 'enough open and closed sample cases');
assert.equal(new Set(ALL_CASES.map(c => c.id)).size, ALL_CASES.length, 'case IDs are unique');
assert.equal(new Set(SENDER.map(r => r.ref)).size, SENDER.length, 'ledger refs are unique');
console.log(`ok  all ${ALL_CASES.length} sample disputes resolve as designed`);

// Time helpers round-trip in Lagos time.
assert.equal(fromMs(toMs('2026-11-23 14:00:00')), '2026-11-23 14:00:00');
assert.equal(fmtDuration(26 * HOUR + 5 * 60000), '1d 2h');
console.log('ok  time helpers');

// Deadlines: 72 hours from the complaint.
const now = toMs('2026-11-23 14:00:00');
assert.equal(sla({ received: '2026-11-23 08:10:00', status: 'Open' }, now).level, 'ok');
assert.equal(sla({ received: '2026-11-20 20:00:00', status: 'Open' }, now).level, 'risk');
assert.equal(sla({ received: '2026-11-20 10:00:00', status: 'Open' }, now).level, 'breached');
assert.equal(sla({ received: '2026-11-18 10:00:00', status: 'Resolved', closedMs: toMs('2026-11-19 10:00:00') }, now).level, 'met');
console.log('ok  deadline rules');

// Maker-checker: refunds and large amounts need a second person.
assert.equal(needsApproval({ action: 'reverse_to_customer', amount: 5000 }), true);
assert.equal(needsApproval({ action: 'request_credit', amount: 1000000 }), true);
assert.equal(needsApproval({ action: 'send_proof_of_credit', amount: 999999 }), false);
console.log('ok  approval rules');

// A switch failure older than 24 hours with no reversal is flagged.
const ibrahim = { ...ALL_CASES.find(c => c.id === 'TRC-1043'), status: 'Open' };
ibrahim.triage = ruleInvestigate(ibrahim);
assert.ok(refundOverdue(ibrahim, now), 'TRC-1043 refund is overdue');
const femi = { ...ALL_CASES.find(c => c.id === 'TRC-1045'), status: 'Open' };
femi.triage = ruleInvestigate(femi);
assert.equal(refundOverdue(femi, now), null, 'already refunded is not overdue');
const m = metrics([ibrahim, femi], now);
assert.equal(m.overdueRefunds, 1);
assert.equal(m.exposure, 10000);
console.log('ok  overdue refunds and penalty exposure');

// Audit trail: hash chain detects edits.
const log = createAuditLog();
await log.append({ time: 't1', actor: 'A', role: 'r', caseId: 'TRC-1', event: 'Investigated', detail: 'x' });
await log.append({ time: 't2', actor: 'B', role: 'r', caseId: 'TRC-1', event: 'Approved', detail: 'Reverse ₦5,000' });
await log.append({ time: 't3', actor: 'A', role: 'r', caseId: 'TRC-2', event: 'Closed', detail: 'y' });
assert.deepEqual(await log.verify(), { ok: true, count: 3 });
log.entries[1].detail = 'Reverse ₦9,500,000';
assert.deepEqual(await log.verify(), { ok: false, count: 3, brokenAt: 2 });
log.entries[1].detail = 'Reverse ₦5,000';
assert.equal((await log.verify()).ok, true);
assert.ok(toCsv([{ seq: 1, detail: '=HYPERLINK("x")', hash: 'h' }]).includes(`"'=HYPERLINK(""x"")"`), 'CSV neutralises formulas');
console.log('ok  tamper-evident audit trail');

assert.deepEqual(parseComplaint('sent 50k yesterday'), { acct: undefined, amt: 50000 });
assert.deepEqual(parseComplaint('N120,000 from 0123459902'), { acct: '0123459902', amt: 120000 });
assert.equal(parseComplaint('₦15,500 to my hairdresser').amt, 15500);
assert.equal(parseComplaint('my 25,000 naira transfer').amt, 25000);
console.log('ok  complaint parsing');

const unknown = ruleInvestigate({ name: 'X', account: '0199999999', text: 'I sent 10k' });
assert.equal(unknown.finding.action, 'escalate');
console.log('ok  unknown account escalates');

const noAcct = ruleInvestigate({ name: 'Walk-in customer', account: '', text: 'I sent 20k to my cousin and he didnt recieve it' });
assert.equal(noAcct.finding.action, 'escalate');
assert.equal(noAcct.steps.length, 0, 'no search without an account number');
const { TOOLS } = await import('../public/engine.js');
assert.deepEqual(TOOLS.search_sender_ledger({ amount: 25000 }), [], 'ledger search needs an account');
console.log('ok  no account means no search');

assert.equal(parseFinding('Here you go: {"action":"escalate","diagnosis":"x"}').action, 'escalate');
assert.throws(() => parseFinding('{"action":"delete_everything"}'));
console.log('ok  agent answer parsing');

// Agent loop with a fake Claude client (no API key needed).
const { runAgent } = await import('../api/investigate.js');
const script = [
  { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'search_sender_ledger', input: { account: '0123456781', amount: 50000 } }] },
  { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'query_nibss', input: { session_id: '000013261116091402558810234411' } }] },
  { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"found":true,"stopped_at":"receiving_bank","action":"request_credit","diagnosis":"d","customer_message":"m"}' }] }
];
let i = 0;
const fake = { messages: { create: async () => script[i++] } };
const out = await runAgent(ALL_CASES.find(c => c.id === 'TRC-1042'), fake);
assert.equal(out.steps.length, 2);
assert.equal(out.steps[1].result[0].code, '00');
assert.equal(out.finding.action, 'request_credit');
console.log('ok  agent loop with tools');
// Rate limiter
const { createLimiter } = await import('../lib/rate-limit.js');
const allow = createLimiter({ limit: 2, windowMs: 1000 });
assert.equal(allow('a', 0), true);
assert.equal(allow('a', 10), true);
assert.equal(allow('a', 20), false, 'third request in window is blocked');
assert.equal(allow('b', 20), true, 'other IPs are not affected');
assert.equal(allow('a', 1500), true, 'window resets');
console.log('ok  rate limiter');

// Handler input validation (no API call is made)
const { default: handler } = await import('../api/investigate.js');
const fakeRes = () => ({ code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
process.env.ANTHROPIC_API_KEY = 'test-key';
let r = fakeRes(); await handler({ method: 'GET', headers: {} }, r); assert.equal(r.code, 405);
r = fakeRes(); await handler({ method: 'POST', headers: {}, body: { case: { text: '' } } }, r); assert.equal(r.code, 400);
r = fakeRes(); await handler({ method: 'POST', headers: {}, body: { case: { text: 'x'.repeat(2001) } } }, r); assert.equal(r.code, 400);
r = fakeRes(); await handler({ method: 'POST', headers: {}, body: { case: { text: 'hello', account: '12ab' } } }, r); assert.equal(r.code, 400);
delete process.env.ANTHROPIC_API_KEY;
r = fakeRes(); await handler({ method: 'POST', headers: {}, body: { case: { text: 'hello' } } }, r); assert.equal(r.code, 503);
console.log('ok  API input validation');
console.log('All tests passed');
