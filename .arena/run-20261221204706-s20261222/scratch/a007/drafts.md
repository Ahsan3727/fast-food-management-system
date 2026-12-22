# Three Structural Approaches (Scratch Comparison)

## Draft Approach A: Pure Narrative Persona Walkthrough
- **Structure**:
  1. Assumptions
  2. Story-driven customer walkthrough ("Meet Bilal in Chiniot ordering dinner...") covering Home -> Menu -> Cart -> Checkout -> Tracking -> Delivery -> Past Orders -> Profile.
  3. Rules & Limits summary.
  4. Feature Inventory Table.
  5. Gaps & Cautions.
- **Strengths**: Very engaging, natural plain customer language, makes "as imagined by a customer" vivid.
- **Weaknesses**: Risk of burying screen-by-screen completeness inside prose; harder for a reader to look up specific components (`FreeDeliveryStrip`, `CartPanel`, `ItemDetailContent`, `ProductDetailScreen`, `ConnectionBanner`, `ErrorBoundary`, maintenance/force-update screens) or map each step cleanly to "sees / enters / chooses / receives" and backend behavior. Narrative persona ("Bilal") can feel slightly fictionalized unless strictly anchored.

## Draft Approach B: Technical Architecture & Endpoint-First Reference
- **Structure**:
  1. System Overview & Assumptions.
  2. Route & Component Catalogue (`/` through `/profile`).
  3. API & Realtime Contract Breakdown (REST, Socket.IO, Capacitor, Zustand).
  4. Business Rules & State Machine.
  5. Feature Inventory Table.
  6. Code Discrepancies / Cautions.
- **Strengths**: High precision, easy to verify every claim against source files, complete screen/backend mapping.
- **Weaknesses**: Fails the "customer's point of view and imagination" and "in plain customer language" requirements. Reads like an engineering spec rather than helping a reader picture and understand the customer's actual website/app experience.

## Draft Approach C: Layered Customer-First Guide + Evidence-Grounded Reference (Chosen Winner)
- **Structure**:
  1. **Assumptions & Scope** (short, explicit: how "customer's point of view and imagination" is interpreted; verified codebase scope vs `PROJECT.md` notes; currency/pricing defaults).
  2. **Who It Serves & What the Platform Does** (Chiniot single-restaurant COD ordering, web/desktop + Android Capacitor app).
  3. **The Website & App as Imagined by a Customer** (concrete, non-marketing experiential overview across mobile and laptop: Ember visual warmth, single-screen zero-scroll menu board vs focus accordion, quick-add vs customizer sheet, open browsing without login walls, live Chiniot map pin, cash-only reassurance, live rider radar + doorstep 6-digit code).
  4. **Complete End-to-End Customer Journey (Sees / Enters / Chooses / Receives)** — sequential stages covering every step from landing to past orders & profile, written in plain customer language with exact UI behaviors for both phone (`< 900px`) and laptop (`>= 900px`).
  5. **All Customer-Visible Screens, Overlays & Persistent Chrome** — complete screen-by-screen & component-by-component guide (including global states: `ConnectionBanner`, `ErrorBoundary`, `Maintenance`, `Force Update`, `Store Closed`, `Busy Mode`, `AppNav`, `CartBar`/`CartPanel`, `GuestSignInModal`, `ItemDetailSheet`, `ProductDetailScreen`).
  6. **Practical Rules, Real-Time Behavior & Explicit Design Trade-Offs** — exact numbers/rules (15 km Chiniot radius around `31.72, 72.9789`, COD only, Rs. 100 fee / Rs. 1,000 free threshold pre-discount, guest sign-in without SMS code, 6-digit OTP + 5-attempt cap, `FD-xxxx` order numbers & UUID idempotency, 2 active COD order limit, dynamic ETA formula, live Socket.IO + polling + FCM, saved details/addresses), paired with explicit **Trade-Offs** (what each design choice optimizes for vs what it gives up).
  7. **Customer Benefits & Trust Points** — concrete, verifiable trust mechanisms.
  8. **Customer-Facing Gaps & Code-Grounded Cautions** — honest, verified caveats and cross-layer bugs found in the source (`OrderDetailScreen` rating lookup, `CheckoutScreen` `redeemPoints: true` boolean, unauthenticated promo validation failure, `TrackOrderScreen` missing `REJECTED` in `isTerminal` & missing `vehicleInfo`, `saveAddress` default-on duplication, `Load more` 50-item API cap, `HomeScreen` 10-item slice, free-tier WebSocket sleep, guest phone privacy, etc.).
  9. **Feature & Function Inventory Matrix** — concise table mapping every customer capability -> UI screen/action -> backend endpoint/rule.

## Trade-off Decision Between Drafts
- **Choice**: Draft C.
- **Why**: Draft A sacrifices systematic auditability and misses edge/system screens; Draft B sacrifices plain customer language and the experiential "as imagined by a customer" overview. Draft C resolves the tension cleanly by keeping the *top half* concrete, customer-voiced, and experiential (plain language, exact Sees/Enters/Chooses/Receives), and the *bottom half* rigorously structured for rules, explicit trade-offs, code-grounded cautions, and complete capability-to-backend mapping.
- **What Draft C gives up**: Slightly longer than a pure marketing narrative (Draft A) or pure API table (Draft B), requiring disciplined conciseness so every table and section earns its place without repetition.
