<?php

use App\Http\Middleware\CheckSubscriptionAccess;
use App\Http\Middleware\EnsureCredentialsUpdated;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\EnsureSetupCompleted;
use App\Http\Middleware\EnsureTenantAccess;
use App\Http\Middleware\ExpireRoleTerms;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => EnsureRole::class,
            'tenant' => EnsureTenantAccess::class,
            'credentials' => EnsureCredentialsUpdated::class,
            'setup' => EnsureSetupCompleted::class,
            'subscription' => CheckSubscriptionAccess::class,
            'role-term' => ExpireRoleTerms::class,
        ]);
    })
    ->withSchedule(function (Schedule $schedule): void {
        // BR-17: nightly lifecycle evaluation (grace -> restricted -> suspended).
        $schedule->command('subscriptions:evaluate')->dailyAt('00:05');
        // Role delegation: a manager's term ends the day after its To date.
        $schedule->command('roles:expire')->dailyAt('00:01');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
