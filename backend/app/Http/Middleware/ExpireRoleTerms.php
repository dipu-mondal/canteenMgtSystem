<?php

namespace App\Http\Middleware;

use App\Services\RoleTermService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Role delegation: a manager whose term has run out goes back to member before anything else in
 * the request reads their role, so the day after the To date they no longer reach the manager
 * module. Every signed-in request ends the lapsed terms of the caller's own canteen, which also
 * keeps the Org Admin's roster right; the nightly roles:expire run covers canteens nobody opened.
 */
class ExpireRoleTerms
{
    public function __construct(private readonly RoleTermService $terms) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user !== null && $user->canteen_id !== null) {
            $ended = $this->terms->settle($user->canteen_id);

            if (in_array($user->id, $ended, true)) {
                $user->refresh();
            }
        }

        return $next($request);
    }
}
