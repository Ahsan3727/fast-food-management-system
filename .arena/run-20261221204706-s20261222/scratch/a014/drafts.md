# Working Scratch — Edge-Case Hunt, Constraints, and Three Drafts

## 1. Hard Constraints Box (Constraint-First Analysis)
- **Format**: One standalone Markdown document at `r0/a014.md` — readable without this conversation, using headings, tables, and bullets. No secrets or real credentials. No mention of arena/strategy/competitor ID.
- **Accuracy / Grounding**: Strictly grounded in the actual code (`apps/customer`, `apps/api`, `packages/utils`, `packages/shared-types`, `packages/ui`, `PROJECT.md`, `render.yaml`). No invented features or endpoints. Reconcile any discrepancies between `PROJECT.md` and live code explicitly in **Assumptions**.
- **Dual Audience Tension (Tightest Constraint)**:
  Must simultaneously feel vivid, concrete, and accessible **from a customer's point of view and imagination** ("as imagined by a customer", plain customer language for what they see/enter/choose/receive) **AND** be technically complete and bulletproof for an engineering/product reviewer (every screen, route, action, edge case, failure mode, backend rule, state transition, validation boundary, and real code gap/bug).
- **Edge-Case-First Strategy**: Every journey step and practical rule must proactively cover failure modes, boundary inputs, offline/sleep states, concurrency/idempotency, and real code inconsistencies rather than describing only the "happy path".

---

## 2. Edge-Case & Failure-Mode Inventory (Code-Verified)
1. **Menu & Discovery**:
   - Home "Menu Favourites" takes `menuItems.slice(0, 10)` from `GET /menu` (`createdAt: 1`), not popularity/ratings, and hides sold-out items — whereas `MenuScreen` fetches `includeUnavailable=true` so customers see "Sold out" chips instead of wondering why items vanished.
   - `MenuScreen` adaptive layout hysteresis (`< 52px` -> Focus accordion; `>= 56px` -> 2-column Board; freeze recalc while search input focused so mobile keyboard doesn't cause layout flicker).
   - `deriveMenuState`: stale cache beats offline/error (`stale-while-offline`), paused query shows `offline` without a futile retry button, failed cold query shows `error` with `Try again`.
   - Complex items (`sizes` or `addOns`) open `ItemDetailSheet` (`<dialog>` bottom sheet on phone, 440px centered modal on >=900px); `showFrom` only shows `"from Rs. X"` when `sizes.length > 0` (not add-ons-only).
   - Line quantity capped at `MAX_LINE_QTY = 20` per line combination (`menuItemId|size|sortedAddOns`) and capped by `stockCount` when finite. Cart v1->v3 migration clamps legacy carts > 20.
   - `/menu/:id` (`ProductDetailScreen`) exists as a direct route but isn't linked by normal UI taps; renders full-page version of `ItemDetailContent`.
2. **Cart & Pre-Checkout**:
   - Live cart verification (`CartScreen`): detects sold-out items or price changes since adding, disables checkout until user taps **Sync Cart** (strips unavailable items, removes deleted add-ons, updates prices, clamps to stock).
   - **Gap**: Laptop `CartPanel` does NOT run the unavailable/price-change check or store-closed block before navigating to `/checkout` (though `/checkout` and the API block it).
   - Free delivery rule: `subtotal >= freeDeliveryOverPaisa` (`>= Rs. 1,000` default) calculated on **pre-discount subtotal** so applying a promo doesn't unexpectedly re-add the `Rs. 100` delivery fee!
   - `FreeDeliveryStrip` hides completely if config numbers are invalid/missing (`!info.configured`) so customers never see `NaN`.
   - Store closed (`isOpen=false`, outside `Asia/Karachi` opening hours, or `maintenanceMode=true`) and `busyMode=true` (`+15 min` buffer).
3. **Checkout, Identity, Map & Promos**:
   - Delivery radius: fixed Chiniot center (`31.72, 72.9789`) and `15 km` Haversine check client-side and server-side (legacy Lahore `.env` keys ignored).
   - **Pin confirmation**: Map defaults to restaurant coords with `locConfirmed = false` unless user taps map, drags pin, hits `Use my location` GPS, or auto-loads their default saved address.
   - **GPS failure / empty street address**: If GPS fails or permission denied, prompts user to tap/drag pin; if GPS succeeds and street address is empty, fills `"Current GPS Location"` (20 chars, clears 10-char form min).
   - **Phone validation mismatch**: `CheckoutScreen` form enforces `/^(\+92|0)?3\d{9}$/` (rejects spaces/dashes/`0092`), whereas `GuestSignInModal` accepts any string normalizing to `>= 10` chars (`0092...`, spaces, etc.).
   - **Unauthenticated Promo Bug**: `POST /promos/validate` requires `JwtAuthGuard`. A first-time guest filling Checkout top-to-bottom who taps "Apply" on a promo code before placing order gets a 401/error toast because `GuestSignInModal` hasn't triggered yet!
   - **Loyalty Points Bug**: `CheckoutScreen` sends `redeemPoints: true` (boolean) while showing full points value in UI, whereas `CreateOrderDto` expects `@IsInt() @Min(0) redeemPoints?: number` (causing either a 400 validation error or implicit coercion `true -> 1` redeeming only 1 point = Rs. 1!).
   - **Guest identity & rename quirk**: `POST /auth/guest` sets `allowRename = false` for existing phones; returning customer entering a new name keeps their original DB name on reload (`setUser` overwrites `customerName`).
   - **Conditional SMS OTP**: Code in `auth.controller.ts` + `app-config.module.ts` still supports `/auth/otp/request` & `/auth/otp/verify` if Twilio/webhook/`REQUIRE_CUSTOMER_OTP=true` is enabled, though default config runs `otpVerificationRequired = false` (no SMS code).
   - **Phone security & blocking**: Knowing someone's phone lets anyone view their orders and saved addresses via `/auth/guest`. Mitigations: admin phone blocklist (`BlockedPhone`), account suspension, staff/rider/admin numbers blocked from guest login, `maxActiveCodOrders` (default 2) anti-flood limit.
   - **Idempotency**: Client hashes payload signature (`sig`) to generate a UUID `idempotency-key` header; retries reuse key, edits rotate key, server enforces `(customerId, idempotencyKey)` unique index + 128-char cap + atomic race handling.
4. **Live Tracking, OTP Handoff, Past Orders, Ratings & Profile**:
   - **Socket + Fallback**: Authenticates with JWT; joins `user:<id>` and `order:<id>` (ownership verified); auto-refreshes expired JWT on `connect_error`; falls back to 8s/10s/12s/30s polling if Render free tier sleeps or WebSocket drops; Capacitor resume triggers reconnect + query refetch.
   - **TrackOrderScreen `REJECTED` Gap**: `isTerminal` checks `DELIVERED | CANCELLED | DELIVERY_FAILED`, omitting `REJECTED`! Rejected orders on the tracking screen miss the terminal banner + rejection reason.
   - **6-digit Doorstep OTP**: Hidden from riders, retrieved by customer via `GET /orders/:id/otp`, shown on `TrackOrderScreen` during `PREPARING`, `READY`, `RIDER_ASSIGNED`, `PICKED_UP`. Rider gets max 5 attempts before lockout (`admin-deliver-override` required).
   - **Cancel Window**: Customer self-cancel (`POST /orders/:id/cancel`) only works while `status === PLACED`. Once `ACCEPTED`, customer sees restaurant phone `tel:` link to call.
   - **Rating Display Bug**: `orders.service.ts` saves `order.rating = { foodRating, riderRating, comment, ratedAt }`, but `OrderDetailScreen.tsx` checks top-level `order.foodRating`! So after rating, the "Rate Food & Delivery" button still renders instead of the stars, and re-submitting hits `409 Order has already been rated`.
   - **Profile Name Validation Bug**: `ProfileScreen` allows 1-char name locally (`PATCH /users/me` rejects `< 2` chars with 400), catches error silently, and toasts `"Details updated!"`.
   - **Reorder**: Uses live `/menu` prices/availability, falls back to first size if old size disappeared, filters out removed add-ons, caps at stock/20, skips sold-out items with toast.
   - **Saved Addresses**: Up to 10 addresses per customer (`Home`/`Work`/`Other`), deleting default promotes next address, `CheckoutScreen` only marks first address as default automatically.

---

## 3. Three Distinct Structural Drafts

### Draft A: "Chronological Narrative + Technical Appendix"
- **Structure**:
  1. Quick Snapshot & Assumptions
  2. As Imagined by a Customer (single first-person story of "Bilal in Chiniot" ordering dinner)
  3. The Journey Step-by-Step (8 linear stages)
  4. Screen-by-Screen Reference
  5. Practical Rules & Edge Cases
  6. Benefits, Trust, & Code Gaps
  7. Feature Inventory Table
- **Strengths**: Warm, intuitive flow for non-technical readers.
- **Weaknesses**: Splitting "story", "journey", "screens", and "edge cases" into separate top-level silos causes heavy repetition (checkout is described 3–4 times), and edge cases feel bolted on at the end rather than protecting every step.

### Draft B: "Edge-Case-Driven Product Specification (System-First)"
- **Structure**:
  1. Assumptions & Platform Scope
  2. Constraint & Rule Engine (Service Area, Money, Identity, State Machine)
  3. Customer-Side Imagination Overview (concise vignette)
  4. Screen & Component Directory (each screen lists inputs, outputs, error states)
  5. Failure-Mode Matrix & Code Gaps
  6. Feature Inventory Table
- **Strengths**: Zero repetition, razor-sharp technical accuracy, strong edge-case coverage.
- **Weaknesses**: Leads with dry rules and state machines before helping the reader feel what the customer sees and experiences; risks feeling like a backend engineering spec rather than "from the customer's point of view and imagination."

### Draft C: "Customer Experience First, Hardened at Every Step (Scenario -> Screen Mechanics -> Edge Cases)"
- **Structure**:
  1. **Assumptions & Scope** (concise grounding + reconciling `PROJECT.md` vs code)
  2. **The Customer Experience, As Imagined** (concrete, vivid Chiniot customer walkthrough grounded 1:1 in real UI copy, responsive phone/laptop layouts, visual cues, and live feedback — zero vague marketing fluff)
  3. **Who It Serves & Platform Snapshot** (Chiniot geography, web + Android Capacitor, COD model, order scale)
  4. **The Complete Customer Journey — Step by Step (With Failure Modes & Edge Cases)**
     - *Each stage pairs Plain-Language Customer View (Sees / Enters / Chooses / Receives) directly with the Under-the-Hood Behavior & Edge-Case Guards*:
       - Stage 1: Opening the App & Gatekeepers (Maintenance, Force Update, Offline Banner, Store Hours, Busy Mode)
       - Stage 2: Discovering Food (Home, Adaptive Board/Focus Menu, Live Search & Recent History, Item Customization)
       - Stage 3: Managing the Cart (Phone CartBar vs Laptop CartPanel, Free-Delivery Strip, Live Price/Stock Sync)
       - Stage 4: Checkout & Pinning the Location (Contact, Leaflet Map & GPS, Saved Addresses, Promos & Loyalty, COD & Idempotency)
       - Stage 5: Frictionless Guest Sign-In (Name + Phone, PK Normalization, Conditional OTP Fallback, Anti-Abuse Limits)
       - Stage 6: Live Tracking & Kitchen-to-Doorstep Flow (10 Order States, Dynamic ETA, Socket.IO + Polling + FCM, Rider GPS, Cancel Window)
       - Stage 7: Doorstep Handoff (6-Digit OTP, 5-Attempt Lockout, Cash Collection)
       - Stage 8: Post-Delivery & Returning Visits (Receipt, Reorder, Rating, Finding Past Orders, Profile, Theme & Data Reset)
  5. **All Customer-Visible Screens, Overlays & Components** (clean reference of every route and shared UI widget)
  6. **Practical Rules Summary** (scannable cheat sheet of numbers, limits, formulas, and thresholds)
  7. **Customer Benefits & Trust Points** (grounded directly in mechanisms)
  8. **Known Customer-Facing Gaps & Cautions (Grounded in Code)** (explicit, actionable list of real bugs, UX mismatches, and security/ops tradeoffs)
  9. **Customer Capability & Feature Inventory Table** (end-to-end mapping: Capability -> Screen/Action -> Frontend & Backend Behavior)

## 4. Selection Decision
**Pick Draft C.**
Why Draft C wins on the task's own terms and our Strategy Card:
1. It respects the **Constraint-First** tightest constraint: balancing rich, concrete customer-perspective prose with strict code accuracy without repeating everything four times.
2. It operationalizes **Edge Cases First**: every journey stage immediately answers "what happens if the user is offline, enters a weird phone number, taps Place Order twice, orders from Jhang, hits stock limits, or tries to cancel after acceptance?"
3. Every single required bullet from the prompt gets a clear, dedicated, scannable home.
