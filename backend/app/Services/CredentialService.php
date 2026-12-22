<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/** BR-25: temporary credentials + the mandatory first-login reset. */
class CredentialService
{
    /** the login id shape the hint sheet lists: 4 to 60, letters/numbers/dot/underscore/dash; no email */
    public const LOGIN_ID_MIN = 4;

    public const LOGIN_ID_MAX = 60;

    public function generateLoginId(string $prefix = 'MEM'): string
    {
        do {
            $candidate = strtoupper($prefix).'-'.str_pad((string) random_int(100000, 999999), 6, '0', STR_PAD_LEFT);
        } while (User::query()->where('login_id', $candidate)->exists());

        return $candidate;
    }

    /**
     * A temporary password has to pass the same policy the sign-in door keeps (see passwordProblems),
     * otherwise the member could not use it to reach the first-login reset.
     */
    public function generatePassword(): string
    {
        // one character of every class the sheet asks for, so the member can use it at once
        $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
        $lower = 'abcdefghijkmnopqrstuvwxyz';
        $digits = '23456789';
        $pick = fn (string $pool): string => $pool[random_int(0, strlen($pool) - 1)];

        $password = $pick($upper).$pick($lower).$pick($lower).$pick($digits).$pick($digits).$pick($digits).$pick($digits).'@';

        return str_shuffle($password);
    }

    /** @return array<int, string> the login id rules, one sentence per broken rule */
    /**
     * The sign-in rule for the first box: a login id, or a whole email address.
     * A login id keeps the rules the hint sheet prints; an email is accepted as typed.
     */
    public function loginProblems(string $login): array
    {
        $value = trim($login);

        if ($value === '') {
            return ['The login ID is required.'];
        }

        if (preg_match('/\s/', $value)) {
            return ['The login ID cannot contain spaces.'];
        }

        if (str_contains($value, '@')) {
            if (! filter_var($value, FILTER_VALIDATE_EMAIL)) {
                return ['That email address is not valid.'];
            }

            return $value === $login && mb_strlen($value) > 190
                ? ['The email address must be at most 190 characters.']
                : [];
        }

        return $this->loginIdProblems($value);
    }

    public function loginIdProblems(string $loginId): array
    {
        $id = trim($loginId);

        if ($id === '') {
            return ['The login ID is required.'];
        }

        $problems = [];

        if (preg_match('/\s/', $id)) {
            $problems[] = 'The login ID cannot contain spaces.';
        }

        $length = Str::length($id);

        if ($length < self::LOGIN_ID_MIN) {
            $problems[] = 'The login ID must be at least '.self::LOGIN_ID_MIN.' characters.';
        }

        if ($length > self::LOGIN_ID_MAX) {
            $problems[] = 'The login ID must be at most '.self::LOGIN_ID_MAX.' characters.';
        }

        // letters, numbers, dot, underscore and dash only: an email address is never a login id,
        // so an @ sign lands here with every other forbidden special character
        if (! preg_match('/^[A-Za-z0-9._-]+$/', $id)) {
            $problems[] = 'The login ID may hold letters, numbers, dot, underscore and dash only.';
        }

        return $problems;
    }

    /** BR-25 step 3/4: replace both the login id and the password, unlock modules. */
    public function completeFirstLogin(User $user, string $loginId, string $password): User
    {
        $loginId = trim($loginId);

        $errors = [];

        // the sheet the page prints is the same one the pick has to obey: no email, no space
        foreach ($this->loginIdProblems($loginId) as $problem) {
            $errors['login_id'][] = $problem;
        }

        if (Str::lower($loginId) === Str::lower((string) $user->login_id)) {
            $errors['login_id'][] = 'The new login ID must be different from the temporary one.';
        }

        $taken = User::query()
            ->where('login_id', $loginId)
            ->whereKeyNot($user->id)
            ->exists();

        if ($taken) {
            $errors['login_id'][] = 'That login ID is already taken.';
        }

        foreach ($this->passwordProblems($password) as $problem) {
            $errors['password'][] = $problem;
        }

        if (Hash::check($password, (string) $user->password)) {
            $errors['password'][] = 'The new password must be different from the temporary one.';
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $user->forceFill([
            'login_id' => $loginId,
            'password' => $password,
            'must_change_credentials' => false,
        ])->save();

        return $user->refresh();
    }

    /** @return array<int, string> */
    public function passwordProblems(string $password): array
    {
        $problems = [];
        $length = Str::length($password);

        // one sentence per rule, so a page can point at the line the password breaks
        if ($length < 8) {
            $problems[] = 'The password must be at least 8 characters.';
        }

        if ($length > 15) {
            $problems[] = 'The password must be at most 15 characters.';
        }

        if (! preg_match('/[A-Za-z]/', $password)) {
            $problems[] = 'The password must contain at least one letter.';
        }

        if (! preg_match('/[0-9]/', $password)) {
            $problems[] = 'The password must contain at least one numeric value.';
        }

        if (! preg_match('/[A-Z]/', $password)) {
            $problems[] = 'The password must contain an uppercase letter.';
        }

        if (! preg_match('/[a-z]/', $password)) {
            $problems[] = 'The password must contain a lowercase letter.';
        }

        if (! preg_match('/[^A-Za-z0-9]/', $password)) {
            $problems[] = 'The password must contain at least one special character.';
        }

        return $problems;
    }
}
