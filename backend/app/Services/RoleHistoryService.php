<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\RoleTerm;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Keeps the role history (role_terms) in step with the users table. It runs after every save of
 * an account, so a role handed over by the admin, by a scheduled handover or by a lapsed term is
 * written down the same way: the running term ends the day before the new one starts.
 */
class RoleHistoryService
{
    public function track(User $user): void
    {
        if ($user->canteen_id === null || ! in_array($user->role, [Role::MANAGER, Role::MEMBER], true)) {
            return;
        }

        $open = RoleTerm::query()
            ->where('user_id', $user->id)
            ->whereNull('ended_on')
            ->latest('started_on')
            ->latest('id')
            ->first();

        // a deactivated account's role ends the day it was switched off
        // a new row may not carry the column default yet: no status is the default, active
        if (($user->status ?? 'ACTIVE') !== 'ACTIVE') {
            if ($open !== null) {
                $this->close($open, ($user->deactivated_on ?? Carbon::today())->copy());
            }

            return;
        }

        $role = $user->role->value;
        $plannedEnd = $user->role === Role::MANAGER ? $user->role_ends_on : null;

        if ($open !== null && $open->role === $role) {
            if ($open->planned_end_on?->toDateString() !== $plannedEnd?->toDateString()) {
                $open->forceFill(['planned_end_on' => $plannedEnd])->save();
            }

            return;
        }

        // a switched-on account starts again the day it came back, not on its old start day
        $starts = $user->wasChanged('status') || $user->role_started_on === null
            ? Carbon::today()
            : $user->role_started_on->copy();

        if ($open !== null) {
            if ($starts->lessThanOrEqualTo($open->started_on)) {
                // the old role never ran a full day before this one took over
                $open->delete();
            } else {
                $this->close($open, $starts->copy()->subDay());
            }
        }

        RoleTerm::query()->create([
            'canteen_id' => $user->canteen_id,
            'user_id' => $user->id,
            'role' => $role,
            'started_on' => $starts,
            'planned_end_on' => $plannedEnd,
        ]);
    }

    private function close(RoleTerm $term, Carbon $endsOn): void
    {
        if ($endsOn->lessThan($term->started_on)) {
            $endsOn = $term->started_on->copy();
        }

        $term->forceFill(['ended_on' => $endsOn, 'planned_end_on' => null])->save();
    }
}
