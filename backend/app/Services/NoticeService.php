<?php

namespace App\Services;

use App\Enums\NoticeScope;
use App\Models\Canteen;
use App\Models\Notice;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

/** BR-13 canteen internal notices + BR-18 Super Admin platform notices. */
class NoticeService
{
    public function visibleFor(User $user): Collection
    {
        if ($user->isSuperAdmin()) {
            // BR-16: the platform sees its own notices only, never canteen-internal ones.
            return Notice::query()
                ->whereIn('scope', [
                    NoticeScope::PLATFORM_GLOBAL->value,
                    NoticeScope::PLATFORM_TARGETED->value,
                ])
                ->orderByDesc('created_at')
                ->get();
        }

        return Notice::query()
            ->where(function ($query) use ($user) {
                $query->where('scope', NoticeScope::PLATFORM_GLOBAL->value)
                    ->orWhere(function ($inner) use ($user) {
                        $inner->whereIn('scope', [
                            NoticeScope::PLATFORM_TARGETED->value,
                            NoticeScope::CANTEEN_INTERNAL->value,
                        ])->where('canteen_id', $user->canteen_id);
                    });
            })
            ->orderByDesc('created_at')
            ->get();
    }

    /** Super Admin: platform-wide or targeted to one tenant (BR-18). */
    public function postPlatformNotice(User $actor, array $data): Notice
    {
        $scope = isset($data['canteen_id']) && $data['canteen_id'] !== null
            ? NoticeScope::PLATFORM_TARGETED
            : NoticeScope::PLATFORM_GLOBAL;

        if ($scope === NoticeScope::PLATFORM_TARGETED && Canteen::query()->whereKey($data['canteen_id'])->doesntExist()) {
            throw ValidationException::withMessages(['canteen_id' => ['Unknown organization.']]);
        }

        return Notice::query()->create([
            'canteen_id' => $scope === NoticeScope::PLATFORM_TARGETED ? (int) $data['canteen_id'] : null,
            'posted_by' => $actor->id,
            'poster_role' => $actor->role->value,
            'scope' => $scope->value,
            'title' => $data['title'],
            'body' => $data['body'],
        ]);
    }

    /** Org Admin / Manager: canteen internal notice (BR-13). */
    public function postCanteenNotice(User $actor, array $data): Notice
    {
        if ($actor->canteen_id === null) {
            throw ValidationException::withMessages(['canteen' => ['No canteen is attached to this account.']]);
        }

        return Notice::query()->create([
            'canteen_id' => $actor->canteen_id,
            'posted_by' => $actor->id,
            'poster_role' => $actor->role->value,
            'scope' => NoticeScope::CANTEEN_INTERNAL->value,
            'title' => $data['title'],
            'body' => $data['body'],
        ]);
    }
}
