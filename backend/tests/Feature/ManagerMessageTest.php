<?php

namespace Tests\Feature;

use App\Enums\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * BR-13: a member cannot post a notice but writes to the manager; the message lands in the
 * manager's message box, and the manager answers it with a personal notice to that member.
 */
class ManagerMessageTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    public function test_a_member_cannot_post_a_notice(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['member'])
            ->postJson('/api/manager/notices', ['title' => 'Hi', 'body' => 'All'])
            ->assertStatus(403);
    }

    public function test_a_member_writes_to_the_manager_and_gets_a_personal_notice_back(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeUser($ctx['canteen'], Role::MEMBER, ['name' => 'Karim Mia']);

        $id = $this->actingAsUser($ctx['member'])
            ->postJson('/api/member/messages', ['subject' => 'Less oil please', 'body' => 'The curry is too oily.'])
            ->assertStatus(201)
            ->json('item.id');

        // it lands in the manager's message box, unread and waiting
        $this->actingAsUser($ctx['manager'])->getJson('/api/manager/messages')
            ->assertOk()
            ->assertJsonPath('messages.0.subject', 'Less oil please')
            ->assertJsonPath('messages.0.sender.id', $ctx['member']->id)
            ->assertJsonPath('counts.unread', 1)
            ->assertJsonPath('counts.waiting', 1);

        $this->actingAsUser($ctx['manager'])
            ->postJson("/api/manager/messages/{$id}/reply", ['title' => 'About the oil', 'body' => 'We will cut it down.'])
            ->assertStatus(201)
            ->assertJsonPath('item.reply.title', 'About the oil');

        // the reply is a personal notice: on the writer's board, tied to the message
        $board = $this->actingAsUser($ctx['member'])->getJson('/api/notices')->assertOk()->json('notices');
        $this->assertSame('About the oil', $board[0]['title']);
        $this->assertSame($ctx['member']->id, $board[0]['recipient']['id']);
        $this->assertSame('Less oil please', $board[0]['in_reply_to']['subject']);

        $this->actingAsUser($ctx['member'])->getJson('/api/member/messages')
            ->assertOk()
            ->assertJsonPath('messages.0.reply.body', 'We will cut it down.');

        // nobody else sees it, and a second reply is refused
        $this->assertSame([], $this->actingAsUser($other)->getJson('/api/notices')->json('notices'));
        $this->actingAsUser($other)->getJson('/api/member/messages')->assertJsonCount(0, 'messages');
        $this->actingAsUser($ctx['manager'])
            ->postJson("/api/manager/messages/{$id}/reply", ['title' => 'Again', 'body' => 'x'])
            ->assertStatus(409);
    }

    public function test_the_manager_does_not_write_to_themself_and_members_cannot_read_the_box(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['manager'])
            ->postJson('/api/member/messages', ['subject' => 'x', 'body' => 'y'])
            ->assertStatus(403);

        $this->actingAsUser($ctx['member'])->getJson('/api/manager/messages')->assertStatus(403);
    }

    public function test_a_notice_is_seen_once_its_reader_opens_it(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();

        $id = $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/notices', ['title' => 'Eid holiday', 'body' => 'No meals on Eid day.'])
            ->json('notice.id');

        $this->actingAsUser($ctx['member'])->getJson('/api/notices')->assertJsonPath('notices.0.seen', false);

        $this->actingAsUser($ctx['member'])->postJson("/api/notices/{$id}/seen")->assertOk()->assertJsonPath('seen', true);
        $this->actingAsUser($ctx['member'])->postJson("/api/notices/{$id}/seen")->assertOk();

        $this->actingAsUser($ctx['member'])->getJson('/api/notices')->assertJsonPath('notices.0.seen', true);
        // seen is per reader: the manager has not opened it
        $this->actingAsUser($ctx['manager'])->getJson('/api/notices')->assertJsonPath('notices.0.seen', false);

        // another canteen's member cannot mark it
        $this->actingAsUser($other['member'])->postJson("/api/notices/{$id}/seen")->assertStatus(404);
    }

    public function test_another_canteens_manager_cannot_answer(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();

        $id = $this->actingAsUser($ctx['member'])
            ->postJson('/api/member/messages', ['subject' => 'Hello', 'body' => 'Hi'])
            ->json('item.id');

        $this->actingAsUser($other['manager'])->getJson('/api/manager/messages')->assertJsonCount(0, 'messages');
        $this->actingAsUser($other['manager'])
            ->postJson("/api/manager/messages/{$id}/reply", ['title' => 'x', 'body' => 'y'])
            ->assertStatus(404);
    }
}
