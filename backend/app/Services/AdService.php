<?php

namespace App\Services;

use App\Enums\AdScope;
use App\Models\Advertisement;
use App\Models\Canteen;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

/** BR-21 / BR-22 two-tier advertising engine. */
class AdService
{
    /**
     * BR-22 priority queue: PLATFORM (Super Admin) always first, then the canteen
     * scoped ORGANIZATION ads of the viewer's own canteen. Other tenants never leak.
     */
    public function activeFor(?User $viewer, ?Carbon $now = null): Collection
    {
        $now ??= Carbon::now();

        $platform = Advertisement::query()
            ->currentlyActive($now)
            ->where('scope', AdScope::PLATFORM->value);

        if ($viewer === null || $viewer->isSuperAdmin()) {
            return $platform->queueOrder()->get();
        }

        $organisation = Advertisement::query()
            ->currentlyActive($now)
            ->where('scope', AdScope::ORGANIZATION->value)
            ->where('canteen_id', $viewer->canteen_id);

        return $platform->get()
            ->concat($organisation->queueOrder()->get())
            ->sortBy(fn (Advertisement $ad, int $index) => [$ad->scope->queueWeight(), -$ad->priority, $index])
            ->values();
    }

    public function create(User $actor, array $data): Advertisement
    {
        $scope = $actor->isSuperAdmin() ? AdScope::PLATFORM : AdScope::ORGANIZATION;

        if ($scope === AdScope::ORGANIZATION && $actor->canteen_id === null) {
            throw ValidationException::withMessages(['canteen' => ['No canteen is attached to this account.']]);
        }

        return Advertisement::query()->create([
            'scope' => $scope->value,
            'canteen_id' => $scope === AdScope::ORGANIZATION ? $actor->canteen_id : null,
            'title' => $data['title'],
            'body' => $data['body'] ?? null,
            'image_url' => $data['image_url'] ?? null,
            'target_url' => $data['target_url'] ?? null,
            'priority' => (int) ($data['priority'] ?? 0),
            'starts_at' => $data['starts_at'] ?? null,
            'ends_at' => $data['ends_at'] ?? null,
            'is_active' => (bool) ($data['is_active'] ?? true),
            'created_by' => $actor->id,
        ]);
    }

    /**
     * An Org Admin's pop-up ad from an uploaded image: stored on the public disk, and made the one
     * active ad of the canteen, so the newest upload is the one everyone sees.
     */
    public function upload(User $actor, string $title, UploadedFile $image): Advertisement
    {
        if ($actor->canteen_id === null) {
            throw ValidationException::withMessages(['canteen' => ['No canteen is attached to this account.']]);
        }

        $ad = Advertisement::query()->create([
            'scope' => AdScope::ORGANIZATION->value,
            'canteen_id' => $actor->canteen_id,
            'title' => $title,
            'image_path' => $image->store("ads/{$actor->canteen_id}", 'public'),
            'priority' => 0,
            'is_active' => false,
            'created_by' => $actor->id,
        ]);

        return $this->activate($ad, $actor);
    }

    /** One ad at a time per canteen: this one goes on, and every other ad of the canteen goes off. */
    public function activate(Advertisement $ad, User $actor): Advertisement
    {
        $this->assertManageable($ad, $actor);

        DB::transaction(function () use ($ad) {
            Advertisement::query()
                ->where('scope', AdScope::ORGANIZATION->value)
                ->where('canteen_id', $ad->canteen_id)
                ->whereKeyNot($ad->id)
                ->update(['is_active' => false]);
            $ad->forceFill(['is_active' => true])->save();
        });

        return $ad->refresh();
    }

    public function update(Advertisement $ad, User $actor, array $data): Advertisement
    {
        $this->assertManageable($ad, $actor);

        $ad->fill(array_filter([
            'title' => $data['title'] ?? null,
            'body' => $data['body'] ?? null,
            'image_url' => $data['image_url'] ?? null,
            'target_url' => $data['target_url'] ?? null,
        ], fn ($v) => $v !== null));

        if (array_key_exists('priority', $data)) {
            $ad->priority = (int) $data['priority'];
        }

        if (array_key_exists('starts_at', $data)) {
            $ad->starts_at = $data['starts_at'];
        }

        if (array_key_exists('ends_at', $data)) {
            $ad->ends_at = $data['ends_at'];
        }

        if (array_key_exists('is_active', $data)) {
            $ad->is_active = (bool) $data['is_active'];
        }

        $ad->save();

        return $ad->refresh();
    }

    public function delete(Advertisement $ad, User $actor): void
    {
        $this->assertManageable($ad, $actor);

        // an uploaded picture goes with its ad, so storage keeps no orphan images
        if ($ad->image_path !== null) {
            Storage::disk('public')->delete($ad->image_path);
        }

        $ad->delete();
    }

    /** BR-16: an org admin may only touch ads of their own canteen. */
    public function assertManageable(Advertisement $ad, User $actor): void
    {
        if ($actor->isSuperAdmin()) {
            if ($ad->scope !== AdScope::PLATFORM) {
                abort(403, 'The platform admin cannot edit canteen-scoped advertisements.');
            }

            return;
        }

        if ($ad->scope !== AdScope::ORGANIZATION || $ad->canteen_id !== $actor->canteen_id) {
            // BR-16: never reveal that another organization's row exists.
            abort(404, 'This advertisement belongs to another organization.');
        }
    }

    public function listFor(User $actor)
    {
        if ($actor->isSuperAdmin()) {
            return Advertisement::query()->where('scope', AdScope::PLATFORM->value)->queueOrder()->get();
        }

        return Advertisement::query()
            ->where('scope', AdScope::ORGANIZATION->value)
            ->where('canteen_id', $actor->canteen_id)
            ->queueOrder()
            ->get();
    }

    public function forCanteen(Canteen $canteen): Collection
    {
        return Advertisement::query()
            ->where('scope', AdScope::ORGANIZATION->value)
            ->where('canteen_id', $canteen->id)
            ->queueOrder()
            ->get();
    }
}
