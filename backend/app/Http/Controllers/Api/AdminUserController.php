<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Models\CanteenSession;
use App\Models\SessionMember;
use App\Models\User;
use App\Services\CredentialService;
use App\Services\FixedCostService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** BR-02 roster, BR-10 mid-month join/leave, BR-25 temporary credentials. */
class AdminUserController extends ApiController
{
    public function __construct(
        private readonly CredentialService $credentials,
        private readonly FixedCostService $fixedCosts,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());
        $session = CanteenSession::query()->where('canteen_id', $canteenId)->orderByDesc('month_year')->first();

        $roster = $session === null
            ? collect()
            : $session->sessionMembers()->get()->keyBy('user_id');

        $users = User::query()
            ->where('canteen_id', $canteenId)
            ->orderBy('role')
            ->orderBy('name')
            ->get()
            ->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'login_id' => $u->login_id,
                'role' => $u->role->value,
                'status' => $u->status,
                'must_change_credentials' => $u->must_change_credentials,
                'phone' => $u->phone,
                'session_membership' => ($m = $roster->get($u->id)) === null ? null : [
                    'session_id' => $m->session_id,
                    'joined_on' => $m->joined_on?->toDateString(),
                    'left_on' => $m->left_on?->toDateString(),
                    'is_active' => $m->is_active,
                ],
            ]);

        return response()->json([
            'users' => $users,
            'session' => $session === null ? null : [
                'id' => $session->id,
                'month_year' => $session->month_year,
            ],
        ]);
    }

    /** BR-25: the Org Admin creates the manager/member with temporary credentials. */
    public function store(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'role' => ['required', Rule::in([Role::MANAGER->value, Role::MEMBER->value])],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:190'],
        ]);

        $prefix = $data['role'] === Role::MANAGER->value ? 'MGR' : 'MEM';
        $loginId = $this->credentials->generateLoginId($prefix);
        $password = $this->credentials->generatePassword();

        $user = User::query()->create([
            'canteen_id' => $canteenId,
            'name' => $data['name'],
            'login_id' => $loginId,
            'password' => $password,
            'email' => $data['email'] ?? null,
            'phone' => $data['phone'] ?? null,
            'role' => $data['role'],
            'status' => 'ACTIVE',
            'must_change_credentials' => true,
        ]);

        $session = CanteenSession::query()
            ->where('canteen_id', $canteenId)
            ->where('status', 'OPEN')
            ->orderByDesc('month_year')
            ->first();

        // BR-02 / BR-10: new members join the open session roster immediately.
        if ($session !== null) {
            $this->fixedCosts->registerMember($session, $user);

            if ($data['role'] === Role::MANAGER->value && $session->manager_user_id === null) {
                $session->forceFill(['manager_user_id' => $user->id])->save();
            }
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'role' => $user->role->value,
                'login_id' => $user->login_id,
                'must_change_credentials' => true,
            ],
            'temporary_credentials' => ['login_id' => $loginId, 'password' => $password],
            'message' => 'Share these temporary credentials once. They must be replaced on first login.',
            'session' => $session === null ? null : ['id' => $session->id, 'month_year' => $session->month_year],
        ], 201);
    }

    public function update(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();
        $this->assertSameCanteen($actor, $user->canteen_id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);

        if ($user->isSuperAdmin() || $user->id === $actor->id && array_key_exists('status', $data)) {
            return response()->json(['message' => 'This user cannot be changed here.'], 403);
        }

        $user->fill($data)->save();

        // BR-10: removing a general member recalculates the fixed-cost share.
        if (($data['status'] ?? null) === 'INACTIVE') {
            $session = CanteenSession::query()
                ->where('canteen_id', $user->canteen_id)
                ->where('status', 'OPEN')
                ->orderByDesc('month_year')
                ->first();

            if ($session !== null) {
                $this->fixedCosts->deactivateMember($session, $user);
            }
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'status' => $user->status,
                'role' => $user->role->value,
            ],
        ]);
    }
}
