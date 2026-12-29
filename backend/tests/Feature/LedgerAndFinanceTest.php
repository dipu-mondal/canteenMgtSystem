<?php

namespace Tests\Feature;

use App\Models\BazarExpense;
use App\Models\FixedCost;
use App\Models\MemberDeposit;
use App\Models\SessionMember;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * BR-04 pricing, BR-08 bazar, BR-09 fixed-cost formula, BR-10 mid-month changes,
 * BR-11 deposits, BR-12 live payable, BR-14 canteen reports.
 */
class LedgerAndFinanceTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function scenario(): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        return $this->makeLiveCanteen();
    }

    public function test_meal_cost_uses_the_session_slot_rates(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['member']);

        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'breakfast' => 1, 'lunch' => 1, 'dinner' => 1])
            ->assertStatus(201);

        $statement = $this->getJson('/api/member/ledger')->assertOk()->json('statement');

        // 40 + 70 + 65
        $this->assertSame(175.0, (float) $statement['meal_cost']);
        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_the_ledger_lists_the_members_own_bookings_of_the_session(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['other']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'lunch' => 1])->assertStatus(201);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-12', 'dinner' => 2])->assertStatus(201);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'breakfast' => 1, 'lunch' => 1])->assertStatus(201);

        $ledger = $this->getJson('/api/member/ledger')->assertOk();

        // the Meals table: this member's bookings only, by day, as the bookings list gives them
        $this->assertSame(['2026-06-11', '2026-06-12'], array_column($ledger->json('bookings'), 'meal_date'));
        $this->assertSame(
            $this->getJson('/api/member/bookings')->json('bookings'),
            $ledger->json('bookings'),
        );
        $first = $ledger->json('bookings.0');
        $this->assertSame([1, 1, 0], [$first['breakfast_qty'], $first['lunch_qty'], $first['dinner_qty']]);
        $this->assertSame('PENDING', $first['status']);
        $this->assertArrayHasKey('carry_over_amount', $first);
    }

    public function test_fixed_costs_split_over_members_and_session_days(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['manager']);

        $this->postJson('/api/fixed-costs', ['title' => 'Cook salary', 'monthly_amount' => 1800])
            ->assertStatus(201);
        $this->postJson('/api/fixed-costs', ['title' => 'Utilities', 'monthly_amount' => 1200])
            ->assertStatus(201);

        // 3000 / 3 members / 30 days  ->  1000 per member for the month
        foreach ([$ctx['manager'], $ctx['member'], $ctx['other']] as $user) {
            $statement = $this->ledger()->memberStatement($ctx['session'], $user);
            $this->assertSame(1000.0, (float) $statement['fixed_cost_share']);
        }

        $summary = $this->ledger()->sessionSummary($ctx['session']);
        $this->assertSame(3000.0, (float) $summary['total_fixed_cost_share']);

        // The stored helper column is the per-day share of the whole canteen.
        $this->assertSame(3000.0, (float) FixedCost::query()->sum('monthly_amount'));
        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_a_mid_month_join_redistributes_shares_but_keeps_the_canteen_total(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/fixed-costs', ['title' => 'Cook salary', 'monthly_amount' => 3000])->assertStatus(201);

        $before = $this->ledger()->memberStatement($ctx['session'], $ctx['member']);

        // BR-10: a new member joins on the 16th.
        $late = $this->makeUser($ctx['canteen'], \App\Enums\Role::MEMBER, ['name' => 'Late Joiner']);
        $this->join($ctx['session'], $late, Carbon::parse('2026-06-16'));

        $after = $this->ledger()->memberStatement($ctx['session'], $ctx['member']);
        $lateStatement = $this->ledger()->memberStatement($ctx['session'], $late);

        // Three members all month, then four from the 16th:
        // 15 days x 3000/3/30 = 500, plus 15 days x 3000/4/30 = 375
        $this->assertSame(875.0, (float) $after['fixed_cost_share']);
        // The late joiner only pays from the 16th: 15 x 3000/4/30 = 375
        $this->assertSame(375.0, (float) $lateStatement['fixed_cost_share']);

        $this->assertSame(1000.0, (float) $before['fixed_cost_share']);
        $this->assertSame(3000.0, round((float) $this->ledger()->sessionSummary($ctx['session'])['total_fixed_cost_share'], 2));

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_removing_a_member_mid_month_redistributes_the_remaining_days(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/fixed-costs', ['title' => 'Cook salary', 'monthly_amount' => 3000])->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $this->patchJson('/api/admin/users/'.$ctx['other']->id, ['status' => 'INACTIVE'])->assertOk();

        $other = SessionMember::query()
            ->where('session_id', $ctx['session']->id)
            ->where('user_id', $ctx['other']->id)
            ->firstOrFail();

        $this->assertFalse((bool) $other->is_active);
        $this->assertNotNull($other->left_on);

        // Two members stay: 3000/2 = 1500 each for the remaining days.
        $statement = $this->ledger()->memberStatement($ctx['session'], $ctx['member']);
        $this->assertGreaterThan(1000.0, (float) $statement['fixed_cost_share']);
        // Paisa rounding can drift a cent across members, never more.
        $this->assertEqualsWithDelta(3000.0, (float) $this->ledger()->sessionSummary($ctx['session'])['total_fixed_cost_share'], 0.02);

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_cash_and_online_deposits_update_the_live_balance(): void
    {
        $ctx = $this->scenario();

        // Manager records a cash deposit for the member (BR-11).
        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/deposits', [
            'user_id' => $ctx['member']->id,
            'amount' => 1200,
            'transaction_ref' => 'CASH-1',
        ])->assertStatus(201);

        // Member tops up through the online gateway (BR-11).
        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/deposits', ['amount' => 800, 'transaction_ref' => 'MFS-77'])
            ->assertStatus(201);

        $statement = $this->getJson('/api/member/ledger')->assertOk()->json('statement');
        $this->assertSame(2000.0, (float) $statement['total_deposits']);
        $this->assertSame(2000.0, (float) $statement['net_balance']);

        $this->assertSame(1200.0, (float) MemberDeposit::query()->where('method', 'CASH')->sum('amount'));
        $this->assertSame(800.0, (float) MemberDeposit::query()->where('method', 'ONLINE_MFS')->sum('amount'));

        // Cash in hand only counts the cash channel.
        $this->actingAsUser($ctx['manager']);
        $cash = $this->getJson('/api/manager/cash-in-hand')->assertOk();
        $this->assertSame(1200.0, (float) $cash->json('cash.cash_in_hand'));

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_a_deposit_cannot_be_recorded_for_a_user_of_another_canteen(): void
    {
        $ctx = $this->scenario();
        $otherCanteen = $this->makeCanteen(['name' => 'Other Canteen']);
        $outsider = $this->makeUser($otherCanteen, \App\Enums\Role::MEMBER);

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/deposits', ['user_id' => $outsider->id, 'amount' => 500])
            ->assertStatus(404);

        $this->assertSame(0, MemberDeposit::query()->count());
    }

    public function test_bazar_expenses_reduce_the_manager_cash_in_hand(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/deposits', ['user_id' => $ctx['member']->id, 'amount' => 2000])->assertStatus(201);
        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-06-11',
            'bazar_item_id' => $this->bazarItem($ctx['canteen'])->id,
            'bazar_unit_id' => $this->bazarUnit($ctx['canteen'])->id,
            'quantity' => 10,
            'total_amount' => 900,
        ])->assertStatus(201);
        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-06-12',
            'bazar_item_id' => $this->bazarItem($ctx['canteen'], 'Vegetables')->id,
            'bazar_unit_id' => $this->bazarUnit($ctx['canteen'], 'bundle')->id,
            'quantity' => 3,
            'total_amount' => 300,
        ])->assertStatus(201);

        $cash = $this->getJson('/api/manager/cash-in-hand')->assertOk();
        $this->assertSame(1200.0, (float) $cash->json('cash.total_bazar_expenses'));
        $this->assertSame(800.0, (float) $cash->json('cash.cash_in_hand'));

        $report = $this->getJson('/api/reports/canteen')->assertOk();
        $this->assertSame(1200.0, (float) $report->json('summary.total_bazar'));
        $this->assertSame(800.0, (float) $report->json('summary.cash_in_hand'));

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_bazar_dates_outside_the_session_month_are_rejected(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['manager']);

        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-07-03',
            'bazar_item_id' => $this->bazarItem($ctx['canteen'])->id,
            'bazar_unit_id' => $this->bazarUnit($ctx['canteen'])->id,
            'quantity' => 1,
            'total_amount' => 100,
        ])->assertStatus(422);

        $this->assertSame(0, BazarExpense::query()->count());
    }

    public function test_the_canteen_report_carries_every_member_statement_and_totals(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/fixed-costs', ['title' => 'Cook salary', 'monthly_amount' => 3000])->assertStatus(201);
        $this->postJson('/api/manager/deposits', ['user_id' => $ctx['member']->id, 'amount' => 500])->assertStatus(201);

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'lunch' => 2])->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $report = $this->getJson('/api/reports/canteen')->assertOk();

        $this->assertSame($ctx['session']->month_year, $report->json('summary.month_year'));
        $this->assertCount(3, collect($report->json('summary.members')));
        $this->assertSame(140.0, (float) $report->json('summary.total_meal_cost'));
        $this->assertSame(500.0, (float) $report->json('summary.total_deposits'));
        $this->assertSame(3000.0, (float) $report->json('summary.total_fixed_cost_share'));
        // Payable = 140 meal + 3000 fixed share; deposits only move the net balance.
        $this->assertSame(3140.0, (float) $report->json('summary.total_payable'));

        $this->assertLedgerInvariants($ctx['session']);
    }

    public function test_a_member_only_sees_their_own_report(): void
    {
        $ctx = $this->scenario();

        $this->actingAsUser($ctx['member']);
        $this->postJson('/api/member/bookings', ['meal_date' => '2026-06-11', 'lunch' => 1])->assertStatus(201);
        $this->postJson('/api/member/deposits', ['amount' => 300])->assertStatus(201);

        $mine = $this->getJson('/api/reports/me')->assertOk();
        $rows = collect($mine->json('statements'));
        $this->assertCount(1, $rows);
        $this->assertSame(70.0, (float) $rows->first()['meal_cost']);
        $this->assertSame(300.0, (float) $rows->first()['total_deposits']);

        // The canteen-wide report is not theirs.
        $this->getJson('/api/reports/canteen')->assertStatus(403);
    }
}
