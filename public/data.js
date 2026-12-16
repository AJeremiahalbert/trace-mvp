// Sample data for the Trace console. Every person, account and bank here is made up.
// The four hand-written cases (TRC-1042 to TRC-1045) come first; the rest are generated
// from a fixed seed, so every visitor and every test sees exactly the same data.

// The demo clock. Trace pretends it is this moment in Lagos (WAT, UTC+1) when the page opens.
export const TODAY = '2026-11-23';
export const DEMO_NOW = '2026-11-23 14:00:00';

// ---------- Time helpers (all times are Lagos local strings "YYYY-MM-DD HH:MM:SS") ----------
const WAT = 3600_000;
export const toMs = s => Date.parse(String(s).replace(' ', 'T') + '+01:00');
export function fromMs(ms) {
  const d = new Date(ms + WAT);
  const p = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
const HOUR = 3600_000;
const NOW_MS = toMs(DEMO_NOW);

// ---------- Hand-written records ----------
const BASE_SENDER = [
  { ref: 'KB-88120', account: '0123456781', name: 'Tolu Adebayo', type: 'DEBIT', amount: 50000, time: '2026-11-16 09:14:02', beneficiary: '2045551203', bank: 'Meridian Bank', session: '000013261116091402558810234411', narration: 'Rent Nov' },
  { ref: 'KB-88131', account: '0123456781', name: 'Tolu Adebayo', type: 'DEBIT', amount: 2500, time: '2026-11-16 12:40:11', beneficiary: '3011220091', bank: 'Palm MFB', session: '000013261116124011558810299102', narration: 'Lunch' },
  { ref: 'KB-88457', account: '0123459902', name: 'Ibrahim Musa', type: 'DEBIT', amount: 120000, time: '2026-11-18 14:02:37', beneficiary: '3011223344', bank: 'Palm MFB', session: '000013261118140237558810377120', narration: 'Stock payment' },
  { ref: 'KB-88460', account: '0123459902', name: 'Ibrahim Musa', type: 'DEBIT', amount: 6000, time: '2026-11-18 16:20:05', beneficiary: '2045559012', bank: 'Meridian Bank', session: '000013261118162005558810377199', narration: 'Fuel' },
  { ref: 'KB-88702', account: '0123467715', name: 'Grace Eze', type: 'DEBIT', amount: 15500, time: '2026-11-20 19:45:03', beneficiary: '4099887766', bank: 'Harbour Bank', session: '000013261120194503558810455015', narration: 'Hair' },
  { ref: 'KB-88851', account: '0123471120', name: 'Femi Johnson', type: 'DEBIT', amount: 25000, time: '2026-11-21 11:30:44', beneficiary: '2045553310', bank: 'Meridian Bank', session: '000013261121113044558810521025', narration: 'Contribution' },
  { ref: 'KB-88852', account: '0123471120', name: 'Femi Johnson', type: 'REVERSAL', amount: 25000, time: '2026-11-21 11:31:20', beneficiary: '2045553310', bank: 'Meridian Bank', session: '000013261121113044558810521025', narration: 'RVSL failed NIP' }
];

const BASE_NIBSS = [
  { session: '000013261116091402558810234411', from: 'Kora Bank', to: 'Meridian Bank', beneficiary: '2045551203', amount: 50000, time: '2026-11-16 09:14:03', code: '00', desc: 'Approved' },
  { session: '000013261116124011558810299102', from: 'Kora Bank', to: 'Palm MFB', beneficiary: '3011220091', amount: 2500, time: '2026-11-16 12:40:12', code: '00', desc: 'Approved' },
  { session: '000013261118140237558810377120', from: 'Kora Bank', to: 'Palm MFB', beneficiary: '3011223344', amount: 120000, time: '2026-11-18 14:02:39', code: '91', desc: 'Beneficiary bank not available' },
  { session: '000013261118162005558810377199', from: 'Kora Bank', to: 'Meridian Bank', beneficiary: '2045559012', amount: 6000, time: '2026-11-18 16:20:06', code: '00', desc: 'Approved' },
  { session: '000013261120194503558810455015', from: 'Kora Bank', to: 'Harbour Bank', beneficiary: '4099887766', amount: 15500, time: '2026-11-20 19:45:04', code: '00', desc: 'Approved' },
  { session: '000013261121113044558810521025', from: 'Kora Bank', to: 'Meridian Bank', beneficiary: '2045553310', amount: 25000, time: '2026-11-21 11:30:46', code: '91', desc: 'Beneficiary bank not available' }
];

const BASE_RECV = [
  { bank: 'Meridian Bank', account: '2045551203', name: 'Chinedu Okafor', amount: 50000, time: '2026-11-16 09:14:03', session: '000013261116091402558810234411', status: 'FAILED', note: 'Core banking timeout, credit not posted' },
  { bank: 'Palm MFB', account: '3011220091', name: 'Mama Put Kitchen', amount: 2500, time: '2026-11-16 12:40:12', session: '000013261116124011558810299102', status: 'POSTED', note: '' },
  { bank: 'Meridian Bank', account: '2045559012', name: 'Total Fuel Stn', amount: 6000, time: '2026-11-18 16:20:07', session: '000013261118162005558810377199', status: 'POSTED', note: '' },
  { bank: 'Harbour Bank', account: '4099887766', name: 'Ada Beauty Place', amount: 15500, time: '2026-11-20 19:45:08', session: '000013261120194503558810455015', status: 'POSTED', note: '' }
];

const BASE_CASES = [
  { id: 'TRC-1042', name: 'Tolu Adebayo', account: '0123456781', channel: 'WhatsApp', received: '2026-11-23 08:10:00', text: 'Good morning. I sent 50k to my landlord Chinedu last Monday morning. My account was debited but he says he never got the money. Please help, I still owe rent.', expect: 'request_credit' },
  { id: 'TRC-1043', name: 'Ibrahim Musa', account: '0123459902', channel: 'Branch', received: '2026-11-23 09:32:00', text: 'I transferred N120,000 to my supplier at Palm MFB on Tuesday afternoon. It left my account and it is not with him. Nobody has reversed it.', expect: 'reverse_to_customer' },
  { id: 'TRC-1044', name: 'Grace Eze', account: '0123467715', channel: 'App', received: '2026-11-23 10:05:00', text: 'Paid ₦15,500 to my hairdresser on Friday evening, she says it did not come. I want my money back.', expect: 'send_proof_of_credit' },
  { id: 'TRC-1045', name: 'Femi Johnson', account: '0123471120', channel: 'Call centre', received: '2026-11-23 11:47:00', text: 'My 25,000 naira transfer on Saturday failed. Where is my money?', expect: 'already_reversed' }
];

// ---------- Generator ----------
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const BANKS = ['Meridian Bank', 'Palm MFB', 'Harbour Bank', 'Crestline Bank', 'Savannah MFB', 'Northgate Bank', 'Lagoon Digital Bank'];
const BANK_WEIGHTS = [22, 18, 14, 14, 12, 12, 8];
const BANK_PREFIX = { 'Meridian Bank': '20', 'Palm MFB': '30', 'Harbour Bank': '40', 'Crestline Bank': '22', 'Savannah MFB': '31', 'Northgate Bank': '24', 'Lagoon Digital Bank': '50' };

// Sample NIP-style response codes used in this demo. Map them to your NIBSS documentation before real use.
export const SWITCH_FAILURES = [
  { code: '91', desc: 'Beneficiary bank not available' },
  { code: '96', desc: 'System malfunction' },
  { code: '97', desc: 'Timeout waiting for response from destination' }
];

const CREDIT_FAILURES = [
  'Core banking timeout, credit not posted',
  'Credit held in suspense account, beneficiary account restricted',
  'Posting queue failure during end-of-day',
  'Duplicate session check rejected the credit'
];

const FIRST = ['Adaeze', 'Chukwuemeka', 'Bisi', 'Yusuf', 'Ngozi', 'Kunle', 'Halima', 'Obinna', 'Funmilayo', 'Emeka', 'Zainab', 'Segun', 'Amaka', 'Tunde', 'Hauwa', 'Ifeoma', 'Damilola', 'Sani', 'Chiamaka', 'Olumide', 'Blessing', 'Musa', 'Temitope', 'Uche', 'Aisha', 'Gbenga', 'Nneka', 'Abdullahi', 'Kemi', 'Ikenna', 'Rukayat', 'Victor', 'Esther', 'Ahmed', 'Joy', 'Babatunde', 'Lami', 'Chidi', 'Folake', 'Usman'];
const LAST = ['Okonkwo', 'Bello', 'Adeyemi', 'Nwosu', 'Abubakar', 'Olawale', 'Eze', 'Ibrahim', 'Okeke', 'Afolabi', 'Danjuma', 'Ogunleye', 'Chukwu', 'Yakubu', 'Balogun', 'Obi', 'Lawal', 'Nnamdi', 'Salami', 'Onyeka', 'Akande', 'Garba', 'Ojo', 'Umeh', 'Shittu'];
const PAYEES = [
  ['my landlord', 'Rent'], ['my supplier', 'Stock payment'], ['my sister', 'Upkeep'], ['my mechanic', 'Car repair'],
  ['my tailor', 'Aso-ebi'], ['the school', 'School fees'], ['my brother', 'Support'], ['a vendor', 'Goods'],
  ['my mother', 'Upkeep'], ['the hospital', 'Bill'], ['my contractor', 'Materials'], ['my caterer', 'Party']
];
const PAYEE_NAMES = ['Chinonso Ventures', 'Mrs Folake Ade', 'Bright Stars Academy', 'Alhaji Garba & Sons', 'Kelechi Autos', 'Iya Basira Stores', 'Divine Grace Clinic', 'Tobi Properties', 'Ezinne Fabrics', 'Mustapha Builders', 'Royal Taste Catering', 'Adamu Okoro'];
const CHANNELS = ['App', 'WhatsApp', 'Call centre', 'Branch', 'Email', 'Social media'];
const CHANNEL_WEIGHTS = [30, 26, 20, 12, 7, 5];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Scenario → what Trace should conclude. Weights roughly follow what a dispute desk sees.
const SCENARIOS = [
  ['request_credit', 30], ['reverse_to_customer', 24], ['send_proof_of_credit', 20],
  ['already_reversed', 12], ['escalate_nomatch', 8], ['escalate_noaccount', 6]
];

function makeGenerator(seed) {
  const r = mulberry32(seed);
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const weighted = (items, weights) => {
    const total = weights.reduce((a, b) => a + b, 0);
    let x = r() * total;
    for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x < 0) return items[i]; }
    return items[items.length - 1];
  };
  const digits = n => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
  return { r, pick, weighted, digits };
}

function amountFor(r) {
  // Mostly everyday amounts, a long tail of large business payments.
  const x = r();
  let v;
  if (x < 0.45) v = 3000 + r() * 47000;
  else if (x < 0.8) v = 50000 + r() * 250000;
  else if (x < 0.95) v = 300000 + r() * 1200000;
  else v = 1500000 + r() * 3500000;
  const step = v < 50000 ? 500 : v < 1000000 ? 5000 : 50000;
  return Math.round(v / step) * step;
}

function sayAmount(amount, r) {
  const style = r();
  if (amount % 1000 === 0 && amount < 1000000 && style < 0.35) return `${amount / 1000}k`;
  if (style < 0.6) return `N${amount.toLocaleString('en-NG')}`;
  if (style < 0.85) return `₦${amount.toLocaleString('en-NG')}`;
  return `${amount.toLocaleString('en-NG')} naira`;
}

function sayDay(txMs, receivedMs) {
  const days = Math.floor((toMs(fromMs(receivedMs).slice(0, 10) + ' 00:00:00') - toMs(fromMs(txMs).slice(0, 10) + ' 00:00:00')) / (24 * HOUR));
  const hour = Number(fromMs(txMs).slice(11, 13));
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  if (days === 0) return `this ${part}`;
  if (days === 1) return `yesterday ${part}`;
  return `on ${DAYS[new Date(txMs + WAT).getUTCDay()]} ${part}`;
}

const TEMPLATES = [
  (a, p, b, d) => `I sent ${a} to ${p} at ${b} ${d}. I was debited but the money has not reached them. Please help me check.`,
  (a, p, b, d) => `Good day. I transferred ${a} to ${p} ${d} and it left my account, but ${b} says nothing came in. Kindly resolve.`,
  (a, p, b, d) => `${a} transfer to ${p} ${d}. Debited, not received. This is urgent, I need it sorted today.`,
  (a, p, b, d) => `Please my transfer of ${a} ${d} to ${p} (${b}) is not showing on their side. Either reverse it or credit them.`,
  (a, p, b, d) => `Hello, I did a transfer of ${a} ${d}. The app said failed but my balance went down. Where is my money?`,
  (a, p, b, d) => `My ${a} payment to ${p} ${d} has not dropped. My account was debited. I want to know what happened.`
];

function generate() {
  const g = makeGenerator(2611);
  const { r, pick, weighted, digits } = g;
  const sender = [], nibss = [], recv = [], cases = [];
  const usedNames = new Set(BASE_CASES.map(c => c.name));
  const usedAccounts = new Set(BASE_SENDER.map(s => s.account));
  let ref = 88900;

  function person() {
    let name;
    do { name = `${pick(FIRST)} ${pick(LAST)}`; } while (usedNames.has(name));
    usedNames.add(name);
    let account;
    do { account = '01' + digits(8); } while (usedAccounts.has(account));
    usedAccounts.add(account);
    return { name, account };
  }

  function session(ms) {
    return '000013' + fromMs(ms).replace(/[-: ]/g, '').slice(2, 14) + '5588' + digits(8);
  }

  function addTransfer({ who, ms, amount, bank, payee, narration, outcome, failure, creditNote }) {
    const s = session(ms);
    const beneficiary = BANK_PREFIX[bank] + digits(8);
    const d = { ref: 'KB-' + ref++, account: who.account, name: who.name, type: 'DEBIT', amount, time: fromMs(ms), beneficiary, bank, session: s, narration };
    sender.push(d);
    const swMs = ms + 1000 + Math.floor(r() * 3000);
    if (outcome === 'switch_fail') {
      nibss.push({ session: s, from: 'Kora Bank', to: bank, beneficiary, amount, time: fromMs(swMs), code: failure.code, desc: failure.desc });
    } else {
      nibss.push({ session: s, from: 'Kora Bank', to: bank, beneficiary, amount, time: fromMs(swMs), code: '00', desc: 'Approved' });
      recv.push({ bank, account: beneficiary, name: payee, amount, time: fromMs(swMs + 1000 + Math.floor(r() * 4000)), session: s, status: outcome === 'credit_fail' ? 'FAILED' : 'POSTED', note: outcome === 'credit_fail' ? creditNote : '' });
    }
    return d;
  }

  function oneCase({ id, receivedMs, closed }) {
    const scenario = weighted(SCENARIOS.map(s => s[0]), SCENARIOS.map(s => s[1]));
    const who = person();
    const bank = weighted(BANKS, BANK_WEIGHTS);
    const [payeePhrase, narration] = pick(PAYEES);
    const payee = pick(PAYEE_NAMES);
    const amount = amountFor(r);
    const txMs = receivedMs - (2 + Math.floor(r() * 70)) * HOUR - Math.floor(r() * 3600) * 1000;
    const channel = weighted(CHANNELS, CHANNEL_WEIGHTS);

    // Everyday background transfers on the same account (delivered and credited), so the agent has to pick the right one.
    const noise = Math.floor(r() * 3);
    if (scenario !== 'escalate_nomatch') {
      for (let i = 0; i < noise; i++) {
        let other = amountFor(r);
        if (other === amount) other += 500;
        addTransfer({ who, ms: txMs - (5 + Math.floor(r() * 90)) * HOUR, amount: other, bank: weighted(BANKS, BANK_WEIGHTS), payee: pick(PAYEE_NAMES), narration: pick(PAYEES)[1], outcome: 'ok' });
      }
    }

    const failure = pick(SWITCH_FAILURES);
    if (scenario === 'request_credit') addTransfer({ who, ms: txMs, amount, bank, payee, narration, outcome: 'credit_fail', creditNote: pick(CREDIT_FAILURES) });
    if (scenario === 'send_proof_of_credit') addTransfer({ who, ms: txMs, amount, bank, payee, narration, outcome: 'ok' });
    if (scenario === 'reverse_to_customer' || scenario === 'already_reversed') {
      const d = addTransfer({ who, ms: txMs, amount, bank, payee, narration, outcome: 'switch_fail', failure });
      if (scenario === 'already_reversed') {
        sender.push({ ref: 'KB-' + ref++, account: who.account, name: who.name, type: 'REVERSAL', amount, time: fromMs(txMs + (1 + Math.floor(r() * 40)) * 60_000), beneficiary: d.beneficiary, bank, session: d.session, narration: 'RVSL failed NIP' });
      }
    }

    const a = sayAmount(amount, r);
    const text = pick(TEMPLATES)(a, payeePhrase, bank, sayDay(txMs, receivedMs));
    const noAccount = scenario === 'escalate_noaccount';
    const expect = scenario.startsWith('escalate') ? 'escalate' : scenario;
    const c = {
      id, name: noAccount ? 'Walk-in customer' : who.name, account: noAccount ? '' : who.account,
      channel: noAccount ? 'Branch' : channel, received: fromMs(receivedMs), text, expect
    };
    if (closed) c.closedHours = closed;
    return c;
  }

  // Open cases: received over the last ~3.5 days, so some are close to (or past) the 72-hour deadline.
  for (let i = 0; i < 22; i++) {
    const receivedMs = NOW_MS - Math.floor((0.4 + r() * 82) * HOUR);
    cases.push(oneCase({ id: 'TRC-' + (1046 + i), receivedMs }));
  }
  // Closed history: received 3 to 14 days ago, resolved after a realistic number of hours.
  for (let i = 0; i < 18; i++) {
    const receivedMs = NOW_MS - Math.floor((76 + r() * 260) * HOUR);
    const hours = r() < 0.86 ? 1 + r() * 60 : 73 + r() * 40;      // most inside 72 hours, a few late
    cases.push(oneCase({ id: 'TRC-' + (1020 + i), receivedMs, closed: Math.round(hours * 10) / 10 }));
  }
  return { sender, nibss, recv, cases };
}

const GEN = generate();

const byTime = (a, b) => a.time.localeCompare(b.time);
export const SENDER = [...BASE_SENDER, ...GEN.sender].sort(byTime);
export const NIBSS = [...BASE_NIBSS, ...GEN.nibss].sort(byTime);
export const RECV = [...BASE_RECV, ...GEN.recv].sort(byTime);

// All cases: open ones first (newest first), then closed history.
export const ALL_CASES = [...BASE_CASES, ...GEN.cases];
export const SAMPLE_CASES = ALL_CASES.filter(c => !c.closedHours).sort((a, b) => b.received.localeCompare(a.received));
export const CLOSED_CASES = ALL_CASES.filter(c => c.closedHours);
export const HAND_WRITTEN_IDS = BASE_CASES.map(c => c.id);

// Staff in the demo. Approval rules use the role.
export const STAFF = {
  officer: { name: 'Adaeze Okafor', role: 'Dispute officer' },
  supervisor: { name: 'Babatunde Lawal', role: 'Supervisor' }
};
