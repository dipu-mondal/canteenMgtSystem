<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The Added members table lists the last account added on top, so the roster payload has to carry
 * the moment each account joined. The page reads the newest account first off this stamp; before it
 * was handed over the page had nothing to sort by.
 */
class RosterCreatedAtTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    /** The one checker: every roster row carries a stamp that is its own stored created_at. */
    private function assertRosterStamped(User $admin): array
    {
        $users = collect($this->actingAsUser($admin)->getJson('/api/admin/users')->assertOk()->json('users'));
        $this->assertNotEmpty($users, 'The roster is empty.');

        foreach ($users as $row) {
            $stored = User::query()->findOrFail($row['id']);

            $this->assertArrayHasKey('created_at', $row, 'A roster row carries no created_at.');
            $this->assertNotNull($row['created_at'], 'A roster row carries an empty created_at.');
            $this->assertSame(
                $stored->created_at->toIso8601String(),
                $row['created_at'],
                'The roster stamp is not the stored created_at of the account.'
            );
        }

        $ids = $users->pluck('id');
        $this->assertSame($ids->count(), $ids->unique()->count(), 'The same account appears twice.');
        $this->assertArrayNotHasKey('password', $users->first(), 'The roster payload leaks a password.');

        return $users->all();
    }

    public function test_the_roster_hands_over_the_moment_each_account_was_added(): void
    {
        $this->travelTo(Carbon::parse('2026-01-05 09:00:00'));
        $ctx = $this->makeLiveCanteen();

        // two accounts added days apart: the newer one carries the later stamp
        $this->travelTo(Carbon::parse('2026-02-10 09:00:00'));
        $this->actingAsUser($ctx['admin'])->postJson('/api/admin/users', [
            'first_name' => 'Nadia',
            'last_name' => 'Islam',
            'phone' => '+8801733333333',
            'short_address' => 'House 7, College Road',
            'role' => 'MEMBER',
            'login_id' => 'nadia01',
            'password' => 'Nadia@1234',
        ])->assertStatus(201);

        $rows = collect($this->assertRosterStamped($ctx['admin']));
        $nadia = $rows->firstWhere('login_id', 'nadia01');
        $this->assertNotNull($nadia, 'The new account is missing from the roster.');

        $others = $rows->where('login_id', '!=', 'nadia01');
        $this->assertNotEmpty($others, 'No older account on the roster.');
        foreach ($others as $row) {
            $this->assertGreaterThan(
                strtotime($row['created_at']),
                strtotime($nadia['created_at']),
                'The last added account does not carry the latest stamp.'
            );
        }

        // the stamp is the stored one, in a form the page can read back
        $this->assertSame('2026-02-10T09:00:00+00:00', $nadia['created_at']);
        $this->assertNotFalse(strtotime($nadia['created_at']), 'The stamp does not parse.');
    }

    public function test_every_account_in_a_fresh_canteen_is_stamped_and_no_password_travels(): void
    {
        $this->travelTo(Carbon::parse('2026-03-01 09:00:00'));
        $ctx = $this->makeLiveCanteen();

        $rows = $this->assertRosterStamped($ctx['admin']);

        foreach ($rows as $row) {
            $this->assertSame('2026-03-01T09:00:00+00:00', $row['created_at'], 'A seeded account carries another stamp.');
        }
        $this->assertSame(4, count($rows), 'Only the canteen\'s own accounts belong on this roster.');
    }
}
