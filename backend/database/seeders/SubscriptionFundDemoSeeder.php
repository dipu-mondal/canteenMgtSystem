<?php

namespace Database\Seeders;

use App\Enums\PaymentMethod;
use App\Enums\SessionStatus;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\FixedCost;
use App\Models\SubscriptionPayment;
use App\Models\User;
use App\Services\FixedCostService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

/**
 * Demo data for the Org Admin's subscription fund, for one canteen (DEMO_CANTEEN_ID, else the first):
 * a ৳1,000 subscription share in each of Sep–Dec 2026 (Sep–Nov as closed sessions with no members)
 * and three payments to the software company, so the fund ends at ৳1,000.
 *
 *   php artisan db:seed --class=SubscriptionFundDemoSeeder
 *
 * Running it again adds nothing that is already there.
 */
class SubscriptionFundDemoSeeder extends Seeder
{
    private const SHARE = 1000.0;

    public function run(): void
    {
        $canteen = Canteen::query()->find(env('DEMO_CANTEEN_ID')) ?? Canteen::query()->orderBy('id')->first();
        if ($canteen === null) {
            $this->command?->warn('No canteen to seed.');

            return;
        }

        $current = CanteenSession::query()->where('canteen_id', $canteen->id)->where('month_year', '2026-12')->first();

        foreach (['2026-09', '2026-10', '2026-11'] as $month) {
            $start = Carbon::parse($month.'-01');
            $session = CanteenSession::query()->firstOrCreate(
                ['canteen_id' => $canteen->id, 'month_year' => $month],
                [
                    'manager_user_id' => $current?->manager_user_id,
                    'breakfast_rate' => $current?->breakfast_rate ?? 0,
                    'lunch_rate' => $current?->lunch_rate ?? 0,
                    'dinner_rate' => $current?->dinner_rate ?? 0,
                    'cutoffs_json' => $current?->cutoffs_json,
                    'status' => SessionStatus::CLOSED->value,
                    'closed_at' => $start->copy()->endOfMonth(),
                ],
            );
            $this->share($session, $start);
        }

        if ($current !== null) {
            $this->share($current, Carbon::parse('2026-12-01'));
            app(FixedCostService::class)->recalculate($current);
        }

        $admin = User::query()->where('canteen_id', $canteen->id)->where('role', 'ORG_ADMIN')->first();
        $payments = [
            ['2026-09-30 11:20:00', PaymentMethod::ONLINE, 'BKASH-7741', '2027-12-21', '2028-01-21'],
            ['2026-10-31 16:05:00', PaymentMethod::ONLINE, 'NAGAD-2290', '2028-01-21', '2028-02-21'],
            ['2026-11-30 12:40:00', PaymentMethod::CASH, null, '2028-02-21', '2028-03-21'],
        ];

        foreach ($payments as [$at, $method, $reference, $from, $to]) {
            SubscriptionPayment::query()->firstOrCreate(
                ['canteen_id' => $canteen->id, 'paid_at' => Carbon::parse($at)],
                [
                    'paid_by_admin_id' => $method === PaymentMethod::ONLINE ? $admin?->id : null,
                    'amount' => self::SHARE,
                    'method' => $method->value,
                    'transaction_ref' => $reference,
                    'period_start' => $from,
                    'period_end' => $to,
                    'recorded_by' => $admin?->id ?? User::query()->orderBy('id')->value('id'),
                ],
            );
        }

        // the three months paid for run on from the end of the free year
        $canteen->forceFill(['subscription_expires_at' => Carbon::parse('2028-03-21')])->save();

        $this->command?->info("Subscription fund demo seeded for {$canteen->name}.");
    }

    private function share(CanteenSession $session, Carbon $start): void
    {
        $exists = FixedCost::query()->where('session_id', $session->id)->where('is_subscription', true)->exists();
        if ($exists) {
            return;
        }

        $cost = FixedCost::query()->create([
            'session_id' => $session->id,
            'title' => 'Software subscription',
            'monthly_amount' => self::SHARE,
            'is_subscription' => true,
            'effective_from' => $start->toDateString(),
            'daily_per_member_share' => 0,
        ]);
        $cost->forceFill(['created_at' => $start->copy()->setTime(9, 0), 'updated_at' => $start->copy()->setTime(9, 0)])->saveQuietly();
    }
}
