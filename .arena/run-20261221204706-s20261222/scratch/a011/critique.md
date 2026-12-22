# Critique of draft1.md Against Task Requirements & Codebase

## Strengths to Keep
- Accurate grounding in exact routes, store keys, constants (`31.72, 72.9789`, `15 km`, `10,000` / `100,000` paisa, `MAX_LINE_QTY = 20`, `52/56 px` layout hysteresis, `FD-1001+` order numbers).
- High-value grounded cautions (loyalty boolean `redeemPoints: true` mismatch, `/promos/validate` JWT guard blocking unauthenticated guests, `order.rating` nesting vs `order.foodRating` in `OrderDetailScreen`, `REJECTED` missing from `TrackOrderScreen.isTerminal`, offline boot `refreshAccessToken()` logout).

## Gaps & Improvements Needed for the Final Rewrite
1. **Plain-Language "Sees / Enters / Chooses / Receives" Clarity**:
   - Prompt explicitly asks for: *"what the customer sees, enters, chooses, and receives at each step, in plain customer language"*.
   - In `draft1.md`, steps were heavily technical and prose-dense. In the rewrite, each stage of the Customer Journey must explicitly include plain-language **What You See / What You Enter or Choose / What You Receive** subsections or tables so both non-technical readers and engineers follow effortlessly.
2. **Additional Code-Grounded Details Found During Audit**:
   - `HomeScreen.tsx` line 311 slices only the first `10` items sorted by creation time (`createdAt: 1, _id: 1`), NOT by popularity/rating, despite the heading `"Menu Favourites"`.
   - `HomeScreen.tsx` line 428 still uses `needsOptions` (`sizes > 0 || addOns > 0`) to prepend `"from "`, whereas `MenuScreen` and `SearchScreen` fixed this to check `sizes.length > 0` only.
   - `ItemDetailContent.tsx` checks `room = effectiveMax - alreadyInCart` per `(menuItemId, sizeLabel, addOns)` `lineKey`, while `MenuService.validateCartAndPrice` checks `stockCount` summed across *all* cart lines with the same `menuItemId`. Adding e.g. 4 Regular + 4 Large of an item with `stockCount = 5` is allowed in the UI and rejected at checkout (`Sync Cart` also clamps per-line only).
   - `CheckoutScreen.tsx` uses regex `/^(\+92|0)?3\d{9}$/` for phone input (rejecting spaces/dashes and `0092`/`92` without `+`), which is stricter than `GuestSignInModal` and `normalizePakistaniPhone`.
   - `TrackOrderScreen.tsx` line 386 checks `(order.rejectionReason || order.failureReason)`, omitting `order.cancellationReason`—so cancelled orders on the tracking screen omit the cancellation reason (while `OrderDetailScreen` shows it).
   - `ProductDetailScreen` (`/menu/:id`) has no `AppNav` or `CartBar` and navigates back on add; `CartScreen` uses native `confirm()` for clearing the cart while laptop `CartPanel` has no Clear button.
   - Legacy route redirects in `App.tsx` (`/auth/*`, `/login`, `/signup`, `*` -> `/`) and SPA rewrites in `render.yaml` & `apps/customer/vercel.json`.
   - Complete status mapping table across all 10 `OrderStatus` values showing how they map across `TrackOrderScreen` (5 steps), `OrderDetailScreen` (7 steps), `OrdersScreen` (`Active`/`Past`), in-app toasts, and Android FCM push notifications.
3. **Systems Thinking Synthesis**:
   - Explicitly add a short **How the Moving Parts Interact (System Behavior)** overview or callouts showing how frontend local state (`fastfood-auth`, `fastfood-cart`), public store config (`/v1/app-config` + `store:config:updated`), server pricing/stock authority, and realtime/fallback sync fit together—and where mismatches between parts create the customer-facing cautions.
4. **Word-tightness & Readability**:
   - Eliminate repetition between Sections 3, 4, and 5; make Section 3 ("As Imagined by a Customer") vivid, concrete, and narrative without repeating API paths, keep Section 4 crisp with plain-language Sees/Enters/Chooses/Receives per journey stage, and keep technical anchors clean and scannable.
