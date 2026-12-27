# Subscription fund — design (approved 2026-12-27)

## Intent
The members pay the canteen's software subscription, through the manager. The Org Admin's
Subscription page becomes a **fund**: money the manager sets aside for the subscription comes in,
and the Org Admin pays the software company out of it. Balance and payments are the page's main
content.

## Approaches
- **A. A "Subscription" fixed cost (picked).** The manager marks a fixed cost as Subscription. It is
  split across members like any fixed cost, and its amount is credited to the Org Admin's fund.
  Members are charged through their normal bill, so the money has a real source.
- B. A separate "Send to fund" transfer by the manager. Simpler, but members are not charged unless a
  cost is also added, so the fund has no source in the ledger. Rejected.

## Design
- `fixed_costs.is_subscription` (boolean, default false). The manager's Fixed Costs form gets a
  "Subscription share — goes to the Org Admin's fund" checkbox; the list tags such rows.
- The fund is **derived**, never stored, like platform revenue: in = every subscription fixed cost of
  the canteen's sessions (dated by `effective_from`); out = every `subscription_payments` row.
  Balance = in − out.
- `GET /admin/billing` adds `fund: { received, paid, balance, entries[] }`; entries are newest first
  with date, kind (`IN`/`OUT`), label, amount and running balance.
- `POST /admin/billing/pay` (Org Admin, "Pay from fund") is refused with a 422 on `amount` when the
  amount is more than the balance; the check runs inside the payment's locked transaction.
- Removing a subscription fixed cost is refused (422) when it would push the balance below zero.
- The Super Admin's cash record still counts as money out, but is **not** capped: it records cash
  that already changed hands. A negative balance shows as "Short by ৳X". *(builder's call)*

## Page (Org Admin → Subscription)
1. Summary: Fund balance · Received from manager · Paid to the software company · Covered until.
2. "Pay the software company": amount, months, gateway reference; the amount turns red and nothing
   is sent when it is more than the balance.
3. Fund statement: Date · Entry · In · Out · Balance.

## Non-goals
No real payment gateway; no change to how fixed costs split across members; no Super Admin page
changes beyond the fund counting cash payments.
