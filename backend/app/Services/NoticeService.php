<?php

namespace App\Services;

use App\Enums\NoticeScope;
use App\Enums\Role;
use App\Models\Canteen;
use App\Models\Notice;
use App\Models\NoticeRead;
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
                ->withExists(['reads as seen' => fn ($reads) => $reads->where('user_id', $user->id)])
                ->orderByDesc('created_at')
                ->get();
        }

        // BR-13: a canteen notice sent to one person reaches that person and whoever posted it; the
        // Org Admin sees every notice the canteen sent.
        $seesAll = $user->role === Role::ORG_ADMIN;

        return Notice::query()
            ->with(['poster:id,name', 'recipient:id,name', 'answers:id,reply_notice_id,subject'])
            // BR-13: whether this reader has opened it (the double tick on the board)
            ->withExists(['reads as seen' => fn ($reads) => $reads->where('user_id', $user->id)])
            ->where(function ($query) use ($user, $seesAll) {
                $query->where('scope', NoticeScope::PLATFORM_GLOBAL->value)
                    ->orWhere(function ($inner) use ($user) {
                        $inner->where('scope', NoticeScope::PLATFORM_TARGETED->value)
                            ->where('canteen_id', $user->canteen_id);
                    })
                    ->orWhere(function ($inner) use ($user, $seesAll) {
                        $inner->where('scope', NoticeScope::CANTEEN_INTERNAL->value)
                            ->where('canteen_id', $user->canteen_id);

                        if (! $seesAll) {
                            $inner->where(function ($mine) use ($user) {
                                $mine->whereNull('recipient_user_id')
                                    ->orWhere('recipient_user_id', $user->id)
                                    ->orWhere('posted_by', $user->id);
                            });
                        }
                    });
            })
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * BR-13: the reader opened a notice on their board. Only a notice the reader can see may be
     * marked; any other looks as if it does not exist (BR-16). Opening it twice keeps the first time.
     */
    public function markSeen(User $user, Notice $notice): bool
    {
        if (! $this->visibleFor($user)->contains('id', $notice->id)) {
            abort(404, 'Not found.');
        }

        NoticeRead::query()->firstOrCreate(
            ['notice_id' => $notice->id, 'user_id' => $user->id],
            ['seen_at' => now()],
        );

        return true;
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

    /**
     * Org Admin / Manager: canteen internal notice (BR-13), to everyone in the canteen or, with a
     * recipient, to one member or the manager of this canteen.
     */
    public function postCanteenNotice(User $actor, array $data): Notice
    {
        if ($actor->canteen_id === null) {
            throw ValidationException::withMessages(['canteen' => ['No canteen is attached to this account.']]);
        }

        $recipientId = $data['recipient_user_id'] ?? null;

        if ($recipientId !== null) {
            $onRoster = User::query()
                ->whereKey($recipientId)
                ->where('canteen_id', $actor->canteen_id)
                ->whereIn('role', [Role::MEMBER->value, Role::MANAGER->value])
                ->exists();

            if (! $onRoster) {
                throw ValidationException::withMessages(['recipient_user_id' => ['Pick a member of this canteen.']]);
            }
        }

        return Notice::query()->create([
            'canteen_id' => $actor->canteen_id,
            'posted_by' => $actor->id,
            'recipient_user_id' => $recipientId,
            'poster_role' => $actor->role->value,
            'scope' => NoticeScope::CANTEEN_INTERNAL->value,
            'title' => $data['title'],
            'body' => $data['body'],
        ]);
    }
}
