<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CanteenSession;
use App\Models\User;

/** Shared tenant-scoped lookups so no query can cross a canteen boundary (BR-16). */
abstract class ApiController extends Controller
{
    protected function canteenId(User $user): int
    {
        if ($user->canteen_id === null) {
            abort(403, 'This account has no organization attached.');
        }

        return (int) $user->canteen_id;
    }

    /** The newest open monthly session of the caller's own canteen. */
    protected function currentSession(User $user): CanteenSession
    {
        $session = CanteenSession::query()
            ->where('canteen_id', $this->canteenId($user))
            ->orderByDesc('month_year')
            ->first();

        if ($session === null) {
            abort(409, 'No monthly session exists yet for this organization.');
        }

        return $session;
    }

    /** The open session for a month (YYYY-MM), defaulting to the newest one. */
    protected function sessionFor(User $user, ?string $monthYear = null): CanteenSession
    {
        if ($monthYear === null) {
            return $this->currentSession($user);
        }

        $session = CanteenSession::query()
            ->where('canteen_id', $this->canteenId($user))
            ->where('month_year', $monthYear)
            ->first();

        if ($session === null) {
            abort(404, 'No session found for '.$monthYear.'.');
        }

        return $session;
    }

    /** BR-16: another tenant's record must look like it does not exist. */
    protected function assertSameCanteen(User $user, ?int $canteenId): void
    {
        if ($canteenId === null || $canteenId !== $this->canteenId($user)) {
            abort(404, 'Not found.');
        }
    }

    protected function requireOpenSession(CanteenSession $session): void
    {
        if (! $session->isOpen()) {
            abort(409, 'This monthly session is closed and its ledgers are locked.');
        }
    }
}
