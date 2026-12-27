# Meal Management (org admin) — short design

**Intent.** The org admin predefines the meal-booking rules every member follows, so the
kitchen gets a reliable headcount: how many meals a member may book, the last time a meal
can be booked, and how many days ahead booking is allowed.

**Goals.**
- New "Meal Management" item in the admin sidebar's Management group (`/admin/meals`).
- Per enabled slot (breakfast / lunch / dinner): max meals per booking (1–10) and a cut-off
  (time + "same day" / "day before").
- Canteen-wide: book up to N days in advance (0–31). 0 = today only.
- Server enforces all three; the member's Meal Bookings page caps its pickers to match.

**Rules (from the user).** Past days are never bookable. Future days are bookable only if the
admin sets advance days above 0; the furthest bookable day is today + N, still inside the
session month.

**Non-goals.** No per-month or per-day-total cap (user went with per slot per day by default).
No change to acceptance / cancellation rules. Existing bookings are not rewritten.

**Approaches considered.**
1. *Chosen:* max qty + advance days as canteen columns; cut-offs keep living on the open
   session's `cutoffs_json` (settlement already copies them into the next month).
2. Everything on the session — rejected: max/advance aren't per-month pricing, and would need
   copying logic.
3. A separate `meal_settings` table — rejected: one row per canteen adds a join for no gain.

**Defaults.** max 3 per slot (today's hard-coded value), advance 7 days, cut-offs as
`MealSlotDefaults` (breakfast 22:00 day before, lunch 09:00, dinner 15:00).

**Left to the builder.** Page layout follows the existing admin pages (StaffManagement / Bazar).
