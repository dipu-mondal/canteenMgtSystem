<?php

namespace Tests\Feature;

use App\Models\CanteenSession;
use App\Models\SessionBalance;
use App\Models\SessionMember;
use App\Services\FixedCostService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** BR-15: month-end closing, carry-forward and read-only history. */
class SettlementTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function scenario(): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/fixed-costs', ['title' => 'Cook salary', 'monthly_amount' => 3000])->assertStatus(201);
        $this->postJson('/api/manager/deposits', ['user_id' => $ctx['member']->id, 'amount' => 500])->assertStatus(201);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'lunch' => 2])->assertStatus(201);

        return $ctx;
    }

    public function test_closing_a_session_carries_every_balance_into_the_next_month(): void
    {
        $ctx = $this->scenario();
        $session = $ctx['session'];

        // 500 deposit - (140 meal + 1000 fixed share) = -640
        $statement = $this->ledger()->memberStatement($session, $ctx['member']);
        $this->assertSame(-640.0, (float) $statement['net_balance']);

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/sessions/'.$session->id.'/close')->assertOk();

        $session->refresh();
        $this->assertSame('CLOSED', $session->status->value);
        $this->assertNotNull($session->closed_at);

        $closing = SessionBalance::query()
            ->where('session_id', $session->id)
            ->where('user_id', $ctx['member']->id)
            ->firstOrFail();
        $this->assertSame(-640.0, (float) $closing->closing_balance);

        $next = CanteenSession::query()
            ->where('canteen_id', $ctx['canteen']->id)
            ->where('month_year', '2026-07')
            ->firstOrFail();

        $this->assertSame('OPEN', $next->status->value);
        $this->assertSame((float) $session->lunch_rate, (float) $next->lunch_rate);
        $this->assertSame($session->cutoffs_json, $next->cutoffs_json);
        $this->assertSame($ctx['manager']->id, $next->manager_user_id);

        $opening = SessionBalance::query()
            ->where('session_id', $next->id)
            ->where('user_id', $ctx['member']->id)
            ->firstOrFail();
        $this->assertSame(-640.0, (float) $opening->opening_balance);

        $this->assertSame(3, $next->sessionMembers()->count());

        // The carried debt is the member's opening position in the new session.
        $fresh = $this->ledger()->memberStatement($next, $ctx['member']);
        $this->assertSame(-640.0, (float) $fresh['opening_balance']);
        $this->assertSame(-640.0, (float) $fresh['net_balance']);

        $this->assertLedgerInvariants($session);
        $this->assertLedgerInvariants($next);
    }

    public function test_a_closed_session_refuses_further_bookings_deposits_and_bazar(): void
    {
        $ctx = $this->scenario();
        $session = $ctx['session'];

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/sessions/'.$session->id.'/close')->assertOk();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/bazar?month=2026-06', [
            'expense_date' => '2026-06-20',
            'bazar_item_id' => $this->bazarItem($ctx['canteen'])->id,
            'bazar_unit_id' => $this->bazarUnit($ctx['canteen'])->id,
            'quantity' => 1,
            'total_amount' => 100,
        ])->assertStatus(409);
        $this->postJson('/api/manager/deposits?month=2026-06', [
            'user_id' => $ctx['member']->id,
            'amount' => 100,
        ])->assertStatus(409);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings?month=2026-06', [
            'meal_date' => '2026-06-21',
            'lunch' => 1,
        ])->assertStatus(409);

        // Fixed costs belong to the closed ledger too.
        try {
            app(FixedCostService::class)->add($session->fresh(), 'Late fixed cost', 500);
            $this->fail('A closed session accepted a new fixed cost.');
        } catch (HttpException $e) {
            $this->assertSame(409, $e->getStatusCode());
        }

        $this->assertSame('CLOSED', $session->fresh()->status->value);
    }

    public function test_closing_the_same_session_twice_is_refused(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->postJson('/api/admin/sessions/'.$ctx['session']->id.'/close')->assertOk();
        $this->postJson('/api/admin/sessions/'.$ctx['session']->id.'/close')->assertStatus(409);

        $this->assertSame(
            1,
            CanteenSession::query()->where('canteen_id', $ctx['canteen']->id)->where('month_year', '2026-07')->count()
        );
    }

    public function test_the_closed_month_is_still_reported_but_read_only(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/sessions/'.$ctx['session']->id.'/close')->assertOk();

        $report = $this->getJson('/api/reports/canteen?month=2026-06')->assertOk();
        $this->assertSame('CLOSED', $report->json('summary.status'));
        $this->assertSame(140.0, (float) $report->json('summary.total_meal_cost'));
        $this->assertSame(3000.0, (float) $report->json('summary.total_fixed_cost_share'));
    }

    public function test_a_new_member_can_join_the_session_after_the_rollover(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/sessions/'.$ctx['session']->id.'/close')->assertOk();

        $this->travelTo(Carbon::parse('2026-07-05 08:00:00'));

        $this->postJson('/api/admin/users', ['name' => 'July Joiner', 'role' => 'MEMBER'])->assertStatus(201);

        $next = CanteenSession::query()->where('canteen_id', $ctx['canteen']->id)->where('month_year', '2026-07')->firstOrFail();
        $this->assertSame(4, $next->sessionMembers()->count());

        $joiner = SessionMember::query()
            ->where('session_id', $next->id)
            ->whereHas('user', fn ($q) => $q->where('name', 'July Joiner'))
            ->firstOrFail();
        $this->assertTrue((bool) $joiner->is_active);
        $this->assertNull($joiner->left_on);

        $this->assertLedgerInvariants($next);
    }
}
