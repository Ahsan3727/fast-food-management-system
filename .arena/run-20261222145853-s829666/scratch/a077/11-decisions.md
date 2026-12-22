---

## 11. Decisions for the owner

Each decision trades user experience against security or cost. The recommendation is what this plan assumes; changing it changes only the named package. All prices are **estimates to confirm with the provider**.

### 11.1 Customer verification (affects P1-01)

| Option | What the customer does | Cost (est.) | UX | Security |
|---|---|---|---|---|
| **A. Device trust + OTP on a new device (recommended)** | First order: name + phone. Returning customer on the same phone: nothing. New phone/browser: a 6-digit code once, trusted 90 days. | SMS: ~PKR 2–6 per message; WhatsApp usually cheaper. At 1,000 orders/month with 40% new devices: ~400 codes ≈ **PKR 800–2,400/month** | Low friction; occasional code | Closes account takeover by phone number |
| B. OTP on every sign-in | Enter a code every time | ~1,000+ codes ≈ **PKR 2,500–6,000/month** | Highest friction | Highest |
| C. Customer PIN (4–6 digits) | Set a PIN on the first order, enter it later | **PKR 0** | Medium (PIN forgotten often) | Good, but needs a reset path that falls back to SMS |
| D. Device trust only (no OTP) | Nothing extra | **PKR 0** | Best | Weak: clearing storage or a new device has no proof |

**Recommendation: A.** It gives the security outcome of B at a fraction of the cost and friction. If no SMS/WhatsApp provider is configured, the system falls back to D plus the scoped guest token (still much better than today's phone-only full access), and the admin UI shows a warning.

### 11.2 Hosting provider and region (affects P1-08)

| Option | Components | Monthly cost (est.) | Latency from Chiniot |
|---|---|---|---|
| **A. Render Singapore (recommended for Phase 1)** | Render Starter API + Atlas M10 Singapore + Upstash Redis Singapore | **~$74**: $7 + $57 + $10 | 120–180 ms RTT per call |
| B. Fly.io Mumbai + Atlas Mumbai + Redis Mumbai | Fly `bom` shared-cpu-1x + Atlas M10 Mumbai + Upstash Mumbai | **~$67–77**: $5–10 + $57 + $10 | 40–80 ms RTT per call |
| C. Render free (today) | Free API + free Redis | $0 | 120–180 ms + cold starts |

**Recommendation: A now, B only if the measured on-device p95 misses the 500 ms budget.** B saves ~80–100 ms per API call (roughly 0.3–0.5 s across checkout) but adds a migration window and a new platform to learn. The review's own model puts the biggest latency lever on the region; measuring first avoids paying migration risk for an unproven gain. The Atlas M10 tier is required for backups either way (§11.3).

### 11.3 Database and Redis tiers (affects P1-08, P1-09, P2-03)

| Service | Option | Cost (est.) | Why |
|---|---|---|---|
| MongoDB Atlas | **M10+ (recommended)** | ~$57/month | Continuous backups/PITR and Atlas Search; the rider ledger and orders are the business |
| | M0 free | $0 | 512 MB, no PITR, limited search; acceptable only for staging |
| Redis | **Upstash paid or Render Redis (recommended)** | ~$10/month | Cache, queue, socket adapter, rate limits, presence; a free tier can throttle or lose the queue |
| | Free tier | $0 | The dispatch worker was tuned for Upstash's free 500k req/day (PF-11) |

### 11.4 Map tiles (affects P3-04)

| Option | Cost (est.) | Notes |
|---|---|---|
| Public OSM tiles (today) | $0 | Best-effort, can be blocked; not for commercial load |
| **MapTiler / Stadia / Thunderforest (recommended)** | Free tier ~100k–200k tiles/month, paid from ~$25–50/month | A URL + key change; check offline-cache terms for riders |
| Self-hosted OSM | A server + storage (~$10–30/month) | Full control, more ops |

### 11.5 SMS/OTP provider

- **Twilio** (already coded): international, reliable, priciest per message.
- **A local Pakistani aggregator** (e.g. a licensed SMS gateway): usually much cheaper for local numbers, but a different integration.
- **WhatsApp Business API**: often cheapest per conversation, needs a business account and template approval.

**Recommendation:** keep the existing Twilio/webhook abstraction; start with whichever provider gives the cheapest reliable local delivery, and measure delivery rate per carrier. The code already supports an SMS webhook, so switching is configuration plus a small adapter.

### 11.6 One-time accounts and legal

| Item | Cost (est.) | Owner action |
|---|---|---|
| Google Play Console | $25 one-time | Create account |
| Firebase project | $0 (free tier) | Create project, send `google-services.json` to the dev |
| Domain name | ~$10–15/year | Buy/renew |
| Business email | ~$0–6/month | Optional |
| Privacy policy + terms + refund policy | Lawyer: PKR 15,000–50,000 once (est.); templates: free but risky | Decide |
| Penetration test (if required for 10/10 security evidence) | $500–2,000 (est.) | Optional; an ASVS L2 self-assessment is the fallback |

### 11.7 Online payments timing

The business rule forbids adding online payments now. When the owner wants them, P3-01 adds them behind a provider abstraction without touching COD. Decision needed then, not now: Easypaisa/JazzCash merchant account, card acquirer, fee per transaction. **Recommendation: keep COD until the pilot shows demand, then start with Easypaisa/JazzCash sandbox.**

### 11.8 What I would do first, if the budget is tight

1. P0-01 (rotate secrets) — cannot be deferred.
2. P1-08 + P1-09 + P1-10 (hosting, backups, monitoring) — the operations floor.
3. P1-02, P1-04, P1-05, P1-07 (cheap contract fixes that customers feel).
4. P1-03 + P1-19 (money atomicity with tests).
5. P1-01 + P1-13 (identity and auth lifecycle).
6. P1-14, P1-15, P1-16, P1-17, P1-20, P1-21 (the daily customer/rider experience).
