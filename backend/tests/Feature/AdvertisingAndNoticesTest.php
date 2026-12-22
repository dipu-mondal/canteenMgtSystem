<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Advertisement;
use App\Models\Notice;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-13 notice board, BR-18 platform notices, BR-21 / BR-22 two-tier advertising. */
class AdvertisingAndNoticesTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    public function test_platform_advertisements_queue_before_organization_advertisements(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $ctx = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin);
        $this->postJson('/api/super-admin/advertisements', ['title' => 'Platform A', 'priority' => 0])->assertStatus(201);
        $this->postJson('/api/super-admin/advertisements', ['title' => 'Platform B', 'priority' => 5])->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/advertisements', ['title' => 'Canteen low', 'priority' => 1])->assertStatus(201);
        $this->postJson('/api/admin/advertisements', ['title' => 'Canteen high', 'priority' => 9])->assertStatus(201);

        $queue = $this->actingAsUser($ctx['member'])
            ->getJson('/api/advertisements/active')
            ->assertOk()
            ->json('queue');

        // BR-22: every platform ad comes first, then the organization ads by priority.
        $this->assertSame(['Platform B', 'Platform A', 'Canteen high', 'Canteen low'], array_column($queue, 'title'));
        $this->assertSame(['PLATFORM', 'PLATFORM', 'ORGANIZATION', 'ORGANIZATION'], array_column($queue, 'scope'));
        $this->assertSame([1, 2, 3, 4], array_column($queue, 'queue_position'));
    }

    public function test_another_organizations_ads_never_reach_this_canteen(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $mine = $this->makeLiveCanteen();
        $theirs = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin);
        $this->postJson('/api/super-admin/advertisements', ['title' => 'Platform only'])->assertStatus(201);

        $this->actingAsUser($theirs['admin']);
        $this->postJson('/api/admin/advertisements', ['title' => 'Their canteen ad'])->assertStatus(201);

        $queue = $this->actingAsUser($mine['member'])
            ->getJson('/api/advertisements/active')
            ->assertOk()
            ->json('queue');

        $this->assertSame(['Platform only'], array_column($queue, 'title'));

        $adminList = $this->actingAsUser($mine['admin'])->getJson('/api/admin/advertisements')->assertOk();
        $this->assertCount(0, collect($adminList->json('advertisements')));
    }

    public function test_expired_and_switched_off_ads_are_not_delivered(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/advertisements', ['title' => 'Live ad'])->assertStatus(201);
        $expired = $this->postJson('/api/admin/advertisements', [
            'title' => 'Expired ad',
            'starts_at' => '2026-05-01 00:00:00',
            'ends_at' => '2026-05-31 00:00:00',
        ])->assertStatus(201);
        $this->postJson('/api/admin/advertisements', ['title' => 'Off ad', 'is_active' => false])->assertStatus(201);
        $this->postJson('/api/admin/advertisements', [
            'title' => 'Future ad',
            'starts_at' => '2026-07-01 00:00:00',
        ])->assertStatus(201);

        $queue = $this->actingAsUser($ctx['member'])
            ->getJson('/api/advertisements/active')
            ->assertOk()
            ->json('queue');

        $this->assertSame(['Live ad'], array_column($queue, 'title'));

        // Switching the live ad off empties the queue immediately.
        $this->actingAsUser($ctx['admin']);
        $live = Advertisement::query()->where('title', 'Live ad')->firstOrFail();
        $this->patchJson('/api/admin/advertisements/'.$live->id, ['is_active' => false])->assertOk();

        $this->assertSame([], $this->actingAsUser($ctx['member'])->getJson('/api/advertisements/active')->json('queue'));
        $this->assertSame(4, Advertisement::query()->count());
        $this->assertSame($expired->json('advertisement.id'), Advertisement::query()->where('title', 'Expired ad')->value('id'));
    }

    public function test_an_org_admin_cannot_touch_another_canteen_ad(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $mine = $this->makeLiveCanteen();
        $theirs = $this->makeLiveCanteen();

        $this->actingAsUser($theirs['admin']);
        $id = $this->postJson('/api/admin/advertisements', ['title' => 'Theirs'])->assertStatus(201)->json('advertisement.id');

        $this->actingAsUser($mine['admin']);
        $this->patchJson('/api/admin/advertisements/'.$id, ['title' => 'Hijacked'])->assertStatus(404);
        $this->deleteJson('/api/admin/advertisements/'.$id)->assertStatus(404);

        $this->assertSame('Theirs', Advertisement::query()->findOrFail($id)->title);
    }

    public function test_an_org_admin_cannot_post_a_platform_scoped_ad(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin']);
        $created = $this->postJson('/api/admin/advertisements', [
            'title' => 'Sneaky',
            'scope' => 'PLATFORM',
        ])->assertStatus(201);

        $ad = Advertisement::query()->findOrFail($created->json('advertisement.id'));
        $this->assertSame('ORGANIZATION', $ad->scope->value);
        $this->assertSame($ctx['canteen']->id, $ad->canteen_id);
    }

    public function test_a_platform_global_notice_reaches_every_canteen(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin);
        $this->postJson('/api/super-admin/notices', [
            'title' => 'Platform maintenance',
            'body' => 'Service window on Friday.',
        ])->assertStatus(201);

        $memberA = $this->actingAsUser($a['member'])->getJson('/api/notices')->assertOk();
        $memberB = $this->actingAsUser($b['member'])->getJson('/api/notices')->assertOk();

        $this->assertSame(['Platform maintenance'], array_column($memberA->json('notices'), 'title'));
        $this->assertSame(['Platform maintenance'], array_column($memberB->json('notices'), 'title'));
        $this->assertSame('PLATFORM_GLOBAL', $memberA->json('notices.0.scope'));
        $this->assertSame(1, $memberA->json('counts.platform'));
    }

    public function test_a_targeted_platform_notice_only_reaches_the_selected_canteen(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin);
        $this->postJson('/api/super-admin/notices', [
            'title' => 'Only for A',
            'body' => 'Renewal reminder.',
            'canteen_id' => $a['canteen']->id,
        ])->assertStatus(201);

        $this->assertCount(1, collect($this->actingAsUser($a['member'])->getJson('/api/notices')->json('notices')));
        $this->assertCount(0, collect($this->actingAsUser($b['member'])->getJson('/api/notices')->json('notices')));

        // BR-18: the platform dashboard sees what it posted.
        $all = $this->actingAsUser($superAdmin)->getJson('/api/notices')->assertOk();
        $this->assertSame(1, $all->json('counts.platform'));
    }

    public function test_canteen_internal_notices_stay_inside_the_canteen(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();

        $this->actingAsUser($a['manager']);
        $this->postJson('/api/manager/notices', [
            'title' => 'A canteen menu change',
            'body' => 'Fish on Friday.',
        ])->assertStatus(201);

        $notice = Notice::query()->where('title', 'A canteen menu change')->firstOrFail();
        $this->assertSame('CANTEEN_INTERNAL', $notice->scope->value);
        $this->assertSame($a['canteen']->id, $notice->canteen_id);

        $this->assertCount(1, collect($this->actingAsUser($a['member'])->getJson('/api/notices')->json('notices')));
        $this->assertCount(0, collect($this->actingAsUser($b['member'])->getJson('/api/notices')->json('notices')));

        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);
        $this->assertCount(0, collect($this->actingAsUser($superAdmin)->getJson('/api/notices')->json('notices')));
    }

    public function test_a_manager_stays_within_their_own_canteen_when_posting(): void
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $a = $this->makeLiveCanteen();
        $b = $this->makeLiveCanteen();

        $this->actingAsUser($a['manager']);
        $this->postJson('/api/manager/notices', [
            'title' => 'Scoped',
            'body' => 'Should stay in A.',
            'canteen_id' => $b['canteen']->id,
        ])->assertStatus(201);

        $notice = Notice::query()->where('title', 'Scoped')->firstOrFail();
        $this->assertSame($a['canteen']->id, $notice->canteen_id);
        $this->assertSame('CANTEEN_INTERNAL', $notice->scope->value);
    }
}
