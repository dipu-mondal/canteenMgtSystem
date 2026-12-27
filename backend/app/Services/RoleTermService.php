<?php

namespace App\Services;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Role delegation: every roster role has a term. A manager holds the role from its start day
 * through its last day (role_ends_on); the day after, the account goes back to member with a
 * term that starts that day. A future start is kept as a scheduled term until its start day,
 * when the handover happens: the scheduled account becomes manager and every other manager of
 * the canteen goes back to member from that day, so a canteen has one manager at a time (BR-02).
 */
class RoleTermService
{
    /**
     * Brings one canteen (or every canteen) up to date: due handovers first, then lapsed terms,
     * so a handover whose term has also run out ends straight after it starts.
     *
     * @return array<int, int> every account whose role changed
     */
    public function settle(?int $canteenId = null): array
    {
        return array_values(array_unique([
            ...$this->applyDueHandovers($canteenId),
            ...$this->expireEnded($canteenId),
        ]));
    }

    /**
     * Hands the manager role over on every scheduled start day that has come. An account that was
     * deactivated in the meantime cannot take the role: its handover is dropped.
     *
     * @return array<int, int> the accounts whose role changed
     */
    public function applyDueHandovers(?int $canteenId = null): array
    {
        $due = User::query()
            ->whereNotNull('scheduled_role_starts_on')
            ->whereDate('scheduled_role_starts_on', '<=', Carbon::today())
            ->when($canteenId !== null, fn ($query) => $query->where('canteen_id', $canteenId))
            ->orderBy('scheduled_role_starts_on')
            ->get();

        $changed = [];

        foreach ($due as $user) {
            $starts = $user->scheduled_role_starts_on->copy();
            $ends = $user->scheduled_role_ends_on?->copy();

            if ($user->status !== 'ACTIVE' || ! ($user->isMember() || $user->isManager())) {
                $user->forceFill(['scheduled_role_starts_on' => null, 'scheduled_role_ends_on' => null])->save();

                continue;
            }

            DB::transaction(function () use ($user, $starts, $ends, &$changed) {
                $others = User::query()
                    ->where('canteen_id', $user->canteen_id)
                    ->where('role', Role::MANAGER->value)
                    ->where('id', '!=', $user->id)
                    ->get();

                foreach ($others as $other) {
                    $other->forceFill([
                        'role' => Role::MEMBER->value,
                        'role_started_on' => $starts,
                        'role_ends_on' => null,
                    ])->save();
                    $changed[] = $other->id;
                }

                $user->forceFill([
                    'role' => Role::MANAGER->value,
                    'role_started_on' => $starts,
                    'role_ends_on' => $ends,
                    'scheduled_role_starts_on' => null,
                    'scheduled_role_ends_on' => null,
                ])->save();
                $changed[] = $user->id;
            });
        }

        return $changed;
    }

    /**
     * Ends every manager term whose last day is before today, for one canteen or for all.
     *
     * @return array<int, int> the accounts that went back to member
     */
    public function expireEnded(?int $canteenId = null): array
    {
        $lapsed = User::query()
            ->where('role', Role::MANAGER->value)
            ->whereNotNull('role_ends_on')
            ->whereDate('role_ends_on', '<', Carbon::today())
            ->when($canteenId !== null, fn ($query) => $query->where('canteen_id', $canteenId))
            ->get();

        foreach ($lapsed as $user) {
            $user->forceFill([
                'role' => Role::MEMBER->value,
                'role_started_on' => $user->role_ends_on->copy()->addDay(),
                'role_ends_on' => null,
            ])->save();
        }

        return $lapsed->pluck('id')->all();
    }
}
