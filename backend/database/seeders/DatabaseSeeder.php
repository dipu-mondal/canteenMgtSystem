<?php

namespace Database\Seeders;

use App\Enums\AccountState;
use App\Enums\AdScope;
use App\Enums\DepositMethod;
use App\Enums\NoticeScope;
use App\Enums\Role;
use App\Enums\SessionStatus;
use App\Enums\SubscriptionStatus;
use App\Models\Advertisement;
use App\Models\BazarExpense;
use App\Models\FixedCost;
use App\Models\MealBooking;
use App\Models\MemberDeposit;
use App\Models\Canteen;
use App\Models\CanteenSession;
use App\Models\Notice;
use App\Models\SessionMember;
use App\Models\User;
use App\Services\FixedCostService;
use App\Services\MealSlotDefaults;
use App\Services\TenantService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $superAdmin = User::query()->create([
            'canteen_id' => null,
            'name' => 'Platform Super Admin',
            'login_id' => 'superadmin',
            'email' => 'superadmin@canteen.test',
            'password' => Hash::make('Super@123'),
            'role' => Role::SUPER_ADMIN,
            'status' => 'ACTIVE',
        ]);

        $canteen = Canteen::query()->create([
            'name' => 'Green Valley Canteen',
            'address' => 'House 12, Road 4, Dhanmondi, Dhaka',
            'phone' => '+8801700000001',
            'setup_completed' => true,
            'free_until' => now()->addYear(),
            'subscription_status' => SubscriptionStatus::FREE_WINDOW,
            'account_state' => AccountState::ACTIVE,
        ]);

        $orgAdmin = User::query()->create([
            'canteen_id' => $canteen->id,
            'name' => 'Rafiq Hasan',
            'login_id' => 'admin1',
            'email' => 'admin1@canteen.test',
            'phone' => '+8801700000002',
            'password' => Hash::make('Admin@123'),
            'role' => Role::ORG_ADMIN,
            'status' => 'ACTIVE',
        ]);

        $manager = User::query()->create([
            'canteen_id' => $canteen->id,
            'name' => 'Sabbir Ahmed',
            'login_id' => 'manager1',
            'email' => 'manager1@canteen.test',
            'phone' => '+8801700000003',
            'password' => Hash::make('Manager@123'),
            'role' => Role::MANAGER,
            'status' => 'ACTIVE',
        ]);

        $memberA = User::query()->create([
            'canteen_id' => $canteen->id,
            'name' => 'Nusrat Jahan',
            'login_id' => 'member1',
            'email' => 'member1@canteen.test',
            'phone' => '+8801700000004',
            'password' => Hash::make('Member@123'),
            'role' => Role::MEMBER,
            'status' => 'ACTIVE',
        ]);

        $memberB = User::query()->create([
            'canteen_id' => $canteen->id,
            'name' => 'Tanvir Islam',
            'login_id' => 'member2',
            'email' => 'member2@canteen.test',
            'phone' => '+8801700000005',
            'password' => Hash::make('Member@123'),
            'role' => Role::MEMBER,
            'status' => 'ACTIVE',
        ]);

        /** @var TenantService $tenant */
        $tenant = app(TenantService::class);
        /** @var FixedCostService $fixedCosts */
        $fixedCosts = app(FixedCostService::class);

        $session = $tenant->openSession($canteen, [
            'month_year' => now()->format('Y-m'),
            'breakfast_rate' => 40,
            'lunch_rate' => 70,
            'dinner_rate' => 65,
            'cutoffs_json' => app(MealSlotDefaults::class)->cutoffs(),
            'manager_user_id' => $manager->id,
        ]);

        foreach ([$manager, $memberA, $memberB] as $user) {
            $fixedCosts->registerMember($session, $user, $session->monthStart());
        }

        $fixedCosts->add($session, 'Cook salary', 3000);

        $today = now()->toDateString();

        MealBooking::query()->create([
            'session_id' => $session->id,
            'user_id' => $memberA->id,
            'meal_date' => $today,
            'breakfast_qty' => 1,
            'lunch_qty' => 1,
            'dinner_qty' => 1,
            'status' => 'PENDING',
        ]);

        MealBooking::query()->create([
            'session_id' => $session->id,
            'user_id' => $memberB->id,
            'meal_date' => $today,
            'breakfast_qty' => 0,
            'lunch_qty' => 1,
            'dinner_qty' => 1,
            'status' => 'ACCEPTED',
            'accepted_at' => now(),
            'accepted_by' => $manager->id,
        ]);

        MemberDeposit::query()->create([
            'session_id' => $session->id,
            'user_id' => $memberA->id,
            'amount' => 2000,
            'method' => DepositMethod::CASH,
            'transaction_ref' => 'CASH-001',
            'recorded_by' => $manager->id,
            'deposited_at' => now(),
        ]);

        MemberDeposit::query()->create([
            'session_id' => $session->id,
            'user_id' => $memberB->id,
            'amount' => 1500,
            'method' => DepositMethod::ONLINE_MFS,
            'transaction_ref' => 'MFS-778812',
            'recorded_by' => null,
            'deposited_at' => now(),
        ]);

        BazarExpense::query()->create([
            'session_id' => $session->id,
            'recorded_by' => $manager->id,
            'expense_date' => $today,
            'items_summary' => 'Rice 10kg, oil 2L, vegetables',
            'total_amount' => 1450,
        ]);

        FixedCost::query()->where('session_id', $session->id)->update([
            'daily_per_member_share' => round(3000 / $session->daysInSession() / 3, 4),
        ]);

        Notice::query()->create([
            'canteen_id' => null,
            'posted_by' => $superAdmin->id,
            'poster_role' => Role::SUPER_ADMIN->value,
            'scope' => NoticeScope::PLATFORM_GLOBAL,
            'title' => 'Platform maintenance window',
            'body' => 'The platform will be updated this Friday between 02:00 and 03:00.',
        ]);

        Notice::query()->create([
            'canteen_id' => $canteen->id,
            'posted_by' => $orgAdmin->id,
            'poster_role' => Role::ORG_ADMIN->value,
            'scope' => NoticeScope::CANTEEN_INTERNAL,
            'title' => 'Monthly bazar schedule',
            'body' => 'Bazar will be bought every Saturday morning. Please book meals by Friday night.',
        ]);

        Advertisement::query()->create([
            'scope' => AdScope::PLATFORM,
            'canteen_id' => null,
            'title' => 'Get 20% off your next subscription',
            'body' => 'Renew before the end of this month with any MFS wallet.',
            'priority' => 10,
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addMonth(),
            'is_active' => true,
            'created_by' => $superAdmin->id,
        ]);

        Advertisement::query()->create([
            'scope' => AdScope::ORGANIZATION,
            'canteen_id' => $canteen->id,
            'title' => 'Friday special: beef tehari',
            'body' => 'Book your Friday lunch before 09:00 to reserve a plate.',
            'priority' => 5,
            'starts_at' => now()->subDay(),
            'ends_at' => now()->addMonth(),
            'is_active' => true,
            'created_by' => $orgAdmin->id,
        ]);

        $this->command?->info('Seeded: superadmin/Super@123, admin1/Admin@123, manager1/Manager@123, member1|member2/Member@123');
    }
}
