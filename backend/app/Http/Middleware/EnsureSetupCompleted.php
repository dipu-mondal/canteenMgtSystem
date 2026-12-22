<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** BR-01: the Org Admin dashboard stays locked until setup is completed. */
class EnsureSetupCompleted
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user !== null && $user->isOrgAdmin() && ! ($user->canteen?->setup_completed ?? false)) {
            return response()->json([
                'message' => 'Complete the organization setup before using the admin module.',
                'redirect' => '/admin/setup',
                'setup_completed' => false,
            ], 403);
        }

        return $next($request);
    }
}
