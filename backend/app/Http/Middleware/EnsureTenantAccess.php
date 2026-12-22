<?php

namespace App\Http\Middleware;

use App\Enums\AccountState;
use App\Services\SessionPayloadService;
use App\Services\SubscriptionLifecycleService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * BR-17 phase 4 + BR-20: a suspended / blocked / disabled tenant cannot reach
 * any module API, no matter which role the token belongs to.
 */
class EnsureTenantAccess
{
    public function __construct(
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly SessionPayloadService $payload,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if ($user->isSuperAdmin()) {
            return $next($request);
        }

        $canteen = $user->canteen;

        if ($canteen === null) {
            return response()->json(['message' => 'This account has no organization attached.'], 403);
        }

        if ($canteen->account_state === AccountState::DISABLED || $canteen->account_state === AccountState::DEACTIVATED) {
            return response()->json([
                'message' => 'This organization account is '.strtolower($canteen->account_state->value).'.',
                'account_state' => $canteen->account_state->value,
                'redirect' => '/suspended',
            ], 403);
        }

        $status = $this->lifecycle->sync($canteen);

        if ($status->blocksLogin()) {
            return response()->json(
                $this->payload->suspensionPayload($user, 'Access is suspended until the subscription is renewed.'),
                403
            );
        }

        return $next($request);
    }
}
