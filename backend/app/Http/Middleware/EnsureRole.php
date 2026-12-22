<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** BR-16 / BR-23: strict vertical role isolation, e.g. role:SUPER_ADMIN,ORG_ADMIN. */
class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $user = $request->user();

        if ($user === null) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        if (! in_array($user->role->value, $roles, true)) {
            return response()->json([
                'message' => 'Your role is not allowed to use this module.',
                'allowed_modules' => $user->modules(),
            ], 403);
        }

        return $next($request);
    }
}
