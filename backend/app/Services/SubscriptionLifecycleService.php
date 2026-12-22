<?php

namespace App\Services;

use App\Enums\AccountState;
use App\Enums\SubscriptionStatus;
use App\Models\Canteen;
use Illuminate\Support\Carbon;

/**
 * BR-17 / BR-19 / BR-20 lifecycle engine.
 *
 * Anchor = the later of free_until and subscription_expires_at (the paid-through date).
 *   now <= anchor          -> FREE_WINDOW (inside the free year) or ACTIVE (paid)
 *   0 <= elapsed <  7 days -> GRACE_PERIOD        (days 1-7 after expiry)
 *   7 <= elapsed < 14 days -> REPORT_RESTRICTED   (days 8-14 after expiry)
 *   elapsed >= 14 days     -> SUSPENDED           (after day 14)
 */
class SubscriptionLifecycleService
{
    public const GRACE_DAYS = 7;

    public const RESTRICTED_DAYS = 14;

    public function anchor(Canteen $canteen): Carbon
    {
        $freeEnd = $this->freeYearEndsAt($canteen);
        $expires = $canteen->subscription_expires_at?->copy();

        return ($expires !== null && $expires->greaterThan($freeEnd)) ? $expires : $freeEnd;
    }

    /** BR-17: day 1 to day 365 of free operation, from free_until or from creation. */
    public function freeYearEndsAt(Canteen $canteen): Carbon
    {
        if ($canteen->free_until !== null) {
            return $canteen->free_until->copy();
        }

        return ($canteen->created_at ?? Carbon::now())->copy()->addYear();
    }

    /** Days elapsed since the coverage anchor (0 on the anchor day). */
    public function elapsedDays(Canteen $canteen, ?Carbon $now = null): int
    {
        $now ??= Carbon::now();
        $seconds = $now->getTimestamp() - $this->anchor($canteen)->getTimestamp();

        return $seconds <= 0 ? 0 : intdiv($seconds, 86400);
    }

    public function resolve(Canteen $canteen, ?Carbon $now = null): SubscriptionStatus
    {
        $now ??= Carbon::now();

        // BR-20: an explicit BLOCKED account state always behaves as suspended.
        if ($canteen->account_state === AccountState::BLOCKED) {
            return SubscriptionStatus::SUSPENDED;
        }

        $freeEnd = $this->freeYearEndsAt($canteen);

        // BR-17 phase 1: the free operational year always reports as FREE_WINDOW.
        if ($now->lessThanOrEqualTo($freeEnd)) {
            return SubscriptionStatus::FREE_WINDOW;
        }

        $anchor = $this->anchor($canteen);

        // Paid time bought beyond the free year.
        if ($now->lessThan($anchor)) {
            return SubscriptionStatus::ACTIVE;
        }

        $elapsed = $this->elapsedDays($canteen, $now);

        return match (true) {
            $elapsed < self::GRACE_DAYS => SubscriptionStatus::GRACE_PERIOD,
            $elapsed < self::RESTRICTED_DAYS => SubscriptionStatus::REPORT_RESTRICTED,
            default => SubscriptionStatus::SUSPENDED,
        };
    }

    /** Persist the resolved status when it changed (idempotent, safe to call often). */
    public function sync(Canteen $canteen, ?Carbon $now = null): SubscriptionStatus
    {
        $status = $this->resolve($canteen, $now);

        if ($canteen->subscription_status !== $status) {
            $canteen->forceFill(['subscription_status' => $status->value])->save();
        }

        return $status;
    }

    /** BR-17: grace days left (0 outside the grace period). */
    public function graceDaysRemaining(Canteen $canteen, ?Carbon $now = null): int
    {
        if ($this->resolve($canteen, $now) !== SubscriptionStatus::GRACE_PERIOD) {
            return 0;
        }

        return max(0, self::GRACE_DAYS - max(0, $this->elapsedDays($canteen, $now)));
    }

    /** Days until report restriction / suspension, for the banner UX. */
    public function daysUntilRestriction(Canteen $canteen, ?Carbon $now = null): int
    {
        return max(0, self::GRACE_DAYS - $this->elapsedDays($canteen, $now));
    }

    /** BR-17 phase 4 + BR-20 account states: is this tenant locked out? */
    public function isLockedOut(Canteen $canteen, ?Carbon $now = null): bool
    {
        if ($canteen->account_state->blocksLogin()) {
            return true;
        }

        return $this->resolve($canteen, $now)->blocksLogin();
    }

    /** Human readable banner for the React subscription guards (8.3). */
    public function banner(Canteen $canteen, ?Carbon $now = null): array
    {
        $status = $this->resolve($canteen, $now);

        return [
            'subscription_status' => $status->value,
            'phase' => $status->phaseNumber(),
            'account_state' => $canteen->account_state->value,
            'reports_blocked' => $status->blocksReports(),
            'login_blocked' => $this->isLockedOut($canteen, $now),
            'grace_days_remaining' => $this->graceDaysRemaining($canteen, $now),
            'days_until_report_block' => $this->daysUntilRestriction($canteen, $now),
            'free_until' => $canteen->free_until?->toIso8601String(),
            'subscription_expires_at' => $canteen->subscription_expires_at?->toIso8601String(),
            'coverage_ends_at' => $this->anchor($canteen)->toIso8601String(),
        ];
    }
}
