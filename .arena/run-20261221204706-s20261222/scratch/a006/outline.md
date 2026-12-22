# Restructure Outline for Final Customer Document

## Design Principles for Final Rewrite
- **Standalone & Plain-Language First**: Anyone (product stakeholder, new engineer, QA, or restaurant owner) should immediately understand the customer experience, while every technical link/constraint stays strictly factual and traceable.
- **Concrete Customer Imagination**: Paint realistic, end-to-end Chiniot customer scenarios (mobile browser dinner order, laptop family order with free delivery, returning customer tracking + OTP handoff) grounded purely in real UI elements and rules.
- **Probabilistic Precision**: Clearly separate deterministic server/client guarantees from environment-dependent or scenario-dependent behaviors (e.g., default guest sign-in vs. optional SMS OTP env switch; WebSocket vs. polling fallback; web vs. Android APK push notifications; code-verified bugs with severity/likelihood).
- **Built to Last**: Clean separation between stable domain invariants (Chiniot coords, COD-only, integer paisa, state machine), admin-configurable settings (`/v1/app-config`), screen-by-screen UI specs, and current code gaps/cautions so future updates stay localized.

## Section Plan
1. **Title & Executive Summary**
   - Concise 1-paragraph definition + at-a-glance facts table (location, radius, currency, payment, sign-in model, platforms).
2. **Assumptions & Scope**
   - Interpretation of "customer's point of view and imagination", dynamic vs. seeded menu items, treatment of environment/runtime variations vs. verified source behavior.
3. **Who It Serves & What Problem It Solves**
   - Target users in Chiniot, Punjab; why map pinning, COD, no-password guest flow, and doorstep OTP fit local expectations.
4. **The Website/App as Imagined by a Customer**
   - Concrete, grounded walkthrough across three everyday customer moments:
     - Scenario A: First-time mobile browser craving & quick order.
     - Scenario B: Laptop group/family order using side-by-side CartPanel & Free Delivery threshold.
     - Scenario C: Returning customer finding past orders & doorstep OTP handoff.
5. **Complete Customer Journey: Sees, Enters, Chooses & Receives**
   - Stage-by-stage table + crisp narrative covering all 8 journey stages (Launch -> Browse/Search -> Customize -> Cart -> Checkout/Pin -> Guest Sign-In & Placement -> Live Tracking & OTP Handoff -> Past Orders, Reorder, Cancel & Rating).
6. **Customer-Visible Screens, Components & Actions**
   - Global App Shell & Cross-Cutting UI (`App.tsx`, `ErrorBoundary`, `ConnectionBanner`, `AppNav` / `BottomNav` / `TopNav`, `GuestSignInModal`, `FreeDeliveryStrip`, `CartBar` / `CartPanel`, `ItemDetailSheet`).
   - All 10 Customer Routes (`/`, `/menu`, `/menu/:id`, `/search`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/track`, `/profile`) plus fallback redirects.
7. **Practical Rules & Behind-the-Scenes Mechanics**
   - Delivery Area & Radius (Chiniot `31.72, 72.9789`, 15 km Haversine check)
   - Pricing, Currency (Paisa/PKR), Fees & Dynamic ETA
   - Cash on Delivery & Active Order Cap
   - Identity, Phone Normalization & Guest Sign-In (plus conditional SMS OTP behavior)
   - Order Numbers (`FD-1001+`), Idempotency & Stock Reservation
   - Order Lifecycle, Cancellation Window & 6-Digit Delivery OTP
   - Saved Details, Saved Addresses & Loyalty Points Lifecycle
   - Realtime Updates, Native Push & Offline Resilience
8. **Customer Benefits & Trust Points**
   - Concrete trust guarantees rooted in system behavior.
9. **Customer-Facing Gaps, Risks & Cautions (Grounded in Code)**
   - Ranked by likelihood & customer impact with exact code mechanisms:
     1. Loyalty redemption boolean/int mismatch (`CheckoutScreen` vs `CreateOrderDto`)
     2. Promo validation requires JWT before guest sign-in (`PromosController` vs `CheckoutScreen`)
     3. Submitted order rating display mismatch (`OrderDetailScreen` vs `Order` schema)
     4. Phone-only guest sign-in privacy tradeoff (`AuthService.guestSignIn`)
     5. WebSocket-only server transport & Render free-tier sleep drops (`RealtimeGateway`, `render.yaml`)
     6. Web browsers lack background push notifications (`push.ts`)
     7. Secondary UI/UX edge cases (Laptop `CartPanel` missing closed/sold-out gate, `REJECTED` missing from `TrackOrderScreen.isTerminal`, `"Current GPS Location"` auto-fill passing min-length, `MenuScreen` vs `HomeScreen` `stockCount===0` check, `BottomNav` vs `OrdersScreen` query-key mismatch, returning guest rename behavior, `Clear Saved Data` leaving cart/recent searches, OTP display window `PREPARING`–`PICKED_UP`, `vehicleInfo` fallback).
10. **Customer Feature & Function Inventory**
    - Structured lookup table mapping Capability | Screen / Component | Customer Action / Input | Backend & Data Behavior.
