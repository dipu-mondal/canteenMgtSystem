<?php

use App\Http\Controllers\Api\AdminBazarCategoryController;
use App\Http\Controllers\Api\AdminBazarItemController;
use App\Http\Controllers\Api\AdminBazarUnitController;
use App\Http\Controllers\Api\AdminBillingController;
use App\Http\Controllers\Api\AdminMealSettingsController;
use App\Http\Controllers\Api\AdminSetupController;
use App\Http\Controllers\Api\AdminStaffController;
use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AdvertisementController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\FixedCostController;
use App\Http\Controllers\Api\ManagerOpsController;
use App\Http\Controllers\Api\ManagerStaffController;
use App\Http\Controllers\Api\MemberModuleController;
use App\Http\Controllers\Api\MemberProfileController;
use App\Http\Controllers\Api\ManagerMessageController;
use App\Http\Controllers\Api\NoticeController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\SessionController;
use App\Http\Controllers\Api\SuperAdminController;
use Illuminate\Support\Facades\Route;

Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:30,1');
// BR-16 / BR-17: the create-canteen page signs a new tenant up without a session
Route::post('auth/register-canteen', [AuthController::class, 'registerCanteen'])->middleware('throttle:10,1');

Route::middleware(['auth:sanctum', 'role-term'])->group(function () {
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::get('auth/me', [AuthController::class, 'me']);

    // Account Settings: the one page a dining member reaches before the profile is saved.
    Route::prefix('member')->middleware(['tenant', 'role:MANAGER,MEMBER'])->group(function () {
        Route::get('profile', [MemberProfileController::class, 'show']);
        Route::put('profile', [MemberProfileController::class, 'update']);
        Route::post('photo', [MemberProfileController::class, 'uploadPhoto']);
        Route::put('password', [MemberProfileController::class, 'changePassword']);
    });

    // BR-17/BT-20 (tenant access) gates every module route, and a Member or Manager whose
    // profile was never saved reaches none of them (Account Settings).
    Route::middleware(['tenant', 'profile'])->group(function () {
        Route::get('dashboard', [DashboardController::class, 'index']);

        Route::get('notices', [NoticeController::class, 'index']);
        Route::post('notices/{notice}/seen', [NoticeController::class, 'seen']);
        Route::get('advertisements/active', [AdvertisementController::class, 'active']);

        // ---------- Super Admin module (BR-16, BR-18, BR-20) ----------
        Route::prefix('super-admin')->middleware('role:SUPER_ADMIN')->group(function () {
            Route::get('canteens', [SuperAdminController::class, 'index']);
            Route::post('canteens', [SuperAdminController::class, 'store']);
            Route::get('canteens/{canteen}', [SuperAdminController::class, 'show']);
            Route::patch('canteens/{canteen}/lifecycle', [SuperAdminController::class, 'updateLifecycle']);
            Route::post('canteens/{canteen}/subscription-payments', [SuperAdminController::class, 'recordCashPayment']);
            Route::get('revenue', [SuperAdminController::class, 'revenue']);

            Route::post('notices', [NoticeController::class, 'storePlatform']);

            Route::get('advertisements', [AdvertisementController::class, 'index']);
            Route::post('advertisements', [AdvertisementController::class, 'store']);
            Route::patch('advertisements/{advertisement}', [AdvertisementController::class, 'update']);
            Route::delete('advertisements/{advertisement}', [AdvertisementController::class, 'destroy']);
        });

        // ---------- Organization Admin module (BR-01) ----------
        Route::prefix('admin')->middleware('role:ORG_ADMIN')->group(function () {
            Route::get('setup', [AdminSetupController::class, 'show']);
            Route::put('setup', [AdminSetupController::class, 'update']);
            Route::post('logo', [AdminSetupController::class, 'uploadLogo']);
            Route::get('notices', [NoticeController::class, 'adminIndex']);
            Route::delete('notices/{notice}', [NoticeController::class, 'destroy']);

            Route::middleware('setup')->group(function () {
                Route::get('sessions', [SessionController::class, 'index']);
                Route::post('sessions', [SessionController::class, 'store']);
                Route::get('sessions/{session}', [SessionController::class, 'show']);
                Route::patch('sessions/{session}', [SessionController::class, 'update']);
                Route::post('sessions/{session}/close', [SessionController::class, 'close']);

                Route::get('users', [AdminUserController::class, 'index']);
                Route::post('users', [AdminUserController::class, 'store']);
                Route::patch('users/{user}', [AdminUserController::class, 'update']);
                Route::post('users/{user}/reset-password', [AdminUserController::class, 'resetPassword']);

                Route::get('staff', [AdminStaffController::class, 'index']);
                Route::post('staff', [AdminStaffController::class, 'store']);
                Route::patch('staff/{id}', [AdminStaffController::class, 'update'])->whereNumber('id');

                Route::get('bazar-items', [AdminBazarItemController::class, 'index']);
                Route::post('bazar-items', [AdminBazarItemController::class, 'store']);
                Route::put('bazar-items/{id}', [AdminBazarItemController::class, 'update'])->whereNumber('id');
                Route::delete('bazar-items/{id}', [AdminBazarItemController::class, 'destroy'])->whereNumber('id');
                Route::get('bazar-units', [AdminBazarUnitController::class, 'index']);
                Route::post('bazar-units', [AdminBazarUnitController::class, 'store']);
                Route::put('bazar-units/{id}', [AdminBazarUnitController::class, 'update'])->whereNumber('id');
                Route::delete('bazar-units/{id}', [AdminBazarUnitController::class, 'destroy'])->whereNumber('id');
                Route::get('bazar-categories', [AdminBazarCategoryController::class, 'index']);
                Route::post('bazar-categories', [AdminBazarCategoryController::class, 'store']);
                Route::put('bazar-categories/{id}', [AdminBazarCategoryController::class, 'update'])->whereNumber('id');
                Route::delete('bazar-categories/{id}', [AdminBazarCategoryController::class, 'destroy'])->whereNumber('id');

                Route::get('meal-settings', [AdminMealSettingsController::class, 'show']);
                Route::put('meal-settings', [AdminMealSettingsController::class, 'update']);

                Route::get('billing', [AdminBillingController::class, 'show']);
                Route::post('billing/pay', [AdminBillingController::class, 'pay']);

                Route::post('notices', [NoticeController::class, 'storeCanteen']);

                Route::get('advertisements', [AdvertisementController::class, 'index']);
                Route::post('advertisements', [AdvertisementController::class, 'store']);
                Route::post('advertisements/upload', [AdvertisementController::class, 'upload']);
                Route::post('advertisements/{advertisement}/activate', [AdvertisementController::class, 'activate']);
                Route::patch('advertisements/{advertisement}', [AdvertisementController::class, 'update']);
                Route::delete('advertisements/{advertisement}', [AdvertisementController::class, 'destroy']);
            });
        });

        // ---------- Manager module (BR-06, BR-08, BR-11) ----------
        Route::prefix('manager')->middleware('role:MANAGER')->group(function () {
            Route::get('meals', [ManagerOpsController::class, 'meals']);
            Route::get('members', [ManagerOpsController::class, 'members']);
            Route::post('meals/accept', [ManagerOpsController::class, 'acceptMeals']);
            Route::post('bookings/{booking}/cancel', [ManagerOpsController::class, 'cancelBooking']);

            Route::get('bazar', [ManagerOpsController::class, 'bazarIndex']);
            Route::post('bazar', [ManagerOpsController::class, 'bazarStore']);
            Route::delete('bazar/{bazarExpense}', [ManagerOpsController::class, 'bazarDestroy']);

            Route::get('deposits', [ManagerOpsController::class, 'depositIndex']);
            Route::post('deposits', [ManagerOpsController::class, 'depositStore']);

            Route::get('cash-in-hand', [ManagerOpsController::class, 'cashInHand']);

            // Staff salary: the admin adds the staff, the manager sets their pay.
            Route::get('staff', [ManagerStaffController::class, 'index']);
            Route::patch('staff/{id}', [ManagerStaffController::class, 'update'])->whereNumber('id');

            // BR-13: managers publish canteen-internal notices.
            Route::post('notices', [NoticeController::class, 'storeCanteen']);

            // BR-13: the manager's message box; a reply goes back as a personal notice.
            Route::get('messages', [ManagerMessageController::class, 'inbox']);
            Route::post('messages/{message}/read', [ManagerMessageController::class, 'markRead']);
            Route::post('messages/{message}/reply', [ManagerMessageController::class, 'reply']);
        });

        // ---------- Fixed costs: BR-09 (Org Admin + Manager) ----------
        Route::middleware('role:ORG_ADMIN,MANAGER')->group(function () {
            Route::get('fixed-costs', [FixedCostController::class, 'index']);
            Route::post('fixed-costs', [FixedCostController::class, 'store']);
            Route::delete('fixed-costs/{fixedCost}', [FixedCostController::class, 'destroy']);
        });

        // ---------- Member module (the Manager also gets it, BR-23) ----------
        Route::prefix('member')->middleware('role:MANAGER,MEMBER')->group(function () {
            Route::get('session', [MemberModuleController::class, 'session']);
            Route::get('bookings', [MemberModuleController::class, 'index']);
            Route::post('bookings', [MemberModuleController::class, 'store']);
            Route::delete('bookings/{booking}', [MemberModuleController::class, 'destroy']);
            Route::get('ledger', [MemberModuleController::class, 'ledger']);
            Route::get('deposits', [MemberModuleController::class, 'depositIndex']);
            Route::post('deposits', [MemberModuleController::class, 'depositStore']);
            // BR-13: a member reads notices and writes to the manager
            Route::get('messages', [ManagerMessageController::class, 'mine']);
            Route::post('messages', [ManagerMessageController::class, 'store']);
        });

        // ---------- Reports: BR-14, blocked by BR-17 phase 3/4 ----------
        Route::prefix('reports')->middleware('subscription')->group(function () {
            Route::get('canteen', [ReportController::class, 'canteen'])->middleware('role:ORG_ADMIN,MANAGER');
            Route::get('context', [ReportController::class, 'context'])->middleware('role:ORG_ADMIN,MANAGER');
            Route::get('meals', [ReportController::class, 'meals'])->middleware('role:ORG_ADMIN,MANAGER');
            Route::get('deposits', [ReportController::class, 'deposits'])->middleware('role:ORG_ADMIN,MANAGER');
            // the Org Admin's period reports: From and To days on every one
            Route::middleware('role:ORG_ADMIN')->group(function () {
                Route::get('transactions', [ReportController::class, 'transactions']);
                Route::get('payments', [ReportController::class, 'payments']);
                Route::get('managers', [ReportController::class, 'managers']);
                Route::get('roster-changes', [ReportController::class, 'rosterChanges']);
                Route::get('staff-tenure', [ReportController::class, 'staffTenure']);
            });
            Route::get('me', [ReportController::class, 'me'])->middleware('role:MANAGER,MEMBER');
        });
    });
});
