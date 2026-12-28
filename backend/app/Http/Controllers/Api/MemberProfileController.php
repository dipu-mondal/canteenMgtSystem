<?php

namespace App\Http\Controllers\Api;

use App\Models\User;
use App\Services\CredentialService;
use App\Services\SessionPayloadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Account Settings for a dining member (Member or Manager). The details the Org Admin entered are
 * locked (name, login id, NID, role, email and address); the member may only correct the phone,
 * and fills their own personal fields and photo. The first save unlocks the other menus.
 */
class MemberProfileController extends ApiController
{
    public const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

    public function __construct(private readonly SessionPayloadService $payload) {}

    public function show(Request $request): JsonResponse
    {
        return response()->json([
            'profile' => $this->profile($request->user()),
            'blood_groups' => self::BLOOD_GROUPS,
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();

        // name, login id, NID, role, email and address are the Org Admin's: whatever is sent for them
        // is never read. Everything else but room and profession is required, the photo too.
        $data = $request->validate([
            'phone' => ['required', 'string', 'max:40'],
            'date_of_birth' => ['required', 'date', 'before:today', 'after:1900-01-01'],
            'blood_group' => ['required', Rule::in(self::BLOOD_GROUPS)],
            'emergency_contact_name' => ['required', 'string', 'max:120'],
            'emergency_contact_phone' => ['required', 'string', 'max:40'],
            'emergency_contact_relation' => ['required', 'string', 'max:60'],
            'profession' => ['nullable', 'string', 'max:120'],
            'room_no' => ['nullable', 'string', 'max:40'],
        ]);

        // the photo goes up on its own (uploadPhoto), so a save only checks one is there
        if ($user->photo_path === null) {
            throw ValidationException::withMessages(['photo' => ['Upload your photo before saving.']]);
        }

        $fields = collect($data)
            ->map(fn ($value) => is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value)
            ->all();

        // the first save is the one that unlocks the menus; later saves keep that moment
        $fields['profile_completed_at'] = $user->profile_completed_at ?? Carbon::now();

        $user->forceFill($fields)->save();
        $user->refresh();

        return response()->json([
            'profile' => $this->profile($user),
            'session' => $this->payload->for($user),
        ]);
    }

    /**
     * The photo goes up on its own, the moment it is picked, the way the Org Admin's canteen logo
     * does: the camera on the photo uploads it, and the old file is let go.
     */
    public function uploadPhoto(Request $request): JsonResponse
    {
        $request->validate([
            'photo' => ['required', 'image', 'max:2048'],
        ]);

        $user = $request->user();

        if ($user->photo_path !== null) {
            Storage::disk('public')->delete($user->photo_path);
        }

        $user->forceFill([
            'photo_path' => $request->file('photo')->store("member-photos/{$user->canteen_id}", 'public'),
        ])->save();

        return response()->json(['photo' => $user->refresh()->photoUrl()]);
    }

    /**
     * The member sets their own password: the current one first, then a new one that keeps the
     * sign-in policy, typed twice. Every other signed-in device is signed out; this one stays.
     */
    public function changePassword(Request $request, CredentialService $credentials): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string'],
            'password_confirmation' => ['required', 'string'],
        ]);

        $errors = [];

        if (! Hash::check($data['current_password'], (string) $user->password)) {
            $errors['current_password'][] = 'The current password is not correct.';
        }

        foreach ($credentials->passwordProblems($data['password']) as $problem) {
            $errors['password'][] = $problem;
        }

        if ($data['password'] !== $data['password_confirmation']) {
            $errors['password_confirmation'][] = 'The two new passwords do not match.';
        }

        if (! isset($errors['current_password']) && Hash::check($data['password'], (string) $user->password)) {
            $errors['password'][] = 'The new password must be different from the current one.';
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $user->forceFill(['password' => $data['password']])->save();

        $current = $user->currentAccessToken();
        $user->tokens()->when($current !== null, fn ($query) => $query->whereKeyNot($current->getKey()))->delete();

        return response()->json(['message' => 'Your password is changed.']);
    }

    private function profile(User $user): array
    {
        return [
            'name' => $user->name,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'login_id' => $user->login_id,
            'nid' => $user->nid,
            'role' => $user->role->value,
            'role_label' => $user->role->label(),
            'phone' => $user->phone,
            'email' => $user->email,
            'short_address' => $user->short_address,
            'photo' => $user->photoUrl(),
            'date_of_birth' => $user->date_of_birth?->toDateString(),
            'blood_group' => $user->blood_group,
            'emergency_contact_name' => $user->emergency_contact_name,
            'emergency_contact_phone' => $user->emergency_contact_phone,
            'emergency_contact_relation' => $user->emergency_contact_relation,
            'profession' => $user->profession,
            'room_no' => $user->room_no,
            'profile_completed' => $user->profile_completed_at !== null,
        ];
    }
}
