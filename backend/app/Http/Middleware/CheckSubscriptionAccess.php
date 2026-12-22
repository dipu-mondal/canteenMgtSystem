<?php

namespace App\Http\Middleware;

use App\Services\SubscriptionLifecycleService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** BR-14 / BR-17: report APIs answer 403 Payment Required in phases 3 and 4. */
class CheckSubscriptionAccess
{
    public function __construct(private readonly SubscriptionLifecycleService $lifecycle) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null || $user->isSuperAdmin()) {
            return $next($request);
        }

        $canteen = $user->canteen;

        if ($canteen === null) {
            return $next($request);
        }

        $status = $this->lifecycle->sync($canteen);

        if ($status->blocksReports()) {
            return response()->json([
                'message' => 'Reports are blocked until the subscription is renewed (Payment Required).',
                'subscription_status' => $status->value,
                'reports_blocked' => true,
                'redirect' => '/admin/billing',
            ], 403);
        }

        return $next($request);
    }
}
