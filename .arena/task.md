Produce one standalone Markdown document for this project that captures every customer-visible function and a website overview from the customer's point of view and imagination.

Project context:
- Repository: `D:\fast-food-management-system`.
- It is a single-restaurant, cash-on-delivery fast-food ordering and delivery platform for Chiniot, Punjab.
- Focus on the customer-side website/app experience. Read `apps/customer`, the customer-facing API routes in `apps/api`, `packages/utils`, `packages/shared-types`, `PROJECT.md`, render/frontend config, and relevant tests/config.
- Base the document on what the code actually does. Do not invent functions. If the phrase "customer side imagination" needs interpretation, state a short Assumptions section.

The document should help a reader understand:
- what the website/app is for and who it serves;
- the complete customer journey from landing/browsing to cart, checkout, guest sign-in, map/GPS delivery point selection, order placement, live tracking, delivery OTP handoff, and finding past orders;
- all customer-visible screens/components/actions and what each one does;
- what the customer sees, enters, chooses, and receives at each step, in plain customer language;
- practical rules: Chiniot service area and 15 km radius, COD only, name + phone guest sign-in with no SMS code, 6-digit delivery OTP, order number/idempotency behavior, live status updates, saved customer details/addresses;
- customer benefits and trust points;
- any customer-facing gaps or cautions that are grounded in the code;
- a concise feature/function inventory table or checklist mapping each customer capability to the screen/action and the relevant backend behavior where useful;
- an "as imagined by a customer" overview that is concrete and descriptive, not vague marketing language.

Constraints:
- Write the final answer only as the Markdown document itself.
- Do not create, edit, or delete any project files outside your arena directory.
- Do not include secrets or real credentials.
- Write in clear English.
- Be comprehensive but readable; use headings, tables, and bullets.
- The document must stand alone without this conversation.
