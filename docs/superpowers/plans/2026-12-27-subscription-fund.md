# Subscription Fund Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The manager's subscription fixed costs fill an Org Admin fund; the Org Admin pays the software company from it, never beyond its balance.

**Architecture:** A boolean on `fixed_costs` marks subscription shares. A new `SubscriptionFundService` derives the fund (in = subscription fixed costs of the canteen's sessions, out = `subscription_payments`) and guards spending. `/admin/billing` returns the fund; the Subscription page is rebuilt around it.

**Tech Stack:** Laravel 11 (PHPUnit feature tests), React + Vite (Vitest + Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-27-subscription-fund-design.md`

## Global Constraints
- Money rounds to 2 decimals; the fund is derived, never stored.
- Online pay over balance → 422 with a validation error on `amount`, checked inside the payment's locked transaction.
- Super Admin cash records are not capped; a negative balance reads "Short by ৳X".
- Removing a subscription fixed cost that would make the balance negative → 422 on `fixed_cost`.
- Page copy: "Fund balance", "Received from manager", "Paid to the software company", "Covered until", "Pay the software company", "Pay from fund", "Fund statement".

## Review Focus
- Paying exactly the balance is allowed (balance becomes 0) — test in Task 1.
- Fund entries of another canteen never leak in — test in Task 1.
- A non-subscription fixed cost does not touch the fund — test in Task 1.
- Removing a subscription cost when the balance can absorb it still works — test in Task 1.
- The amount field over the balance marks red and sends nothing — test in Task 3.

---

### Task 1: Backend fund

**Files:**
- Create: `backend/database/migrations/2026_12_27_000180_add_is_subscription_to_fixed_costs_table.php`
- Create: `backend/app/Services/SubscriptionFundService.php`
- Modify: `backend/app/Models/FixedCost.php`, `backend/app/Services/FixedCostService.php`, `backend/app/Http/Controllers/Api/FixedCostController.php`, `backend/app/Services/SubscriptionBillingService.php`, `backend/app/Http/Controllers/Api/AdminBillingController.php`
- Test: `backend/tests/Feature/SubscriptionFundTest.php`; update `backend/tests/Feature/SubscriptionLifecycleTest.php` (two online-pay tests first add a subscription fixed cost)

**Interfaces — Produces:**
- `FixedCostService::add(CanteenSession $session, string $title, float $monthlyAmount, ?Carbon $effectiveFrom = null, bool $isSubscription = false): FixedCost`
- `SubscriptionFundService::summary(Canteen $canteen): array` → `['received' => float, 'paid' => float, 'balance' => float, 'entries' => list<['date' => 'Y-m-d', 'kind' => 'IN'|'OUT', 'label' => string, 'amount' => float, 'balance' => float]>]` (newest first; running balance computed oldest first)
- `SubscriptionFundService::balance(Canteen $canteen): float`
- `GET /admin/billing` adds `fund` (the summary). `GET /fixed-costs` rows add `is_subscription`. `POST /fixed-costs` accepts `is_subscription` (boolean).
- `SubscriptionBillingService::payOnline` throws `ValidationException::withMessages(['amount' => ...])` when `amount > balance` (checked after the canteen lock).

- [ ] Write `SubscriptionFundTest`: `test_subscription_fixed_costs_fill_the_fund_and_others_do_not`, `test_paying_more_than_the_balance_is_refused_and_nothing_changes`, `test_paying_exactly_the_balance_empties_the_fund_and_extends_cover`, `test_another_canteens_fund_never_shows`, `test_removing_a_subscription_cost_that_was_spent_is_refused`, `test_removing_an_unspent_subscription_cost_is_allowed`, `test_cash_recorded_by_the_super_admin_counts_out_without_a_cap`.
- [ ] Run `php artisan test --filter=SubscriptionFundTest` → fails.
- [ ] Implement; labels: IN = "Subscription share · {month_year}", OUT online = "Paid to the software company", OUT cash = "Cash paid to the software company".
- [ ] Run `php artisan test --filter="SubscriptionFundTest|SubscriptionLifecycleTest|AdPopupTest"` → passes.

### Task 2: Manager Fixed Costs checkbox

**Files:** Modify `frontend/src/pages/FixedCosts.jsx`, `frontend/src/index.css`; Test: `frontend/src/__tests__/fixedCostsSubscription.test.js`

- [ ] Test: the form has a checkbox labelled "Subscription share — goes to the Org Admin's fund"; ticking it posts `is_subscription: true`; a subscription row shows a "Subscription" tag. Also read the API's real keys (`total_monthly_fixed_costs`, `session.days_in_session`) — the page currently reads keys the API never sends.
- [ ] Implement, run `npx vitest run src/__tests__/fixedCostsSubscription.test.js` → passes.

### Task 3: Subscription page

**Files:** Modify `frontend/src/pages/Billing.jsx`, `frontend/src/index.css`; Test: `frontend/src/__tests__/billingFund.test.js`

- [ ] Test: summary stats read Fund balance / Received from manager / Paid to the software company / Covered until from `fund` and `billing`; a negative balance reads "Short by ৳ …"; the statement table heads are Date · Entry · In · Out · Balance; an amount over the balance sets `aria-invalid="true"` on Amount and posts nothing; a valid amount posts to `/admin/billing/pay` and reloads.
- [ ] Implement, run `npx vitest run src/__tests__/billingFund.test.js src/__tests__/pagesSmoke.test.js` → passes.

### Task 4: Verify
- [ ] Full `php artisan test` and `npx vitest run`; failures must be the ones already failing before this work.
- [ ] Browser: add a subscription fixed cost as manager is not possible without a manager login, so check the Org Admin page renders the fund on the dev server.
