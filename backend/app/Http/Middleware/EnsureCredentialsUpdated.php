<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** BR-25: nothing is usable until the temporary credentials are replaced. */
class EnsureCredentialsUpdated
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user !== null && $user->must_change_credentials) {
            return response()->json([
                'message' => 'Replace your temporary login ID and password to unlock your dashboard.',
                'redirect' => '/first-login-setup',
                'must_change_credentials' => true,
            ], 403);
        }

        return $next($request);
    }
}
