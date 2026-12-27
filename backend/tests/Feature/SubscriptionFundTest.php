<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\FixedCost;
use App\Models\SubscriptionPayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The Org Admin's subscription fund: what the manager sets aside as a Subscription fixed cost comes
 * in, and the Org Admin pays the software company out of it, never beyond its balance.
 */
class SubscriptionFundTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    private function share(array $ctx, float $amount, bool $subscription = true, string $title = 'Subscription'): int
    {
        return $this->actingAsUser($ctx['manager'])
            ->postJson('/api/fixed-costs', ['title' => $title, 'monthly_amount' => $amount, 'is_subscription' => $subscription])
            ->assertCreated()
            ->json('fixed_cost.id');
    }

    private function fund(array $ctx): array
    {
        return $this->actingAsUser($ctx['admin'])->getJson('/api/admin/billing')->assertOk()->json('fund');
    }

    public function test_subscription_fixed_costs_fill_the_fund_and_others_do_not(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->share($ctx, 1000);
        $this->share($ctx, 3000, false, 'Cook salary');

        $fund = $this->fund($ctx);
        $this->assertSame(1000.0, (float) $fund['received']);
        $this->assertSame(0.0, (float) $fund['paid']);
        $this->assertSame(1000.0, (float) $fund['balance']);
        $this->assertCount(1, $fund['entries']);
        $this->assertSame('IN', $fund['entries'][0]['kind']);
        $this->assertSame('Subscription share · '.$ctx['session']->month_year, $fund['entries'][0]['label']);

        $rows = $this->actingAsUser($ctx['manager'])->getJson('/api/fixed-costs')->json('fixed_costs');
        $this->assertEqualsCanonicalizing([true, false], array_column($rows, 'is_subscription'));
    }

    public function test_paying_more_than_the_balance_is_refused_and_nothing_changes(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->share($ctx, 1000);
        $expires = $ctx['canteen']->refresh()->subscription_expires_at;

        $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/billing/pay', ['amount' => 1000.01, 'months' => 1])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['amount']);

        $this->assertSame(0, SubscriptionPayment::query()->count());
        $this->assertEquals($expires, $ctx['canteen']->refresh()->subscription_expires_at);
        $this->assertSame(1000.0, (float) $this->fund($ctx)['balance']);
    }

    public function test_paying_exactly_the_balance_empties_the_fund_and_extends_cover(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->share($ctx, 1000);

        $paid = $this->actingAsUser($ctx['admin'])
            ->postJson('/api/admin/billing/pay', ['amount' => 1000, 'months' => 1, 'transaction_ref' => 'BKASH-1'])
            ->assertCreated();
        $this->assertSame(0.0, (float) $paid->json('fund.balance'));
        $this->assertNotNull($ctx['canteen']->refresh()->subscription_expires_at);

        $fund = $this->fund($ctx);
        $this->assertSame(1000.0, (float) $fund['paid']);
        $this->assertSame(['OUT', 'IN'], array_column($fund['entries'], 'kind'));
        $this->assertSame('Paid to the software company', $fund['entries'][0]['label']);
        $this->assertSame([0.0, 1000.0], array_map('floatval', array_column($fund['entries'], 'balance')));
    }

    public function test_another_canteens_fund_never_shows(): void
    {
        $ctx = $this->makeLiveCanteen();
        $elsewhere = $this->makeLiveCanteen();
        $this->share($elsewhere, 5000);

        $fund = $this->fund($ctx);
        $this->assertSame(0.0, (float) $fund['balance']);
        $this->assertSame([], $fund['entries']);
    }

    public function test_removing_a_subscription_cost_that_was_spent_is_refused(): void
    {
        $ctx = $this->makeLiveCanteen();
        $id = $this->share($ctx, 1000);
        $this->actingAsUser($ctx['admin'])->postJson('/api/admin/billing/pay', ['amount' => 600, 'months' => 1])->assertCreated();

        $this->actingAsUser($ctx['manager'])
            ->deleteJson("/api/fixed-costs/{$id}")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['fixed_cost']);
        $this->assertNotNull(FixedCost::query()->find($id));
    }

    public function test_removing_an_unspent_subscription_cost_is_allowed(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->share($ctx, 1000);
        $second = $this->share($ctx, 500);
        $this->actingAsUser($ctx['admin'])->postJson('/api/admin/billing/pay', ['amount' => 1000, 'months' => 1])->assertCreated();

        // 1500 in, 1000 out: taking the 500 share away leaves exactly 0
        $this->actingAsUser($ctx['manager'])->deleteJson("/api/fixed-costs/{$second}")->assertOk();
        $this->assertSame(0.0, (float) $this->fund($ctx)['balance']);
    }

    public function test_cash_recorded_by_the_super_admin_counts_out_without_a_cap(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->share($ctx, 1000);
        $superAdmin = $this->makeUser(null, Role::SUPER_ADMIN);

        $this->actingAsUser($superAdmin)
            ->postJson("/api/super-admin/canteens/{$ctx['canteen']->id}/subscription-payments", ['amount' => 1500, 'months' => 1])
            ->assertCreated();

        $fund = $this->fund($ctx);
        $this->assertSame(1500.0, (float) $fund['paid']);
        $this->assertSame(-500.0, (float) $fund['balance']);
        $this->assertSame('Cash paid to the software company', $fund['entries'][0]['label']);
    }
}
