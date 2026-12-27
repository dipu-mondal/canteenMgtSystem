# Meal Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the org admin a Meal Management page that sets max meals per slot, per-slot cut-offs and how many days ahead members may book, and enforce those rules on every booking.

**Architecture:** Two new canteen columns (`max_meals_per_slot` json, `advance_booking_days` int). Cut-offs stay on the open session's `cutoffs_json`. `MealBookingService` reads the canteen rules; a new `AdminMealSettingsController` reads/writes them; a new `MealManagement.jsx` page edits them; `Bookings.jsx` caps its inputs from `/member/session`.

**Tech Stack:** Laravel 11 + PHPUnit (backend), React + Vite + Vitest (frontend).

**Spec:** `docs/superpowers/specs/2026-12-27-meal-management-design.md`

## Global Constraints

- Max meals per slot: whole number 1–10; default 3 for every slot.
- Advance booking days: whole number 0–31; default 7. 0 = today only.
- Past dates are never bookable. Furthest bookable date = today + advance days, and still inside the session month.
- Cut-off: `{time: "HH:MM", offset_days: 0 | -1}` per slot; defaults from `MealSlotDefaults::cutoffs()`.
- Only ORG_ADMIN may read/write the settings; routes sit inside the admin `setup` middleware group.
- Saved rules apply to new bookings and edits from then on; existing bookings are not rewritten.

## Review Focus

- Lowering max below an existing booking's quantity: editing another slot of that booking must still save (only the raised slot is checked) — test in Task 2.
- Advance days 0: booking today works, tomorrow is rejected with a plain message — test in Task 2.
- Advance window crossing month end: date beyond session month still gets the session-month error, not the advance error — covered by existing `assertDateInSession` ordering; test in Task 2.
- No open session (admin GET): page loads, cut-off section reports none to edit — test in Task 3.
- Member/manager calling the admin endpoint: 403 — test in Task 3.

---

### Task 1: Canteen columns

**Files:**
- Create: `backend/database/migrations/2026_12_27_000190_add_meal_rules_to_canteens_table.php`
- Modify: `backend/app/Models/Canteen.php`

**Interfaces:**
- Produces: `Canteen::maxMealsFor(MealSlot $slot): int` (falls back to 3), `Canteen::advanceBookingDays(): int` (falls back to 7); fillable/casts for `max_meals_per_slot` (array) and `advance_booking_days` (integer).

- [ ] Migration adds `json max_meals_per_slot nullable` and `unsignedTinyInteger advance_booking_days default 7`.
- [ ] Add model helpers; run `php artisan test` — existing suite still green.

### Task 2: Enforce rules in booking

**Files:**
- Modify: `backend/app/Services/MealBookingService.php`, `backend/app/Http/Controllers/Api/MemberModuleController.php`
- Test: `backend/tests/Feature/MealManagementTest.php`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces: `/member/session` gains `rules: {max_meals: {breakfast,lunch,dinner}, advance_booking_days, last_bookable_date}`.

- [ ] Failing tests (now = 2026-06-10 08:00, `makeLiveCanteen`):
  - `test_quantity_above_admin_max_is_rejected`: max lunch 2 → lunch 3 on 2026-06-12 → 422; lunch 2 → 201.
  - `test_admin_can_raise_max_above_three`: max lunch 5 → lunch 5 → 201.
  - `test_advance_zero_allows_today_only`: advance 0 → 2026-06-10 lunch 1 (before 09:00) → 201; 2026-06-11 → 422 with `meal_date` error.
  - `test_advance_window_is_inclusive`: advance 2 → 2026-06-12 → 201; 2026-06-13 → 422.
  - `test_lowered_max_does_not_block_editing_other_slots`: booking lunch 3, then admin sets max lunch 2, member changes dinner only (lunch stays 3) → 200.
  - `test_member_session_reports_rules`: GET `/api/member/session` → `rules.max_meals.lunch`, `rules.advance_booking_days`, `rules.last_bookable_date` = '2026-06-17' (default 7).
- [ ] Remove the request-level `max:3` in `MemberModuleController::store` (keep `min:0`); service owns the cap.
- [ ] `normaliseQuantities` checks against `$canteen->maxMealsFor($slot)` only for slots whose value changed vs existing booking (or all slots on create). Message: "{slot} is limited to N meals per day."
- [ ] New `assertWithinAdvanceWindow(Canteen, Carbon $mealDate, Carbon $now)` after `assertNotPast`. Message for 0: "Booking is open for today only."; otherwise "You can book up to N days ahead (until Y-m-d)."
- [ ] Update existing `test_more_than_three_portions_is_rejected` expectation stays valid (default max 3). Run `php artisan test` → all pass. Commit.

### Task 3: Admin API

**Files:**
- Create: `backend/app/Http/Controllers/Api/AdminMealSettingsController.php`
- Modify: `backend/routes/api.php` (inside admin `setup` group: `GET meal-settings`, `PUT meal-settings`)
- Test: `backend/tests/Feature/MealManagementTest.php`

**Interfaces:**
- Produces: GET/PUT `/api/admin/meal-settings` → `{slots: {breakfast: {enabled, max_meals, cutoff: {time, offset_days}|null}, …}, advance_booking_days, session: {id, month_year}|null}`. PUT body: `{max_meals: {slot: int}, cutoffs: {slot: {time, offset_days}}, advance_booking_days}`.

- [ ] Tests: `test_admin_reads_defaults`, `test_admin_saves_rules_and_cutoffs` (cut-off lunch 10:30 lands in open session `cutoffs_json`), `test_invalid_values_are_rejected` (max 0, max 11, days 32, time "25:00", offset 1 → 422), `test_member_and_manager_cannot_use_meal_settings` (403), `test_read_without_open_session` (session null, 200).
- [ ] Validation: `max_meals.*` integer 1–10, `advance_booking_days` integer 0–31, `cutoffs.*.time` `date_format:H:i`, `cutoffs.*.offset_days` in:0,-1. Cut-offs written only when an open session exists.
- [ ] Run tests → pass. Commit.

### Task 4: Frontend page, menu, booking page

**Files:**
- Create: `frontend/src/pages/MealManagement.jsx`
- Modify: `frontend/src/components/Layout.jsx` (Management group, after Bazar: `{ to: '/admin/meals', label: 'Meal Management', icon: faUtensils }`), `frontend/src/App.jsx` (route under `Module module="ORG_ADMIN"`), `frontend/src/lib/resultMessages.js` (`saveMealSettings`), `frontend/src/pages/Bookings.jsx`, `frontend/src/__tests__/pagesSmoke.test.js`

- [ ] `MealManagement.jsx`: Card "Booking window" (days-in-advance number input, helper text "0 = today only"), one Card row per enabled slot (max meals 1–10, cut-off time, select "Same day"/"Day before"), one "Save meal rules" button using `useAction` + `ActionOverlays`.
- [ ] `Bookings.jsx`: date input `min={data.today}` `max={rules.last_bookable_date}`; each qty input `max={rules.max_meals[slot]}`; subtitle shows "Book up to N days ahead" / "Today only".
- [ ] Add MealManagement to smoke test with an `meal-settings` answer; run `npm test` → pass. Commit.
