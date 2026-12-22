<?php

namespace App\Services;

use App\Enums\AccountState;
use App\Enums\Role;
use App\Enums\SessionStatus;
use App\Enums\SubscriptionStatus;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** BR-16 / BR-17: Super Admin provisions a tenant with a one-year free window. */
class TenantService
{
    public function __construct(
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly MealSlotDefaults $defaults,
    ) {}

    /**
     * BR-16 / BR-17: opens a tenant with its first admin and a one-year free window.
     * The Super Admin module calls this, and so does the public sign-up form, which has no
     * signed-in actor behind it - hence the optional caller.
     */
    public function createCanteen(array $data, ?User $superAdmin = null): array
    {
        return DB::transaction(function () use ($data) {
            $now = Carbon::now();

            $canteen = Canteen::query()->create([
                'name' => $data['name'],
                'slogan' => $data['slogan'] ?? null,
                'address' => $data['address'] ?? null,
                'phone' => $data['phone'] ?? null,
                'setup_completed' => false,
                'free_until' => $now->copy()->addYear(),
                'subscription_status' => SubscriptionStatus::FREE_WINDOW->value,
                'account_state' => AccountState::ACTIVE->value,
            ]);

            $admin = User::query()->create([
                'canteen_id' => $canteen->id,
                // no admin name is asked for: the account goes by the login id it was opened with
                'name' => $data['admin_login_id'],
                'login_id' => $data['admin_login_id'],
                'email' => $data['admin_email'] ?? null,
                'phone' => $data['admin_phone'] ?? null,
                'password' => $data['admin_password'],
                'role' => Role::ORG_ADMIN->value,
                'status' => 'ACTIVE',
                'must_change_credentials' => false,
            ]);

            return ['canteen' => $canteen->refresh(), 'admin' => $admin->refresh()];
        });
    }

    /** BR-02: opening a monthly session, manager designated by the org admin. */
    public function openSession(Canteen $canteen, array $data): CanteenSession
    {
        $monthYear = $data['month_year'] ?? Carbon::now()->format('Y-m');

        if (! preg_match('/^\d{4}-\d{2}$/', $monthYear)) {
            throw ValidationException::withMessages(['month_year' => ['Use the YYYY-MM format.']]);
        }

        $exists = CanteenSession::query()
            ->where('canteen_id', $canteen->id)
            ->where('month_year', $monthYear)
            ->exists();

        if ($exists) {
            throw ValidationException::withMessages(['month_year' => ['A session already exists for '.$monthYear.'.']]);
        }

        $managerId = $data['manager_user_id'] ?? null;

        if ($managerId !== null) {
            $manager = User::query()->where('canteen_id', $canteen->id)->whereKey($managerId)->first();

            if ($manager === null || $manager->role !== Role::MANAGER) {
                throw ValidationException::withMessages(['manager_user_id' => ['Pick a Manager of this organization.']]);
            }
        }

        return CanteenSession::query()->create([
            'canteen_id' => $canteen->id,
            'month_year' => $monthYear,
            'manager_user_id' => $managerId,
            'breakfast_rate' => $data['breakfast_rate'] ?? 0,
            'lunch_rate' => $data['lunch_rate'] ?? 0,
            'dinner_rate' => $data['dinner_rate'] ?? 0,
            'cutoffs_json' => $data['cutoffs_json'] ?? $this->defaults->cutoffs(),
            'status' => SessionStatus::OPEN->value,
        ]);
    }
}
