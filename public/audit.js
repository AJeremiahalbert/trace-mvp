// Tamper-evident audit trail. Each entry stores the SHA-256 hash of the entry before it,
// so editing or deleting any past entry breaks every hash after it. Entries are only ever appended.

const ZERO = '0'.repeat(64);

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The exact fields that are hashed, in a fixed order.
export const canonical = e => JSON.stringify([e.seq, e.time, e.actor, e.role, e.caseId, e.event, e.detail, e.prev]);

export function createAuditLog() {
  const entries = [];
  let queue = Promise.resolve();

  // Appends run one after another, so the chain order always matches the call order.
  function append(fields) {
    queue = queue.then(async () => {
      const prev = entries.length ? entries[entries.length - 1].hash : ZERO;
      const entry = { seq: entries.length + 1, detail: '', ...fields, prev };
      entry.hash = await sha256(canonical(entry));
      entries.push(entry);
      return entry;
    });
    return queue;
  }

  async function verify() {
    await queue;
    let prev = ZERO;
    for (const e of entries) {
      if (e.prev !== prev) return { ok: false, count: entries.length, brokenAt: e.seq };
      if (await sha256(canonical(e)) !== e.hash) return { ok: false, count: entries.length, brokenAt: e.seq };
      prev = e.hash;
    }
    return { ok: true, count: entries.length };
  }

  return { entries, append, verify, settled: () => queue };
}

export function toCsv(entries) {
  const cols = ['seq', 'time', 'actor', 'role', 'caseId', 'event', 'detail', 'prev', 'hash'];
  const cell = v => {
    const s = String(v ?? '');
    // Quote every cell, and neutralise spreadsheet formulas.
    return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
  };
  return [cols.join(','), ...entries.map(e => cols.map(c => cell(e[c])).join(','))].join('\r\n');
}
