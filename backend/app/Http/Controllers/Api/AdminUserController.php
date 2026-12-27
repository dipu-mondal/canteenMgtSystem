<?php

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\User;
use App\Services\CredentialService;
use App\Services\FixedCostService;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** BR-02 roster, BR-10 mid-month join/leave, BR-25 temporary credentials. */
class AdminUserController extends ApiController
{
    /**
     * Fields the edit sheet shows disabled. They are written once at creation; the update route
     * strips them before validation, so they never reach the rules or the query.
     */
    private const LOCKED_ON_UPDATE = ['name', 'first_name', 'last_name', 'login_id', 'password', 'nid'];

    public function __construct(
        private readonly CredentialService $credentials,
        private readonly FixedCostService $fixedCosts,
        private readonly SubscriptionLifecycleService $lifecycle,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());
        $session = CanteenSession::query()->where('canteen_id', $canteenId)->orderByDesc('month_year')->first();
        $coverage = $this->coverageEnd($canteenId);
        $handover = $this->handoverStarts($canteenId);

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
                'first_name' => $u->first_name,
                'last_name' => $u->last_name,
                'login_id' => $u->login_id,
                'role' => $u->role->value,
                'role_started_on' => $u->role_started_on?->toDateString(),
                'role_ends_on' => $this->roleEndsOn($u, $coverage, $handover),
                'scheduled_role_starts_on' => $u->scheduled_role_starts_on?->toDateString(),
                'scheduled_role_ends_on' => $u->scheduled_role_ends_on?->toDateString(),
                'deactivated_on' => $u->deactivated_on?->toDateString(),
                'status' => $u->status,
                'must_change_credentials' => $u->must_change_credentials,
                'phone' => $u->phone,
                'email' => $u->email,
                'nid' => $u->nid,
                'short_address' => $u->short_address,
                // when the account joined the roster; the page reads the newest account first
                'created_at' => $u->created_at?->toIso8601String(),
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

    /**
     * BR-25: the Org Admin creates the manager/member with temporary credentials.
     *
     * The Members Management form sends the name in two parts and makes phone and short address
     * required; the older single `name` payload still works so nothing that already posts it breaks.
     */
    public function store(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120', 'required_without:first_name'],
            'first_name' => ['nullable', 'string', 'max:80', 'required_without:name'],
            'last_name' => ['nullable', 'string', 'max:80', 'required_without:name'],
            'role' => ['required', Rule::in([Role::MANAGER->value, Role::MEMBER->value])],
            'phone' => ['nullable', 'string', 'max:40', 'required_with:first_name,last_name'],
            'email' => ['nullable', 'email', 'max:190', Rule::unique('users', 'email')],
            'nid' => ['nullable', 'string', 'max:40'],
            'short_address' => ['nullable', 'string', 'max:190', 'required_with:first_name,last_name'],
            'login_id' => ['nullable', 'string', 'max:60', Rule::unique('users', 'login_id')],
            'password' => ['nullable', 'string', 'max:60'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);

        $parts = array_key_exists('first_name', $data) || array_key_exists('last_name', $data);
        $name = $parts
            ? trim(($data['first_name'] ?? '').' '.($data['last_name'] ?? ''))
            : $data['name'];

        // the add sheet lets the Org Admin type the login id and the password; left empty, the
        // temporary pair the roster has always handed over is generated instead
        $typedLoginId = trim((string) ($data['login_id'] ?? ''));
        $typedPassword = (string) ($data['password'] ?? '');
        $problems = [];

        foreach ($typedLoginId === '' ? [] : $this->credentials->loginIdProblems($typedLoginId) as $problem) {
            $problems['login_id'][] = $problem;
        }

        foreach ($typedPassword === '' ? [] : $this->credentials->passwordProblems($typedPassword) as $problem) {
            $problems['password'][] = $problem;
        }

        if ($problems !== []) {
            throw ValidationException::withMessages($problems);
        }

        $prefix = $data['role'] === Role::MANAGER->value ? 'MGR' : 'MEM';
        $loginId = $typedLoginId !== '' ? $typedLoginId : $this->credentials->generateLoginId($prefix);
        $password = $typedPassword !== '' ? $typedPassword : $this->credentials->generatePassword();
        $status = $data['status'] ?? 'ACTIVE';

        $user = DB::transaction(function () use ($canteenId, $name, $parts, $data, $loginId, $password, $status) {
            $created = User::query()->create([
                'canteen_id' => $canteenId,
                'name' => $name,
                'first_name' => $parts ? ($data['first_name'] ?? null) : null,
                'last_name' => $parts ? ($data['last_name'] ?? null) : null,
                'login_id' => $loginId,
                'password' => $password,
                'email' => $data['email'] ?? null,
                'phone' => $data['phone'] ?? null,
                'nid' => $data['nid'] ?? null,
                'short_address' => $data['short_address'] ?? null,
                'role' => $data['role'],
                // every role has a term: a new account starts its own today, with an open end
                'role_started_on' => Carbon::today(),
                'role_ends_on' => null,
                'status' => $status,
                'deactivated_on' => $status === 'INACTIVE' ? Carbon::today() : null,
                'must_change_credentials' => true,
            ]);

            // BR-02: one Manager to a roster — handing the role to the new account takes it away
            // from whoever held it before, in the same transaction so no moment shows two
            if ($data['role'] === Role::MANAGER->value) {
                $this->demoteOtherManagers($created);
            }

            return $created;
        });

        $session = CanteenSession::query()
            ->where('canteen_id', $canteenId)
            ->where('status', 'OPEN')
            ->orderByDesc('month_year')
            ->first();

        // BR-02 / BR-10: new members join the open session roster immediately, unless the account
        // was created disabled, which keeps it off the roster and off the fixed cost share
        if ($session !== null && $status === 'ACTIVE') {
            $this->fixedCosts->registerMember($session, $user);

            if ($data['role'] === Role::MANAGER->value && $session->manager_user_id === null) {
                $session->forceFill(['manager_user_id' => $user->id])->save();
            }
        }

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'role' => $user->role->value,
                'login_id' => $user->login_id,
                'status' => $user->status,
                'must_change_credentials' => true,
            ],
            'temporary_credentials' => ['login_id' => $loginId, 'password' => $password],
            'message' => 'Share these temporary credentials once. They must be replaced on first login.',
            'session' => $session === null ? null : ['id' => $session->id, 'month_year' => $session->month_year],
        ], 201);
    }

    /**
     * The Members Management edit sheet may change phone, email, short address and role.
     *
     * The sheet shows the name parts, the user id, the password and the NID too, but disabled:
     * those are written once at creation and are stripped before validation here, so a value
     * typed into one of them — even after the browser's disabled attribute is removed — never
     * reaches the rules and never reaches the query.
     */
    public function update(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();
        $this->assertSameCanteen($actor, $user->canteen_id);

        $input = $request->except(self::LOCKED_ON_UPDATE);

        // a manager term starts today or on a later day (a later start schedules the handover),
        // never a past day; it ends on its To date, a future day after its start (or stays open)
        if (($input['role'] ?? null) === Role::MANAGER->value && empty($input['role_started_on'])) {
            $input['role_started_on'] = Carbon::today()->toDateString();
        }

        $data = Validator::make($input, [
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'email' => ['sometimes', 'nullable', 'email', 'max:190', Rule::unique('users', 'email')->ignore($user->id)],
            'short_address' => ['sometimes', 'nullable', 'string', 'max:190'],
            'role' => ['sometimes', Rule::in([Role::MANAGER->value, Role::MEMBER->value])],
            'role_started_on' => ['sometimes', 'prohibited_unless:role,MANAGER', 'date_format:Y-m-d', 'after_or_equal:today'],
            'role_ends_on' => ['bail', 'sometimes', 'nullable', 'prohibited_unless:role,MANAGER', 'date_format:Y-m-d', 'after:today',
                function (string $attribute, mixed $value, \Closure $fail) use ($input) {
                    if (! empty($input['role_started_on']) && $value <= $input['role_started_on']) {
                        $fail('The role must end after it starts.');
                    }
                }],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ], [
            'role_started_on.after_or_equal' => 'The role cannot start in the past.',
            'role_ends_on.after' => 'The role must end on a future day.',
        ])->validate();

        if ($user->isSuperAdmin() || $user->id === $actor->id && array_key_exists('status', $data)) {
            return response()->json(['message' => 'This user cannot be changed here.'], 403);
        }

        // only a roster account is a Manager or a Member: the admin's own row keeps its role
        if (array_key_exists('role', $data) && ! $user->isManager() && ! $user->isMember()) {
            return response()->json(['message' => 'This user cannot be changed here.'], 403);
        }

        // an inactive account cannot be the manager: the status it will have after this update is
        // what counts, so activating and promoting in one request passes, and promoting while
        // switching the account off is refused before anything is saved
        if (($data['role'] ?? null) === Role::MANAGER->value && ($data['status'] ?? $user->status) !== 'ACTIVE') {
            throw ValidationException::withMessages([
                'role' => 'An inactive account cannot be the manager.',
            ]);
        }

        $scheduling = ($data['role'] ?? null) === Role::MANAGER->value
            && Carbon::parse($data['role_started_on'])->greaterThan(Carbon::today());

        // the current manager is not handed the role again from a later day
        if ($scheduling && $user->isManager()) {
            throw ValidationException::withMessages([
                'role_started_on' => 'This account is already the manager.',
            ]);
        }

        // a later start schedules the handover: nobody's role changes until that day. A canteen
        // has one upcoming handover, so a new one replaces any other account's
        if ($scheduling) {
            $term = [
                'scheduled_role_starts_on' => $data['role_started_on'],
                'scheduled_role_ends_on' => $data['role_ends_on'] ?? null,
            ];
            $rest = array_diff_key($data, array_flip(['role', 'role_started_on', 'role_ends_on']));

            DB::transaction(function () use ($user, $term, $rest) {
                User::query()
                    ->where('canteen_id', $user->canteen_id)
                    ->where('id', '!=', $user->id)
                    ->whereNotNull('scheduled_role_starts_on')
                    ->update(['scheduled_role_starts_on' => null, 'scheduled_role_ends_on' => null]);

                $user->fill($rest + $term)->save();
            });

            return response()->json(['scheduled' => true, 'user' => $this->userPayload($user->refresh())]);
        }

        // every role has a term: a new manager's runs from its start to its To date (open when
        // none was given); a manager moved back to member starts an open member term today
        if (($data['role'] ?? null) === Role::MANAGER->value) {
            $data['role_ends_on'] ??= null;
            // handed the role today: any handover this account was waiting for is spent
            $data['scheduled_role_starts_on'] = null;
            $data['scheduled_role_ends_on'] = null;
        } elseif (($data['role'] ?? null) === Role::MEMBER->value && $user->isManager()) {
            $data['role_started_on'] = Carbon::today();
            $data['role_ends_on'] = null;
        }

        // an inactive member's role ended the day the account was switched off: that day is kept
        // through later saves of the same inactive account, and cleared when it is switched back on
        if (($data['status'] ?? null) === 'INACTIVE' && $user->status !== 'INACTIVE') {
            $data['deactivated_on'] = Carbon::today();
        } elseif (($data['status'] ?? null) === 'ACTIVE') {
            $data['deactivated_on'] = null;
        }

        // a deactivated account cannot take the role later either: its upcoming handover is dropped
        if (($data['status'] ?? null) === 'INACTIVE') {
            $data['scheduled_role_starts_on'] = null;
            $data['scheduled_role_ends_on'] = null;
        }

        DB::transaction(function () use ($user, $data) {
            $user->fill($data)->save();

            // BR-02: one Manager to a roster — picking Manager for this account takes the role
            // away from every other manager of the same canteen, so two managers never stand here
            if (($data['role'] ?? null) === Role::MANAGER->value) {
                $this->demoteOtherManagers($user);
            }
        });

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

        return response()->json(['user' => $this->userPayload($user)]);
    }

    /** Role delegation: the Org Admin calls off the upcoming handover to this account. */
    public function cancelScheduledRole(Request $request, User $user): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $user->canteen_id);

        $user->forceFill(['scheduled_role_starts_on' => null, 'scheduled_role_ends_on' => null])->save();

        return response()->json(['user' => $this->userPayload($user)]);
    }

    /** One roster account as the update routes answer with it. */
    private function userPayload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'status' => $user->status,
            'role' => $user->role->value,
            'role_started_on' => $user->role_started_on?->toDateString(),
            'role_ends_on' => $this->roleEndsOn($user, $this->coverageEnd($user->canteen_id), $this->handoverStarts($user->canteen_id)),
            'scheduled_role_starts_on' => $user->scheduled_role_starts_on?->toDateString(),
            'scheduled_role_ends_on' => $user->scheduled_role_ends_on?->toDateString(),
            'deactivated_on' => $user->deactivated_on?->toDateString(),
            'phone' => $user->phone,
            'email' => $user->email,
            'short_address' => $user->short_address,
            'nid' => $user->nid,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'login_id' => $user->login_id,
            'must_change_credentials' => $user->must_change_credentials,
        ];
    }

    /**
     * BR-25: a roster account that lost its password gets a fresh temporary one from the Org
     * Admin. The login id stays as it is, the new password is handed over once and has to be
     * replaced at the next sign-in.
     */
    public function resetPassword(Request $request, User $user): JsonResponse
    {
        $actor = $request->user();
        $this->assertSameCanteen($actor, $user->canteen_id);

        // the admin's own row and a platform account are not roster members
        if ($user->isSuperAdmin() || $user->id === $actor->id || ! $user->isManager() && ! $user->isMember()) {
            return response()->json(['message' => 'This user cannot be changed here.'], 403);
        }

        $password = $this->credentials->generatePassword();
        $user->forceFill(['password' => $password, 'must_change_credentials' => true])->save();

        return response()->json([
            'user' => [
                'id' => $user->id,
                'name' => $user->name,
                'login_id' => $user->login_id,
                'role' => $user->role->value,
                'status' => $user->status,
                'must_change_credentials' => true,
            ],
            'temporary_credentials' => ['login_id' => $user->login_id, 'password' => $password],
            'message' => 'Share the new temporary password once. It must be replaced on first login.',
        ]);
    }

    /** The day the canteen's subscription runs to: the later of the free year's end and the paid expiry. */
    private function coverageEnd(?int $canteenId): ?Carbon
    {
        $canteen = $canteenId === null ? null : Canteen::query()->find($canteenId);

        return $canteen === null ? null : $this->lifecycle->anchor($canteen);
    }

    /**
     * The last day of an account's current role, as the Role delegation roster prints it: a
     * manager's To date; an inactive member's deactivation day; an active member's role runs as
     * long as the canteen's subscription. The admin's own row has no role term.
     */
    /** The first day of the canteen's upcoming manager handover, if one is scheduled. */
    private function handoverStarts(?int $canteenId): ?Carbon
    {
        $starts = $canteenId === null ? null : User::query()
            ->where('canteen_id', $canteenId)
            ->whereNotNull('scheduled_role_starts_on')
            ->value('scheduled_role_starts_on');

        return $starts === null ? null : Carbon::parse($starts)->startOfDay();
    }

    private function roleEndsOn(User $user, ?Carbon $coverage, ?Carbon $handover = null): ?string
    {
        // a scheduled handover ends the current manager's role the day before it starts, unless
        // the term runs out earlier on its own
        if ($user->isManager()) {
            $ends = $user->role_ends_on;
            if ($handover !== null && ($ends === null || $ends->greaterThanOrEqualTo($handover))) {
                $ends = $handover->copy()->subDay();
            }

            return $ends?->toDateString();
        }

        if (! $user->isMember()) {
            return null;
        }

        return $user->status === 'INACTIVE'
            ? $user->deactivated_on?->toDateString()
            : $coverage?->toDateString();
    }

    /**
     * BR-02: a canteen's roster carries one Manager. Handing the role to one account takes it
     * away from every other manager of the same canteen: they fall back to a plain Member and
     * keep their roster row, their status, their phone and their email. The monthly session's
     * own manager seat is not touched here, it has its own route.
     *
     * @return array<int, int> the accounts that fell back to Member
     */
    private function demoteOtherManagers(User $keep): array
    {
        $others = User::query()
            ->where('canteen_id', $keep->canteen_id)
            ->where('role', Role::MANAGER->value)
            ->where('id', '!=', $keep->id)
            ->get();

        foreach ($others as $other) {
            // the old manager starts a member term today, with an open end
            $other->forceFill([
                'role' => Role::MEMBER->value,
                'role_started_on' => Carbon::today(),
                'role_ends_on' => null,
            ])->save();
        }

        return $others->pluck('id')->all();
    }
}
