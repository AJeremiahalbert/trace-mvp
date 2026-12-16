# Trace

**An AI agent that investigates "debited but not credited" bank transfer disputes.**

A customer complains in plain English: *"I sent 50k to my landlord on Monday, I was debited but he never got it."* Trace reads the complaint, searches the sending bank's ledger, follows the transfer through the NIBSS switch, checks the receiving bank and looks for reversals. It then shows where the money stopped, recommends the fix and drafts the reply to the customer. A staff member approves or escalates, and every decision goes into an audit log.

> This is a hackathon MVP. All customers, accounts and banks in it are made up.

## Features

**Operations console**
- **Overview** with the numbers a dispute desk manager watches: open disputes and the value at stake, disputes past the CBN 72-hour deadline, disputes due within 24 hours, overdue refunds with their penalty exposure, the approval queue and the share resolved on time.
- **Dispute queue** with filters (due within 24 hours, overdue, refund overdue, awaiting approval, closed), sorting, and search by case ID, customer, account, session ID or bank.
- **Deadline tracking for every case**: a live countdown to the 72-hour deadline, and a warning when a transfer that failed at NIBSS is still not reversed after 24 hours.
- **Analytics**: complaints per day, disputes by receiving bank, switch failures by NIBSS code, complaints by channel, and time to resolve. Every chart has a table view.

**Investigation**
- **Claude agent with tool use.** Claude decides which systems to check and calls four tools: sender ledger, NIBSS switch log, receiving bank, reversals.
- **Rule engine fallback.** The same investigation runs without AI, so the app works with no API key. It also triages every complaint the moment it arrives.
- **Evidence for every finding**: each check shows the exact query and the raw record it returned.
- **Money trail** from Kora Bank through NIBSS to the receiving bank, with the stage where the money stopped highlighted.

**Controls**
- **Maker-checker approval.** Refunds, and any decision on ₦1,000,000 or more, need a supervisor. The officer who prepared the case cannot approve it. Switch between the two demo users in the sidebar.
- **Tamper-evident audit trail.** Every action is appended with a SHA-256 hash of the entry before it. *Verify chain* rechecks every hash; *Simulate tampering* edits one past entry so you can watch verification catch it. Undo adds a new entry instead of deleting one. Export to CSV.

## Sample data

44 disputes (26 open, 18 closed) across 7 made-up banks, generated from a fixed seed in `public/data.js`, so everyone sees the same data. The demo clock starts at 23 Nov 2026, 14:00 WAT and then runs in real time. The four hand-written cases are below.

The deadlines come from public CBN rules: disputed or failed online transfers resolved within 72 hours (June 2020 revision), and failed instant transfers reversed within 24 hours, with reports of a ₦10,000 penalty per late reversal (2018 instant EFT regulation). The NIBSS response codes (91, 96, 97) are sample codes. A bank should confirm all of these against its own compliance team and NIBSS documentation.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
cp .env.example .env      # then paste your Anthropic API key into .env (optional)
npm run dev               # open http://localhost:3000
npm test                  # checks all sample disputes and the rules
```

Without `ANTHROPIC_API_KEY`, the AI toggle is turned off and Trace uses the rule engine.

## Deploy for free on Vercel

1. Push this folder to a GitHub repository.
2. Go to [vercel.com](https://vercel.com), sign in with GitHub, click **Add New → Project** and import the repo. You don't need to change any settings.
3. Under **Environment Variables**, add `ANTHROPIC_API_KEY` with your key from [console.anthropic.com](https://console.anthropic.com). Note that API usage is billed separately from a Claude Pro subscription.
4. Click **Deploy**. Vercel gives you a public link.

Vercel serves `public/` as the website and turns each file in `api/` into a serverless endpoint.

## How it works

```
public/
  index.html, styles.css   the console layout and design tokens (light and dark)
  app.js                   state, views, investigation flow, decisions
  view.js                  rendering helpers (no state)
  charts.js                hand-built SVG bar and line charts with tooltips and table views
  ops.js                   deadlines, approval limits and dashboard numbers (pure functions)
  audit.js                 hash-chained, append-only audit trail and CSV export
  engine.js                the agent's tools, the prompt and the rule engine (browser and server)
  data.js                  seeded sample data: ledger, NIBSS log, receiving banks, disputes
api/
  investigate.js           POST: runs the Claude agent loop with the tools
  health.js                GET: is the AI agent configured?
lib/rate-limit.js          per-IP rate limit for the agent endpoint
vercel.json                security headers (the local server applies the same ones)
server.js                  local dev server (Vercel doesn't use it)
test/engine.test.js        tests: all sample disputes, deadlines, approvals, audit chain, agent loop, API
```

The agent loop in `api/investigate.js` sends the complaint and tool definitions to Claude. Each time Claude asks for a tool, it runs that tool against the data and returns the result, until Claude replies with a JSON finding. The server checks the recommended action against an allowed list before the page shows it.

## Design

A calm, dense back-office console: an ink-green sidebar, a warm paper work area, one deep green for actions, and status colours only for deadlines and failures, always paired with an icon and a word. IDs, accounts and session numbers are set in a monospace so they line up. There is one primary action at a time (Run investigation, then Submit for approval or Approve and close, then Open next dispute). Decisions can be undone from a toast for six seconds instead of an "Are you sure?" pop-up. There is a separate dark theme, the layout works down to phone width, charts are keyboard-readable and have table views, and motion respects reduced-motion settings.

## Security

- The API key is only read from environment variables. `.env` is git-ignored.
- `/api/investigate` validates input (text up to 2,000 characters, 10-digit account), allows 10 requests per minute per IP, and accepts only known actions back from the model.
- Everything rendered from data or the model is escaped. Security headers (CSP, frame blocking, nosniff) are set in `vercel.json`.

## The four sample cases

| Case | Customer | What happened | Trace's answer |
|---|---|---|---|
| TRC-1042 | Tolu Adebayo | NIBSS delivered it, receiving bank failed to post the credit | Request the credit from the receiving bank |
| TRC-1043 | Ibrahim Musa | Failed at NIBSS (code 91), never reversed | Reverse to the customer |
| TRC-1044 | Grace Eze | Delivered and credited | Send proof of credit |
| TRC-1045 | Femi Johnson | Failed at NIBSS, already reversed | Tell the customer it was refunded |

## Road to production

- Replace the sample data in `engine.js` with real connectors: the bank's core banking system, NIBSS APIs and partner banks.
- Add real staff sign-in (SSO) and a database for cases and the audit log; anchor the audit hash chain somewhere outside the app.
- Use a shared store for rate limiting, and redact personal data before it is sent to the model.
- Map actions to the bank's actual reversal and credit-request workflows, with a human approving every money movement.
