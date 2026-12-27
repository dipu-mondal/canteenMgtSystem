<?php

namespace Tests\Feature;

use App\Enums\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * BR-13: the Org Admin sends a canteen notice either to everyone in the canteen or to one person
 * on its roster. A notice to everyone reaches every member's board; a notice to one person reaches
 * that person's board only. The Org Admin sees every notice the canteen sent, with who it went to,
 * beside the Super Admin's notices.
 */
class NoticeRecipientTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    /** The titles on a user's notice board. */
    private function board($user): array
    {
        return array_column($this->actingAsUser($user)->getJson('/api/notices')->assertOk()->json('notices'), 'title');
    }

    public function test_a_notice_to_everyone_reaches_every_board_in_the_canteen(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/notices', ['title' => 'Eid holiday', 'body' => 'No meals on Eid day.'])
            ->assertStatus(201)
            ->assertJsonPath('notice.recipient', null);

        $this->assertSame(['Eid holiday'], $this->board($ctx['member']));
        $this->assertSame(['Eid holiday'], $this->board($ctx['manager']));
        $this->assertSame(['Eid holiday'], $this->board($ctx['admin']));
    }

    public function test_a_notice_to_one_member_reaches_that_member_only(): void
    {
        $ctx = $this->makeLiveCanteen();
        $karim = $this->makeUser($ctx['canteen'], Role::MEMBER, ['name' => 'Karim Mia']);

        $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/notices', ['title' => 'Your dues', 'body' => 'Please clear your dues.', 'recipient_user_id' => $karim->id])
            ->assertStatus(201)
            ->assertJsonPath('notice.recipient.id', $karim->id)
            ->assertJsonPath('notice.recipient.name', 'Karim Mia');

        $this->assertSame(['Your dues'], $this->board($karim));
        $this->assertSame([], $this->board($ctx['member']), 'another member does not see it');
        $this->assertSame([], $this->board($ctx['manager']), 'nor does the manager');

        // the Org Admin sees it, with who it went to, on the board and on the admin list
        $this->assertSame(['Your dues'], $this->board($ctx['admin']));
        $this->actingAsUser($ctx['admin'])->getJson('/api/admin/notices')
            ->assertOk()
            ->assertJsonPath('notices.0.recipient.name', 'Karim Mia');

        // a member's dashboard board follows the same rule
        $this->assertSame([], array_column($this->actingAsUser($ctx['member'])->getJson('/api/dashboard')->json('notices'), 'title'));
        $this->assertSame(['Your dues'], array_column($this->actingAsUser($karim)->getJson('/api/dashboard')->json('notices'), 'title'));
    }

    public function test_the_manager_can_be_the_one_person_a_notice_goes_to(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/notices', ['title' => 'Handover', 'body' => 'Please hand over the cash book.', 'recipient_user_id' => $ctx['manager']->id])
            ->assertStatus(201);

        $this->assertSame(['Handover'], $this->board($ctx['manager']));
        $this->assertSame([], $this->board($ctx['member']));
    }

    public function test_a_notice_goes_only_to_a_member_or_the_manager_of_this_canteen(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        foreach ([$other['member']->id, $ctx['admin']->id, 999999] as $recipient) {
            $this->postJson('/api/admin/notices', ['title' => 'Hello', 'body' => 'Hi.', 'recipient_user_id' => $recipient])
                ->assertStatus(422)
                ->assertJsonValidationErrors(['recipient_user_id']);
        }

        $this->assertSame([], $this->board($other['member']), 'nothing reached the other canteen');
    }

    public function test_platform_notices_still_reach_the_members_beside_the_canteen_ones(): void
    {
        $ctx = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin)->postJson('/api/super-admin/notices', ['title' => 'Maintenance', 'body' => 'Friday night.'])->assertStatus(201);
        $this->travel(1)->minutes();
        $this->actingAsUser($ctx['admin'])->postJson('/api/admin/notices', ['title' => 'Menu', 'body' => 'Fish on Friday.'])->assertStatus(201);

        $this->assertSame(['Menu', 'Maintenance'], $this->board($ctx['member']));
        $this->assertSame(['Menu', 'Maintenance'], $this->board($ctx['admin']));
    }
}
