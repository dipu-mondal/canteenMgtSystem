<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/** Shared login/me payload so every module agrees on routing gates (8.2 / 8.3). */
class SessionPayloadService
{
    public function __construct(
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly SubscriptionBillingService $billing,
    ) {}

    public function for(User $user): array
    {
        $canteen = $user->canteen;
        $mustReset = (bool) $user->must_change_credentials;

        return [
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'login_id' => $user->login_id,
                'email' => $user->email,
                'phone' => $user->phone,
                'role' => $user->role->value,
                'canteen_id' => $user->canteen_id,
                'canteen_name' => $canteen?->name,
                'canteen_slogan' => $canteen?->slogan,
                'canteen_logo' => $canteen?->logoUrl(),
                'canteen_initial' => $canteen?->initial(),
            ],
            'must_change_credentials' => $mustReset,
            // BR-25: modules stay locked until the temporary credentials are replaced.
            'allowed_modules' => $mustReset ? [] : $user->role->modules(),
            'setup_completed' => $canteen?->setup_completed ?? true,
            'dashboard' => $this->dashboardPath($user),
            'subscription' => $this->subscription($user, $canteen),
        ];
    }

    public function dashboardPath(User $user): string
    {
        if ($user->must_change_credentials) {
            return '/first-login-setup';
        }

        if ($user->isOrgAdmin() && ! ($user->canteen?->setup_completed ?? true)) {
            return '/admin/setup';
        }

        if ($user->canteen !== null && $this->lifecycle->isLockedOut($user->canteen)) {
            return '/suspended';
        }

        return $user->role->dashboardPath();
    }

    public function subscription(User $user, mixed $canteen): ?array
    {
        if ($canteen === null) {
            return null;
        }

        $banner = $this->lifecycle->banner($canteen);

        return $banner + [
            'billing' => [
                'paid_amount' => $this->billing->billingSummary($canteen)['paid_amount'],
                'last_paid_at' => $this->billing->billingSummary($canteen)['last_paid_at'],
                'expires_at' => $this->billing->billingSummary($canteen)['expires_at'],
            ],
        ];
    }

    /** Suspension response body used by the login guard and tenant middleware. */
    public function suspensionPayload(User $user, string $message): array
    {
        $canteen = $user->canteen;

        return [
            'message' => $message,
            'redirect' => '/suspended',
            'subscription_status' => $canteen === null ? null : $this->lifecycle->resolve($canteen)->value,
            'account_state' => $canteen?->account_state->value,
            'subscription_expires_at' => $canteen?->subscription_expires_at?->toIso8601String(),
            'billing' => $canteen === null ? null : [
                'paid_amount' => $this->billing->billingSummary($canteen)['paid_amount'],
                'last_paid_at' => $this->billing->billingSummary($canteen)['last_paid_at'],
                'expires_at' => $this->billing->billingSummary($canteen)['expires_at'],
            ],
        ];
    }

    public function verify(User $user, string $password): bool
    {
        if (! Hash::check($password, (string) $user->password)) {
            throw ValidationException::withMessages([
                'login_id' => ['These credentials do not match our records.'],
            ]);
        }

        return true;
    }
}
