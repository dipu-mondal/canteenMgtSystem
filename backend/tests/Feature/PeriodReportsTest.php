<?php

namespace Tests\Feature;

use App\Models\BazarExpense;
use App\Models\FixedCost;
use App\Models\MemberDeposit;
use App\Models\RoleTerm;
use App\Models\StaffMember;
use App\Models\SubscriptionPayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The Org Admin's period reports: transactions, subscription payments, manager history, user
 * additions and releases, and staff tenure, each between a From and a To day. Also the role
 * history the Manager History report reads.
 */
class PeriodReportsTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function scenario(): array
    {
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));

        return $this->makeLiveCanteen();
    }

    public function test_every_period_report_needs_both_days_in_order(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        foreach (['transactions', 'payments', 'managers', 'roster-changes', 'staff-tenure'] as $report) {
            $this->getJson("/api/reports/{$report}")->assertStatus(422)->assertJsonValidationErrors(['from', 'to']);
            $this->getJson("/api/reports/{$report}?from=2026-06-20&to=2026-06-01")->assertStatus(422)->assertJsonValidationErrors(['to']);
        }
    }

    public function test_only_the_org_admin_reads_the_period_reports(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['manager']);

        foreach (['transactions', 'payments', 'managers', 'roster-changes', 'staff-tenure'] as $report) {
            $this->getJson("/api/reports/{$report}?from=2026-06-01&to=2026-06-30")->assertForbidden();
        }
    }

    public function test_transactions_are_the_subscription_fund_money_in_from_the_manager_and_out_to_the_company(): void
    {
        $ctx = $this->scenario();
        $session = $ctx['session'];
        $ctx['session']->update(['manager_id' => $ctx['manager']->id]);

        // the canteen's own money never enters the Org Admin's history
        MemberDeposit::query()->create(['session_id' => $session->id, 'user_id' => $ctx['member']->id, 'amount' => 1000, 'method' => 'CASH', 'deposited_at' => '2026-06-02 10:00:00']);
        BazarExpense::query()->create(['session_id' => $session->id, 'recorded_by' => $ctx['manager']->id, 'expense_date' => '2026-06-05', 'items_summary' => 'Rice 10 kg', 'total_amount' => 650]);
        FixedCost::query()->create(['session_id' => $session->id, 'title' => 'Gas', 'monthly_amount' => 300, 'effective_from' => '2026-06-01']);

        // before the period: 200 in, 150 out, so the fund opens on 50
        FixedCost::query()->create(['session_id' => $session->id, 'title' => 'Subscription', 'monthly_amount' => 200, 'is_subscription' => true, 'effective_from' => '2026-05-01']);
        SubscriptionPayment::query()->create(['canteen_id' => $ctx['canteen']->id, 'amount' => 150, 'method' => 'CASH', 'paid_at' => '2026-05-20 09:00:00', 'period_start' => '2026-05-21', 'period_end' => '2026-06-21']);
        // inside it: the manager hands over 100, the admin pays the company 120
        FixedCost::query()->create(['session_id' => $session->id, 'title' => 'Subscription', 'monthly_amount' => 100, 'is_subscription' => true, 'effective_from' => '2026-06-01']);
        SubscriptionPayment::query()->create(['canteen_id' => $ctx['canteen']->id, 'amount' => 120, 'method' => 'ONLINE', 'transaction_ref' => 'BK-77', 'paid_at' => '2026-06-08 09:00:00', 'period_start' => '2026-06-21', 'period_end' => '2026-07-21']);
        // after it: left out
        SubscriptionPayment::query()->create(['canteen_id' => $ctx['canteen']->id, 'amount' => 999, 'method' => 'CASH', 'paid_at' => '2026-06-25 09:00:00', 'period_start' => '2026-07-21', 'period_end' => '2026-08-21']);

        $this->actingAsUser($ctx['admin']);
        $body = $this->getJson('/api/reports/transactions?from=2026-06-01&to=2026-06-10')->assertOk()->json();

        $this->assertSame(['RECEIVED', 'PAID'], array_column($body['rows'], 'type'));
        $this->assertSame([$ctx['manager']->name, 'Software company'], array_column($body['rows'], 'party'));
        $this->assertSame([150.0, 30.0], array_map('floatval', array_column($body['rows'], 'balance')));
        $this->assertEquals(['count' => 2, 'opening' => 50, 'in' => 100, 'out' => 120, 'closing' => 30], $body['totals']);

        // a type filter hides rows but keeps the fund's real balance on each
        $paid = $this->getJson('/api/reports/transactions?from=2026-06-01&to=2026-06-10&type=PAID')->assertOk()->json();
        $this->assertSame(['PAID'], array_column($paid['rows'], 'type'));
        $this->assertSame(30.0, (float) $paid['rows'][0]['balance']);
    }

    public function test_subscription_payments_stay_inside_the_period(): void
    {
        $ctx = $this->scenario();
        foreach (['2026-04-30', '2026-05-31', '2026-06-08'] as $index => $day) {
            SubscriptionPayment::query()->create(['canteen_id' => $ctx['canteen']->id, 'amount' => 100 * ($index + 1), 'method' => $index ? 'ONLINE' : 'CASH', 'paid_at' => "{$day} 09:00:00", 'period_start' => $day, 'period_end' => $day]);
        }

        $this->actingAsUser($ctx['admin']);
        $body = $this->getJson('/api/reports/payments?from=2026-05-01&to=2026-06-30')->assertOk()->json();

        $this->assertSame(['2026-05-31', '2026-06-08'], array_column($body['rows'], 'paid_at'));
        $this->assertSame(500.0, (float) $body['totals']['amount']);
        $this->assertSame(0.0, (float) $body['totals']['cash']);
    }

    public function test_a_handover_keeps_the_old_managers_term_in_the_history(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        // the manager has held the role since the start of the month (the live canteen's fixture)
        RoleTerm::query()->where('user_id', $ctx['manager']->id)->update(['started_on' => '2026-06-01']);

        $this->travelTo(Carbon::parse('2026-06-15 09:00:00'));
        $this->patchJson('/api/admin/users/'.$ctx['member']->id, ['role' => 'MANAGER'])->assertOk();

        $old = RoleTerm::query()->where('user_id', $ctx['manager']->id)->where('role', 'MANAGER')->first();
        $this->assertSame('2026-06-14', $old->ended_on->toDateString(), 'The old manager term did not end the day before.');
        $this->assertTrue(RoleTerm::query()->where('user_id', $ctx['manager']->id)->where('role', 'MEMBER')->whereNull('ended_on')->exists());

        $body = $this->getJson('/api/reports/managers?from=2026-06-01&to=2026-06-30')->assertOk()->json();
        $this->assertSame([$ctx['manager']->name, $ctx['member']->name], array_column($body['rows'], 'name'));
        $this->assertSame(['ENDED', 'CURRENT'], array_column($body['rows'], 'status'));
        // 1-14 June, then 15 June up to today
        $this->assertSame([14, 1], array_column($body['rows'], 'days_in_period'));
        $this->assertSame(2, $body['totals']['managers']);

        // a period before the handover shows only the old manager
        $before = $this->getJson('/api/reports/managers?from=2026-06-01&to=2026-06-10')->assertOk()->json();
        $this->assertSame([$ctx['manager']->name], array_column($before['rows'], 'name'));
    }

    public function test_a_deactivated_manager_term_ends_that_day(): void
    {
        $ctx = $this->scenario();
        $this->actingAsUser($ctx['admin']);

        $this->patchJson('/api/admin/users/'.$ctx['manager']->id, ['status' => 'INACTIVE'])->assertOk();

        $term = RoleTerm::query()->where('user_id', $ctx['manager']->id)->latest('id')->first();
        $this->assertSame('2026-06-10', $term->ended_on?->toDateString());
    }

    public function test_roster_changes_list_additions_and_releases(): void
    {
        $ctx = $this->scenario();
        $ctx['other']->forceFill(['created_at' => '2026-05-20 10:00:00'])->save();
        $ctx['member']->forceFill(['status' => 'INACTIVE', 'deactivated_on' => '2026-06-09'])->save();

        $this->actingAsUser($ctx['admin']);
        $body = $this->getJson('/api/reports/roster-changes?from=2026-06-01&to=2026-06-30')->assertOk()->json();

        // the manager and the member were added on 10 June; the member was released on 9 June
        $this->assertSame(2, $body['totals']['added']);
        $this->assertSame(1, $body['totals']['released']);
        // one row per person, each with both days: the member added on 10 June and released on 9
        // June, the manager added on 10 June and still on the roster; the other member was added
        // in May and never released, so stays out
        $byUser = array_column($body['rows'], null, 'user_id');
        $this->assertCount(2, $body['rows']);
        $this->assertSame(['2026-06-10', '2026-06-09'], [$byUser[$ctx['member']->id]['added_on'], $byUser[$ctx['member']->id]['released_on']]);
        $this->assertSame(['2026-06-10', null], [$byUser[$ctx['manager']->id]['added_on'], $byUser[$ctx['manager']->id]['released_on']]);
        $this->assertArrayNotHasKey($ctx['other']->id, $byUser);
        $this->assertNotContains($ctx['admin']->id, array_column($body['rows'], 'user_id'));

        $released = $this->getJson('/api/reports/roster-changes?from=2026-06-01&to=2026-06-30&event=RELEASED')->assertOk()->json();
        $this->assertSame([$ctx['member']->id], array_column($released['rows'], 'user_id'));
    }

    public function test_staff_tenure_counts_whole_tenure_and_days_in_period(): void
    {
        $ctx = $this->scenario();
        $base = ['canteen_id' => $ctx['canteen']->id, 'job' => 'CLEANER', 'phone' => '0171', 'short_address' => 'Road'];
        $chef = StaffMember::query()->create($base + ['first_name' => 'Abdul', 'last_name' => 'Karim', 'job' => 'MAIN_CHEF', 'joined_on' => '2025-03-01', 'status' => 'ACTIVE', 'monthly_salary' => 12000]);
        StaffMember::query()->create($base + ['first_name' => 'Rahim', 'last_name' => 'Uddin', 'joined_on' => '2026-01-01', 'status' => 'INACTIVE', 'deactivated_on' => '2026-06-05']);
        StaffMember::query()->create($base + ['first_name' => 'Gone', 'last_name' => 'Before', 'joined_on' => '2025-01-01', 'status' => 'INACTIVE', 'deactivated_on' => '2025-12-31']);

        $this->actingAsUser($ctx['admin']);
        $body = $this->getJson('/api/reports/staff-tenure?from=2026-06-01&to=2026-06-30')->assertOk()->json();

        // the one who left before the period is not listed
        $this->assertSame(['Abdul Karim', 'Rahim Uddin'], array_column($body['rows'], 'name'));
        // 1-10 June (today), and 1-5 June
        $this->assertSame([10, 5], array_column($body['rows'], 'days_in_period'));
        $this->assertSame(['years' => 1, 'months' => 3, 'days' => 9], $body['rows'][0]['tenure']);
        $this->assertSame('2026-06-05', $body['rows'][1]['left_on']);

        $one = $this->getJson('/api/reports/staff-tenure?from=2026-06-01&to=2026-06-30&staff_id='.$chef->id)->assertOk()->json();
        $this->assertSame(['Abdul Karim'], array_column($one['rows'], 'name'));
        $this->assertSame(12000.0, (float) $one['rows'][0]['monthly_salary']);
    }

    public function test_context_lists_the_staff_for_the_org_admin_only(): void
    {
        $ctx = $this->scenario();
        StaffMember::query()->create(['canteen_id' => $ctx['canteen']->id, 'first_name' => 'Abdul', 'last_name' => 'Karim', 'job' => 'MAIN_CHEF', 'phone' => '0171', 'short_address' => 'Road', 'joined_on' => '2026-01-01', 'status' => 'ACTIVE']);

        $this->actingAsUser($ctx['admin']);
        $this->assertSame(['Abdul Karim'], array_column($this->getJson('/api/reports/context')->json('staff'), 'name'));

        $this->actingAsUser($ctx['manager']);
        $this->assertSame([], $this->getJson('/api/reports/context')->json('staff'));
    }
}
