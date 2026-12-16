// Trace engine: sample data, the agent's tools, and the rule-based fallback.
// Shared by the browser (public/app.js) and the server (api/investigate.js).
// The sample records live in data.js. All names, accounts and banks are made up.

import { TODAY, SENDER, NIBSS, RECV, SAMPLE_CASES } from './data.js';
export { TODAY, DEMO_NOW, SENDER, NIBSS, RECV, SAMPLE_CASES, CLOSED_CASES, ALL_CASES, HAND_WRITTEN_IDS, STAFF, BANKS, SWITCH_FAILURES, toMs, fromMs } from './data.js';

export const naira = n => '₦' + Number(n).toLocaleString('en-NG');

// ---------- Tools: the agent's view of each system ----------
export const TOOLS = {
  // An account number is required: Trace never searches across all customers.
  search_sender_ledger: ({ account, amount, date } = {}) => !/^\d{10}$/.test(String(account ?? '')) ? [] : SENDER.filter(r =>
    r.type === 'DEBIT' &&
    r.account === String(account) &&
    (!amount || r.amount === Number(amount)) &&
    (!date || r.time.startsWith(String(date)))),
  query_nibss: ({ session_id } = {}) => NIBSS.filter(r => r.session === String(session_id)),
  query_receiving_bank: ({ session_id } = {}) => RECV.filter(r => r.session === String(session_id)),
  check_reversals: ({ session_id } = {}) => SENDER.filter(r => r.type === 'REVERSAL' && r.session === String(session_id))
};

export function runTool(name, input) {
  const fn = TOOLS[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  return fn(input || {});
}

// Tool definitions in Anthropic Messages API format.
export const TOOL_DEFS = [
  { name: 'search_sender_ledger', description: "Search one customer's Kora Bank debits. account (10 digits) is required; optionally filter by amount (naira, number) and date (YYYY-MM-DD). Returns matching debits with their NIBSS session IDs.", input_schema: { type: 'object', properties: { account: { type: 'string' }, amount: { type: 'number' }, date: { type: 'string' } }, required: ['account'] } },
  { name: 'query_nibss', description: 'Look up a transfer on the NIBSS switch by session ID. code "00" means delivered to the receiving bank; any other code means it failed at the switch.', input_schema: { type: 'object', properties: { session_id: { type: 'string' } }, required: ['session_id'] } },
  { name: 'query_receiving_bank', description: 'Ask the receiving bank whether it credited the beneficiary for a session ID. status POSTED means credited; FAILED or no record means not credited.', input_schema: { type: 'object', properties: { session_id: { type: 'string' } }, required: ['session_id'] } },
  { name: 'check_reversals', description: 'Check whether Kora Bank already reversed a transfer back to the customer, by session ID.', input_schema: { type: 'object', properties: { session_id: { type: 'string' } }, required: ['session_id'] } }
];

export const ACTIONS = ['reverse_to_customer', 'request_credit', 'send_proof_of_credit', 'already_reversed', 'escalate'];

// ---------- AI prompt and answer parsing ----------
export function buildPrompt(c) {
  return `You are Trace, an AI agent that investigates "debited but not credited" transfer disputes for Kora Bank in Nigeria. Today is ${TODAY}.
If no account number is known, do not search: answer with action "escalate" and ask the customer for their account number.
Use the tools to: find the customer's debit (relative dates like "last Monday" are relative to today; 50k means 50000), look up its session on NIBSS, check the receiving bank if NIBSS delivered it, and check for reversals. Work only from tool results; never guess.
Customer: ${c.name || 'unknown'}. Account on file: ${c.account || 'unknown'}.
Complaint: """${c.text}"""
When finished, reply with ONLY one JSON object, no other text:
{"found":boolean,"debit_ref":string|null,"session_id":string|null,"amount":number|null,"beneficiary":string|null,"stopped_at":"switch"|"receiving_bank"|"none"|"unknown","reversed":boolean,"action":"reverse_to_customer"|"request_credit"|"send_proof_of_credit"|"already_reversed"|"escalate","diagnosis":"one or two plain sentences","customer_message":"short, warm, plain English message to the customer with the amount and the next step"}`;
}

export function parseFinding(text) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('No JSON in agent answer');
  const f = JSON.parse(m[0]);
  if (!ACTIONS.includes(f.action)) throw new Error('Unknown action in agent answer');
  return f;
}

// ---------- Rule engine (no AI needed) ----------
export function parseComplaint(text) {
  const acct = (String(text).match(/\b01\d{8}\b/) || [])[0];
  let amt = null, m;
  if ((m = text.match(/(?:₦|\bNGN\s?|\bN)\s?(\d[\d,]*(?:\.\d+)?)(\s?k\b)?/i))) amt = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
  else if ((m = text.match(/\b(\d+(?:\.\d+)?)\s?k\b/i))) amt = parseFloat(m[1]) * 1000;
  else if ((m = text.match(/(\d[\d,]*)\s*naira/i))) amt = parseFloat(m[1].replace(/,/g, ''));
  return { acct, amt };
}

export function decide({ d, sw, rc, rv, noAccount } = {}) {
  if (noAccount) return { found: false, needs_account: true, stopped_at: 'unknown', reversed: false, action: 'escalate', diagnosis: 'The complaint has no account number, so Trace did not search. It never looks through other customers\' records.', customer_message: 'Thank you for reaching out. To trace your transfer, please reply with the 10-digit account number you sent the money from, and the date of the transfer.' };
  if (!d) return { found: false, stopped_at: 'unknown', reversed: false, action: 'escalate', diagnosis: 'No matching debit on this account. A human investigator should confirm the details with the customer.', customer_message: 'Thank you for reaching out. We could not find this transfer on your account yet. An investigator will call you within 24 hours to confirm the details.' };
  const base = { found: true, debit_ref: d.ref, session_id: d.session, amount: d.amount, beneficiary: `${d.beneficiary} (${d.bank})` };
  const amt = naira(d.amount);
  if (sw && sw.code !== '00') {
    if (rv) return { ...base, stopped_at: 'switch', reversed: true, action: 'already_reversed', diagnosis: `NIBSS rejected the transfer (code ${sw.code}: ${sw.desc}). Kora Bank already reversed ${amt} at ${rv.time}.`, customer_message: `Hello, your ${amt} transfer on ${d.time.slice(0, 10)} did not go through, and the money was returned to your account at ${rv.time.slice(11, 16)} the same day (reference ${rv.ref}). Please check your balance. Sorry for the worry.` };
    return { ...base, stopped_at: 'switch', reversed: false, action: 'reverse_to_customer', diagnosis: `NIBSS rejected the transfer (code ${sw.code}: ${sw.desc}), so the money never left the switch. No reversal was ever posted to the customer.`, customer_message: `Hello, we found the problem. Your ${amt} transfer on ${d.time.slice(0, 10)} failed at the payment switch and was never delivered. We are returning ${amt} to your account now. You can safely try the transfer again.` };
  }
  if (rc && rc.status === 'POSTED') return { ...base, stopped_at: 'none', reversed: false, action: 'send_proof_of_credit', diagnosis: `The transfer went through. ${rc.bank} credited ${rc.name} with ${amt} at ${rc.time}.`, customer_message: `Hello, we traced your ${amt} transfer. It was delivered to ${rc.name} at ${rc.bank} on ${rc.time.slice(0, 16)}. Session ID: ${d.session}. Please share this with the recipient so their bank can confirm it.` };
  return { ...base, stopped_at: 'receiving_bank', reversed: false, action: 'request_credit', diagnosis: `NIBSS delivered the transfer, but ${d.bank} did not post the credit${rc && rc.note ? ' (' + rc.note.toLowerCase() + ')' : ''}. The money is sitting with the receiving bank.`, customer_message: `Hello, we found your ${amt}. It reached ${d.bank} but they did not credit the account. We have sent them a formal credit request with the transaction evidence. We will update you as soon as it lands, and we will chase it if it is not resolved within 24 hours.` };
}

export function ruleInvestigate(c) {
  const steps = [];
  const call = (name, input) => { const result = runTool(name, input); steps.push({ name, input, result }); return result; };
  const p = parseComplaint(c.text);
  const account = p.acct || c.account;
  if (!account) return { steps, finding: decide({ noAccount: true }) };
  let debits = call('search_sender_ledger', { account, amount: p.amt });
  if (!debits.length && p.amt) debits = call('search_sender_ledger', { account });
  if (!debits.length) return { steps, finding: decide({}) };
  const d = debits[debits.length - 1];
  const sw = call('query_nibss', { session_id: d.session })[0];
  const rc = sw && sw.code === '00' ? call('query_receiving_bank', { session_id: d.session })[0] : undefined;
  const rv = call('check_reversals', { session_id: d.session })[0];
  return { steps, finding: decide({ d, sw, rc, rv }) };
}
