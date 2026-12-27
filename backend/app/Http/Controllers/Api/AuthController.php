<?php

namespace App\Http\Controllers\Api;

use App\Enums\AccountState;
use App\Enums\Role;
use App\Models\User;
use App\Services\CredentialService;
use App\Services\RoleTermService;
use App\Services\SessionPayloadService;
use App\Services\SubscriptionLifecycleService;
use App\Services\TenantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends ApiController
{
    public function __construct(
        private readonly SessionPayloadService $payload,
        private readonly SubscriptionLifecycleService $lifecycle,
        private readonly CredentialService $credentials,
        private readonly TenantService $tenants,
        private readonly RoleTermService $terms,
    ) {}

    /** BR-23 / BR-25: login id + password, then the module router payload. */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'login_id' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        // the hint sheet behind each leading icon is the rule this door keeps too;
        // the first box also takes an email address, so an @ sign is not refused here
        $loginId = trim($data['login_id']);
        $problems = [];

        foreach ($this->credentials->loginProblems($loginId) as $problem) {
            $problems['login_id'][] = $problem;
        }

        foreach ($this->credentials->passwordProblems($data['password']) as $problem) {
            $problems['password'][] = $problem;
        }

        if ($problems !== []) {
            throw ValidationException::withMessages($problems);
        }

        // a login id, or the email address the canteen admin was registered with
        $user = User::query()
            ->where('login_id', $loginId)
            ->orWhere('email', $loginId)
            ->first();

        if ($user === null || ! Hash::check($data['password'], (string) $user->password)) {
            throw ValidationException::withMessages([
                'login_id' => ['These credentials do not match our records.'],
            ]);
        }

        if ($user->status !== 'ACTIVE') {
            return response()->json([
                'message' => 'This user account is inactive. Contact your Organization Admin.',
            ], 403);
        }

        $canteen = $user->canteen;

        if ($canteen !== null) {
            if (in_array($canteen->account_state, [AccountState::DISABLED, AccountState::DEACTIVATED], true)) {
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
        }

        // a due handover or a lapsed term is settled first, so the account signs in as what it now is
        if ($user->canteen_id !== null) {
            $this->terms->settle($user->canteen_id);
            $user->refresh();
        }

        $token = $user->createToken('api-'.Role::from($user->role->value)->value)->plainTextToken;

        return response()->json(['token' => $token] + $this->payload->for($user->refresh()));
    }

    /**
     * BR-16 / BR-17 / BR-24: the create-canteen page opens a tenant and its first admin.
     * The admin picks their own credentials here, so no temporary-credential reset is due
     * (BR-25) and the one-year free window starts today (BR-17). The response is the same
     * payload the unified portal returns, so the new admin lands on the setup gate (BR-01).
     */
    public function registerCanteen(Request $request): JsonResponse
    {
        // the login id is compared as typed: trim it before the taken-check, not after
        $request->merge(['admin_login_id' => trim((string) $request->input('admin_login_id'))]);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'slogan' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'admin_login_id' => ['required', 'string', 'min:4', 'max:60', 'regex:/^[A-Za-z0-9._-]+$/', 'unique:users,login_id'],
            'admin_email' => ['nullable', 'email', 'max:190', 'unique:users,email'],
            'admin_phone' => ['nullable', 'string', 'max:40'],
            'admin_password' => ['required', 'string'],
        ]);

        // the login id sheet the page shows is the sign-in sheet: no email, no space
        $loginIdProblems = $this->credentials->loginIdProblems($data['admin_login_id']);

        if ($loginIdProblems !== []) {
            throw ValidationException::withMessages(['admin_login_id' => $loginIdProblems]);
        }

        $problems = $this->credentials->passwordProblems($data['admin_password']);

        if ($problems !== []) {
            throw ValidationException::withMessages(['admin_password' => $problems]);
        }

        $created = $this->tenants->createCanteen($data);
        $admin = $created['admin'];

        $token = $admin->createToken('api-'.Role::ORG_ADMIN->value)->plainTextToken;

        return response()->json(['token' => $token] + $this->payload->for($admin->refresh()), 201);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json($this->payload->for($request->user()));
    }

    /** BR-25: replace both temporary credentials, then unlock the modules. */
    public function completeFirstLogin(Request $request): JsonResponse
    {
        $user = $request->user();

        // BR-25: the reset only ever applies to the signed-in account that still carries
        // temporary credentials. Nobody may rewrite another account's login id.
        if (! $user->must_change_credentials) {
            abort(403, 'This account has no pending first-login credential reset.');
        }

        $data = $request->validate([
            'login_id' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = $this->credentials->completeFirstLogin($user, $data['login_id'], $data['password']);

        return response()->json($this->payload->for($user->refresh()));
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->user()->currentAccessToken();

        if ($token !== null) {
            $token->delete();
        }

        return response()->json(['message' => 'Signed out.']);
    }
}
