# Outline: Customer-Side Website & App Overview

1. **Title & Executive Purpose**
   - What the FastFood customer website/app is for, where it operates (Chiniot, Punjab), payment model (COD only), and who it serves (local customers on mobile web, desktop/laptop web, and Capacitor Android app).
2. **Assumptions & Source Scope**
   - How "customer side imagination" is interpreted (grounded, concrete walkthrough of the live interface, visual layout, copy, and user mental model without inventing unimplemented features).
   - Reconciliation note where live code (`apps/customer`, `apps/api`, `packages/*`) differs from older docs (`PROJECT.md`, `render.yaml`), plus runtime configurability (`StoreSettings` / `GET /v1/app-config`).
3. **As Imagined by a Customer: The Experience Overview**
   - Concrete, step-by-step sensory & functional portrait from a local Chiniot customer's perspective (mobile and laptop layouts, warm Ember orange/stone theme, light/dark modes, zero-login browsing, board vs focus menu, quick cart bar vs desktop cart panel, interactive map pin drop, fast phone checkout without SMS friction, live scooter-dot tracking, doorstep 6-digit code handoff, one-tap reorder).
4. **End-to-End Customer Journey (Step by Step)**
   - Step 1: Landing, Store Status & Browsing (`HomeScreen`, `MenuScreen`, `SearchScreen`, `ItemDetailSheet`, `ProductDetailScreen`) — what customer sees, enters, chooses, receives.
   - Step 2: Building & Reviewing the Cart (`CartBar`, `CartPanel`, `CartScreen`, `FreeDeliveryStrip`) — steppers, caps, live menu sync.
   - Step 3: Checkout, Map Pin & Offers (`CheckoutScreen`) — contact fields, saved address chips, Leaflet/OpenStreetMap + GPS pin, 15 km Chiniot radius check, street address/landmark/order notes, save address toggle, promo code, loyalty points, COD payment box, order breakdown, dynamic ETA.
   - Step 4: Instant Guest Sign-In (`GuestSignInModal`) — name + phone, Pakistani mobile normalization, no SMS code by default (plus optional OTP behavior if server-enabled), session restoration.
   - Step 5: Placing the Order (`POST /v1/orders`) — order number (`FD-XXXX`), `Idempotency-Key` protection, server-side pricing, stock reservation, active order cap.
   - Step 6: Live Tracking & Real-Time Updates (`TrackOrderScreen`, Socket.IO, FCM push) — 5-step tracker, Leaflet map (store/home/rider pins), GPS status badge, countdown ETA, rider card & call button, self-cancel while `PLACED`.
   - Step 7: Doorstep Delivery OTP Handoff & Cash Payment — 6-digit code on tracking screen, 5-attempt cap, cash collection, transition to `DELIVERED` & loyalty points award.
   - Step 8: Finding Past Orders, Reordering, Rating & Profile (`OrdersScreen`, `OrderDetailScreen`, `ProfileScreen`) — Active/Past tabs, search, pagination, 7-step detail view, 1-tap reorder, food/rider rating modal, profile edit, saved address deletion, theme switcher, Clear Saved Data.
5. **Complete Customer-Visible Screens, Components & Actions**
   - Detailed breakdown of all 10 routes/screens (`/`, `/menu`, `/menu/:id`, `/search`, `/cart`, `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/track`, `/profile`, plus legacy `/auth/*`, `/login`, `/signup`, `*` redirects) and shared global/overlay components (`AppNav` [`BottomNav` / `TopNav`], `CartBar`, `CartPanel`, `FreeDeliveryStrip`, `ItemDetailSheet`, `GuestSignInModal`, `ConnectionBanner`, `StatusBadge`, `ErrorBoundary`, maintenance/force-update gates, toast notifications).
   - What each screen/component displays, accepts as input, and triggers.
6. **Practical Rules & System Guarantees**
   - Service Area & Distance (`31.72, 72.9789`, `15 km`, Haversine formula).
   - Currency, Fees & Minimums (PKR / integer paisa, Rs. 100 default fee, free at >= Rs. 1,000 pre-discount subtotal, min order, promo & loyalty rules).
   - Payment Model (COD only).
   - Identity & Access (Name + normalized Pakistani phone, no SMS code by default, blocked/staff phone guard, JWT + single-use refresh rotation).
   - Delivery OTP Rules (6-digit code, visibility window, 5-attempt lock, admin override fallback).
   - Order Numbers, Quantities & Idempotency (`FD-1001+`, `MAX_LINE_QTY = 20`, max 50 lines, `idempotency-key` scoped to customer, max active COD orders default `2`).
   - Live Statuses & Updates (All 10 `OrderStatus` labels/descriptions/steps/colors, Socket.IO rooms & polling intervals, native FCM push & app lifecycle).
   - Local & Server Saved State (Exact browser storage keys vs MongoDB user fields).
   - Store Operating Controls (Open/closed, PKT operating hours, busy mode buffer, maintenance & version gate).
7. **Customer Benefits & Trust Points**
   - Evidence-backed list of why customers can trust the platform.
8. **Customer-Facing Gaps, Limitations & Cautions (Grounded in Code)**
   - Exact bugs, contract mismatches, UX gaps, security tradeoffs, and operational caveats with concrete file references/behaviors (no invented fixes applied, just clear documentation for the reader).
9. **Customer Feature & Function Inventory Table**
   - Comprehensive table mapping Capability -> Screen / UI Control -> Customer Action & Visible Result -> Backend Route / Socket / Client Persistence.
