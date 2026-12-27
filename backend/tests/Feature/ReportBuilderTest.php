<?php

namespace Tests\Feature;

use App\Models\MemberDeposit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/** The Reports page: the options sheet's context, and the meal and deposit reports it prints. */
class ReportBuilderTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function scenario(): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        return $this->makeLiveCanteen();
    }

    public function test_context_lists_the_letterhead_months_and_people(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $body = $this->getJson('/api/reports/context')->assertOk()->json();

        $this->assertSame('Test Canteen', $body['canteen']['name']);
        $this->assertSame([['month_year' => '2026-06', 'status' => 'OPEN']], $body['months']);
        // the manager and both members, never the org admin
        $this->assertCount(3, $body['people']);
        $this->assertNotContains($ctx['admin']->id, array_column($body['people'], 'id'));
    }

    public function test_meal_report_rows_and_totals_follow_the_filters(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'breakfast' => 1, 'lunch' => 1, 'dinner' => 1])->assertStatus(201);
        $this->actingAsUser($ctx['other']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'breakfast' => 0, 'lunch' => 2, 'dinner' => 0])->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $all = $this->getJson('/api/reports/meals?month=2026-06')->assertOk()->json();
        $this->assertCount(2, $all['rows']);
        $this->assertSame(5, $all['totals']['total_qty']);
        // 175 + 2 x 70
        $this->assertSame(315.0, (float) $all['totals']['cost']);

        $one = $this->getJson('/api/reports/meals?month=2026-06&user_id='.$ctx['other']->id)->assertOk()->json();
        $this->assertCount(1, $one['rows']);
        $this->assertSame(2, $one['totals']['lunch_qty']);

        $range = $this->getJson('/api/reports/meals?month=2026-06&from=2026-06-12&to=2026-06-30')->assertOk()->json();
        $this->assertSame(['2026-06-12'], array_column($range['rows'], 'meal_date'));
    }

    public function test_deposit_report_splits_cash_and_online(): void
    {
        $ctx = $this->scenario();

        MemberDeposit::query()->create(['session_id' => $ctx['session']->id, 'user_id' => $ctx['member']->id, 'amount' => 500, 'method' => 'CASH', 'deposited_at' => now()]);
        MemberDeposit::query()->create(['session_id' => $ctx['session']->id, 'user_id' => $ctx['other']->id, 'amount' => 300, 'method' => 'ONLINE_MFS', 'transaction_ref' => 'BK-1', 'deposited_at' => now()]);

        $this->actingAsUser($ctx['manager']);
        $body = $this->getJson('/api/reports/deposits')->assertOk()->json();
        $this->assertSame(2, $body['totals']['count']);
        $this->assertSame(500.0, (float) $body['totals']['cash']);
        $this->assertSame(300.0, (float) $body['totals']['online']);
        $this->assertSame(800.0, (float) $body['totals']['amount']);

        $cash = $this->getJson('/api/reports/deposits?method=CASH')->assertOk()->json();
        $this->assertCount(1, $cash['rows']);
        $this->assertSame($ctx['member']->name, $cash['rows'][0]['user_name']);
    }

    public function test_members_cannot_build_canteen_reports(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->getJson('/api/reports/context')->assertForbidden();
        $this->getJson('/api/reports/meals')->assertForbidden();
        $this->getJson('/api/reports/deposits')->assertForbidden();
    }
}
