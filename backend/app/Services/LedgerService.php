<?php

namespace App\Services;

use App\Enums\BookingStatus;
use App\Enums\DepositMethod;
use App\Models\CanteenSession;
use App\Models\SessionMember;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * BR-12 accounting engine. Implements the BRD formulas:
 *   1. Daily Meal Cost = qty x rate per slot
 *   2. Daily Fixed Share = total monthly fixed costs / active members / days in session
 *   4. Net Balance = (opening carry-forward + deposits) - total payable
 *   5. Manager Cash-in-Hand = opening cash + cash deposits - bazar/cash expenses
 */
class LedgerService
{
    /** Active member count on a date (BR-09 denominator, BR-10 mid-month changes). */
    public function activeMemberCountOn(CanteenSession $session, Carbon $date): int
    {
        $day = $date->toDateString();

        // BR-10: membership is a window, not a flag. A member who left mid-month still
        // counts for the days served, otherwise the canteen total would stop adding up.
        return $session->sessionMembers()
            ->whereDate('joined_on', '<=', $day)
            ->where(fn ($q) => $q->whereNull('left_on')->orWhereDate('left_on', '>=', $day))
            ->count();
    }

    /** BR-09: unrounded per-member fixed share for a single day. */
    public function fixedShareForDay(CanteenSession $session, Carbon $date): float
    {
        $total = $session->totalMonthlyFixedCosts();

        if ($total <= 0) {
            return 0.0;
        }

        $active = $this->activeMemberCountOn($session, $date);

        if ($active === 0) {
            return 0.0;
        }

        return $total / $active / $session->daysInSession();
    }

    /** BR-09 / BR-10: a member's amortised fixed-cost share for the whole session. */
    public function memberFixedShare(CanteenSession $session, User $user): float
    {
        $membership = SessionMember::query()
            ->where('session_id', $session->id)
            ->where('user_id', $user->id)
            ->first();

        if ($membership === null) {
            return 0.0;
        }

        $total = $session->totalMonthlyFixedCosts();

        if ($total <= 0) {
            return 0.0;
        }

        $days = $session->daysInSession();
        $start = $session->monthStart();
        $share = 0.0;

        for ($i = 0; $i < $days; $i++) {
            $day = $start->copy()->addDays($i);

            if (! $membership->activeOn($day)) {
                continue;
            }

            $active = $this->activeMemberCountOn($session, $day);

            if ($active === 0) {
                continue;
            }

            $share += $total / $active / $days;
        }

        return round($share, 2);
    }

    /** BR-12: full member statement for one session. */
    public function memberStatement(CanteenSession $session, User $user): array
    {
        $opening = (float) ($session->balances()->where('user_id', $user->id)->value('opening_balance') ?? 0);

        $deposits = round((float) $session->deposits()->where('user_id', $user->id)->sum('amount'), 2);

        $bookings = $session->bookings()
            ->where('user_id', $user->id)
            ->where('status', '!=', BookingStatus::CANCELLED->value)
            ->with('session')
            ->get();

        $mealCost = round($bookings->sum(fn ($b) => $b->mealCost()), 2);

        $carryOver = round((float) $session->bookings()->where('user_id', $user->id)->sum('carry_over_amount'), 2);

        $fixedShare = $this->memberFixedShare($session, $user);

        $totalPayable = round($mealCost + $fixedShare - $carryOver, 2);
        $netBalance = round($opening + $deposits - $totalPayable, 2);

        return [
            'session_id' => $session->id,
            'month_year' => $session->month_year,
            'user_id' => $user->id,
            'user_name' => $user->name,
            'opening_balance' => round($opening, 2),
            'total_deposits' => $deposits,
            'meal_cost' => $mealCost,
            'fixed_cost_share' => $fixedShare,
            'carry_over_credit' => $carryOver,
            'total_payable' => $totalPayable,
            'net_balance' => $netBalance,
            'status' => $netBalance < 0 ? 'DUE' : 'CREDIT',
            'meals_booked' => $bookings->sum(fn ($b) => $b->totalQty()),
        ];
    }

    /** Session-wide financial roll-up (BR-14 canteen reports). */
    public function sessionSummary(CanteenSession $session): array
    {
        $members = $session->sessionMembers()->with('user')->get();

        $statements = $members
            ->filter(fn (SessionMember $m) => $m->user !== null)
            ->map(fn (SessionMember $m) => $this->memberStatement($session, $m->user))
            ->values();

        $totalDeposits = round($statements->sum('total_deposits'), 2);
        $totalMealCost = round($statements->sum('meal_cost'), 2);
        $totalFixed = round($statements->sum('fixed_cost_share'), 2);
        $totalCarryOver = round($statements->sum('carry_over_credit'), 2);
        $totalPayable = round($statements->sum('total_payable'), 2);
        $totalBazar = round((float) $session->bazarExpenses()->sum('total_amount'), 2);

        return [
            'session_id' => $session->id,
            'month_year' => $session->month_year,
            'status' => $session->status->value,
            'member_count' => $statements->count(),
            'total_deposits' => $totalDeposits,
            'total_meal_cost' => $totalMealCost,
            'total_fixed_cost_share' => $totalFixed,
            'total_carry_over_credit' => $totalCarryOver,
            'total_payable' => $totalPayable,
            'total_bazar' => $totalBazar,
            'total_monthly_fixed_costs' => round($session->totalMonthlyFixedCosts(), 2),
            'cash_in_hand' => $this->managerCashInHand($session)['cash_in_hand'],
            'members' => $statements->all(),
        ];
    }

    /** BR formula 5 + BR-11: manager cash reconciliation for the session. */
    public function managerCashInHand(CanteenSession $session, float $openingCash = 0.0): array
    {
        $cashDeposits = round((float) $session->deposits()->where('method', DepositMethod::CASH->value)->sum('amount'), 2);
        $bazar = round((float) $session->bazarExpenses()->sum('total_amount'), 2);

        return [
            'opening_cash' => round($openingCash, 2),
            'cash_deposits' => $cashDeposits,
            'total_bazar_expenses' => $bazar,
            'cash_in_hand' => round($openingCash + $cashDeposits - $bazar, 2),
        ];
    }

    /** Daily payable breakdown for the member dashboard (BR-12). */
    public function dailyPayable(CanteenSession $session, User $user, Carbon $date): array
    {
        $booking = $session->bookings()
            ->where('user_id', $user->id)
            ->whereDate('meal_date', $date->toDateString())
            ->where('status', '!=', BookingStatus::CANCELLED->value)
            ->with('session')
            ->first();

        $mealCost = $booking ? $booking->mealCost() : 0.0;
        $fixedShare = round($this->fixedShareForDay($session, $date), 2);

        return [
            'date' => $date->toDateString(),
            'meal_cost' => $mealCost,
            'fixed_cost_share' => $fixedShare,
            'total_payable' => round($mealCost + $fixedShare, 2),
        ];
    }
}
