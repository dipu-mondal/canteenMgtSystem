<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Account Settings: a dining member (Member or Manager) reaches nothing else until their
 * profile is saved once. The Org Admin and the Super Admin are not dining members and pass.
 */
class EnsureProfileCompleted
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user !== null && $user->needsProfile()) {
            return response()->json([
                'message' => 'Complete your account settings to unlock the other menus.',
                'redirect' => '/member/account',
                'profile_completed' => false,
            ], 403);
        }

        return $next($request);
    }
}
