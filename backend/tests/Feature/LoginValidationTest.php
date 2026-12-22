<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\User;
use App\Services\CredentialService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The two hint sheets behind the sign-in fields are the rule the api keeps as well:
 * a user id of letters/numbers/dot/underscore/dash, four to sixty characters with no space
 * inside and never an email address; and a password of eight to fifteen characters holding a
 * letter, a number, an uppercase letter, a lowercase letter and a special character.
 */
class LoginValidationTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** Every rule that must hold after any sign-in attempt: nothing is written, no token leaves. */
    private function oneChecker(int $usersBefore): void
    {
        $this->assertSame($usersBefore, User::query()->count(), 'a refused sign-in must not touch the accounts');
        $this->assertSame(
            User::query()->count(),
            DB::table('users')->count(),
            'the users table and the model must agree on how many accounts exist'
        );
    }

    public function test_a_user_id_that_breaks_the_hint_sheet_is_refused_under_its_own_field(): void
    {
        $canteen = $this->makeCanteen();
        $user = $this->makeUser($canteen, Role::MEMBER);
        $before = User::query()->count();

        $bad = [
            'ab' => 'shorter than the four characters the sheet asks for',
            'rifat 01' => 'holds a space in the middle',
            'rifat#01' => 'holds a special character the sheet forbids',
            'rifat@01' => 'holds an @ sign, which no login id may',
            'rifat@example.com' => 'is a whole email address, and an email is not a login id',
            str_repeat('a', 61) => 'longer than sixty characters',
        ];

        foreach ($bad as $loginId => $why) {
            $response = $this->postJson('/api/auth/login', [
                'login_id' => $loginId,
                'password' => 'Password@123',
            ]);

            $response->assertStatus(422);
            $this->assertNotEmpty(
                $response->json('errors.login_id'),
                "'{$loginId}' was accepted but is {$why}"
            );
            $this->assertEmpty(
                $response->json('errors.password'),
                'the password was fine, so only the user id may be marked'
            );
            $this->assertNull($response->json('token'));
        }

        $this->oneChecker($before);
    }

    public function test_a_password_that_breaks_the_hint_sheet_is_refused_under_its_own_field(): void
    {
        $canteen = $this->makeCanteen();
        $this->makeUser($canteen, Role::MEMBER);
        $before = User::query()->count();

        $bad = [
            'short1A' => 'shorter than eight characters',
            'Abcdefghij1234@9' => 'longer than fifteen characters',
            'alllower1@' => 'holds no uppercase letter',
            'ALLUPPER1@' => 'holds no lowercase letter',
            'NoDigitsHere@' => 'holds no numeric value',
            'NoSpecial12A1' => 'holds no special character',
        ];

        foreach ($bad as $password => $why) {
            $response = $this->postJson('/api/auth/login', [
                'login_id' => 'member1',
                'password' => $password,
            ]);

            $response->assertStatus(422);
            $this->assertNotEmpty(
                $response->json('errors.password'),
                "'{$password}' was accepted but it {$why}"
            );
            $this->assertEmpty(
                $response->json('errors.login_id'),
                'the user id was fine, so only the password may be marked'
            );
            $this->assertNull($response->json('token'));
        }

        $this->oneChecker($before);
    }

    public function test_a_user_id_and_password_the_sheet_allows_still_sign_in(): void
    {
        $canteen = $this->makeCanteen();
        $member = $this->makeUser($canteen, Role::MEMBER);

        // the plain id, and a generated id with a dash
        $dashed = $this->makeUser($canteen, Role::MEMBER, [
            'login_id' => 'MEM-654321',
            'email' => 'dashed.member@test.local',
            'password' => Hash::make('Secret@123'),
        ]);

        $this->postJson('/api/auth/login', ['login_id' => $member->login_id, 'password' => 'Password@123'])
            ->assertOk()
            ->assertJsonPath('user.id', $member->id);

        // the account's own email address is a way in too: the first box takes an id or an email
        $this->postJson('/api/auth/login', ['login_id' => $member->email, 'password' => 'Password@123'])
            ->assertOk()
            ->assertJsonPath('user.id', $member->id);

        // a shape that is neither a login id nor a whole email is still refused under its own field
        $this->postJson('/api/auth/login', ['login_id' => 'not-an-email@', 'password' => 'Password@123'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('login_id');

        $this->postJson('/api/auth/login', ['login_id' => 'MEM-654321', 'password' => 'Secret@123'])
            ->assertOk()
            ->assertJsonPath('user.id', $dashed->id);

        // a trimmed id with room around it is still the same id
        $this->postJson('/api/auth/login', ['login_id' => '  '.$member->login_id.'  ', 'password' => 'Password@123'])
            ->assertOk();
    }

    public function test_a_password_of_the_right_shape_that_is_simply_wrong_is_still_these_credentials(): void
    {
        $canteen = $this->makeCanteen();
        $this->makeUser($canteen, Role::MEMBER);

        $response = $this->postJson('/api/auth/login', [
            'login_id' => 'member1',
            'password' => 'Right@Shap3',
        ]);

        $response->assertStatus(422);
        $this->assertSame(
            ['These credentials do not match our records.'],
            $response->json('errors.login_id'),
            'a well shaped password that does not match is a credential answer, not a rule answer'
        );
        $this->assertNull($response->json('token'));
    }

    public function test_generated_temporary_credentials_obey_the_same_sheet(): void
    {
        $service = app(CredentialService::class);

        for ($round = 0; $round < 50; $round++) {
            $loginId = $service->generateLoginId('MEM');
            $password = $service->generatePassword();

            $this->assertSame([], $service->loginIdProblems($loginId), "generated login id {$loginId} breaks the sheet");
            $this->assertSame([], $service->passwordProblems($password), "generated password {$password} breaks the sheet");
        }
    }
}
