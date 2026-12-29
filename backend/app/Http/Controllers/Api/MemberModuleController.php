<?php

namespace App\Http\Controllers\Api;

use App\Enums\DepositMethod;
use App\Enums\MealSlot;
use App\Models\Canteen;
use App\Models\MealBooking;
use App\Models\MemberDeposit;
use App\Models\CanteenSession;
use App\Models\User;
use App\Services\LedgerService;
use App\Services\MealBookingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** The Member module - a Manager holds it too (BR-23). */
class MemberModuleController extends ApiController
{
    public function __construct(
        private readonly MealBookingService $bookings,
        private readonly LedgerService $ledger,
    ) {}

    /** Session config the member UI needs: rates, cut-offs, enabled slots. */
    public function session(Request $request): JsonResponse
    {
        $user = $request->user();
        $session = $this->sessionFor($user, $request->query('month'));

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
                'breakfast_rate' => $session->breakfast_rate,
                'lunch_rate' => $session->lunch_rate,
                'dinner_rate' => $session->dinner_rate,
                'cutoffs_json' => $session->cutoffs_json,
                'days_in_session' => $session->daysInSession(),
            ],
            'enabled_slots' => $this->enabledSlots($user),
            'cutoff_status' => $this->cutoffStatus($session),
            'rules' => $this->bookingRules($session),
            'today' => Carbon::now()->toDateString(),
            'my_booking_today' => ($b = $this->bookings->findBooking($session, $user, Carbon::now())) === null
                ? null
                : $this->bookingRow($b),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $session = $this->sessionFor($user, $request->query('month'));

        $bookings = $this->myBookings($session, $user);

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
            ],
            'bookings' => $bookings,
            'statement' => $this->ledger->memberStatement($session, $user),
            'cutoff_status' => $this->cutoffStatus($session),
        ]);
    }

    /** BR-03: quantity 0 up to the admin's max per enabled slot, locked after its cut-off. */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'meal_date' => ['required', 'date'],
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
            'breakfast' => ['nullable', 'integer', 'min:0', 'max:255'],
            'lunch' => ['nullable', 'integer', 'min:0', 'max:255'],
            'dinner' => ['nullable', 'integer', 'min:0', 'max:255'],
        ]);

        $session = $this->sessionFor($user, $data['month'] ?? null);

        $booking = $this->bookings->store(
            $session,
            $user,
            Carbon::parse($data['meal_date'])->startOfDay(),
            [
                MealSlot::BREAKFAST->value => $data['breakfast'] ?? 0,
                MealSlot::LUNCH->value => $data['lunch'] ?? 0,
                MealSlot::DINNER->value => $data['dinner'] ?? 0,
            ],
        );

        return response()->json([
            'booking' => $this->bookingRow($booking),
            'statement' => $this->ledger->memberStatement($session, $user),
            'daily_payable' => $this->ledger->dailyPayable($session, $user, Carbon::parse($data['meal_date'])),
        ], $booking->wasRecentlyCreated ? 201 : 200);
    }

    /** BR-06: only a still-pending booking may be cancelled by the member. */
    public function destroy(Request $request, MealBooking $booking): JsonResponse
    {
        $user = $request->user();

        if ((int) $booking->user_id !== (int) $user->id) {
            abort(404, 'Not found.');
        }

        $this->assertSameCanteen($user, $booking->session?->canteen_id);

        $cancelled = $this->bookings->cancelByMember($booking);

        return response()->json([
            'booking' => $this->bookingRow($cancelled),
            'statement' => $this->ledger->memberStatement($cancelled->session, $user),
        ]);
    }

    /** BR-12: live payable and net balance. */
    public function ledger(Request $request): JsonResponse
    {
        $user = $request->user();
        $session = $this->sessionFor($user, $request->query('month'));

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
            ],
            'statement' => $this->ledger->memberStatement($session, $user),
            'daily_payable' => $this->ledger->dailyPayable($session, $user, Carbon::now()),
            // the Meals table of the ledger: every booking of the session, as the bookings list gives them
            'bookings' => $this->myBookings($session, $user),
            'deposits' => $session->deposits()
                ->where('user_id', $user->id)
                ->orderByDesc('deposited_at')
                ->get()
                ->map(fn (MemberDeposit $d) => [
                    'id' => $d->id,
                    'amount' => $d->amount,
                    'method' => $d->method->value,
                    'transaction_ref' => $d->transaction_ref,
                    'deposited_at' => $d->deposited_at?->toIso8601String(),
                ])->all(),
        ]);
    }

    public function depositIndex(Request $request): JsonResponse
    {
        $user = $request->user();
        $session = $this->sessionFor($user, $request->query('month'));

        return response()->json([
            'session' => [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'status' => $session->status->value,
            ],
            'deposits' => $session->deposits()
                ->where('user_id', $user->id)
                ->orderByDesc('deposited_at')
                ->get()
                ->map(fn (MemberDeposit $d) => [
                    'id' => $d->id,
                    'amount' => $d->amount,
                    'method' => $d->method->value,
                    'transaction_ref' => $d->transaction_ref,
                    'deposited_at' => $d->deposited_at?->toIso8601String(),
                ])->all(),
            'statement' => $this->ledger->memberStatement($session, $user),
        ]);
    }

    /** BR-11: the member tops up through an online MFS payment gateway. */
    public function depositStore(Request $request): JsonResponse
    {
        $user = $request->user();
        $session = $this->sessionFor($user, $request->query('month'));
        $this->requireOpenSession($session);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:1'],
            'transaction_ref' => ['nullable', 'string', 'max:120'],
        ]);

        $deposit = $session->deposits()->create([
            'user_id' => $user->id,
            'amount' => round((float) $data['amount'], 2),
            'method' => DepositMethod::ONLINE_MFS->value,
            'transaction_ref' => $data['transaction_ref'] ?? null,
            'recorded_by' => null,
            'deposited_at' => Carbon::now(),
        ]);

        return response()->json([
            'deposit' => [
                'id' => $deposit->id,
                'amount' => $deposit->amount,
                'method' => $deposit->method->value,
            ],
            'statement' => $this->ledger->memberStatement($session, $user),
        ], 201);
    }

    /** The member's own bookings of the session, by day. */
    private function myBookings(CanteenSession $session, User $user): array
    {
        return $session->bookings()
            ->where('user_id', $user->id)
            ->orderBy('meal_date')
            ->get()
            ->map(fn (MealBooking $b) => $this->bookingRow($b))
            ->values()
            ->all();
    }

    private function bookingRow(MealBooking $booking): array
    {
        return [
            'id' => $booking->id,
            'meal_date' => $booking->meal_date?->toDateString(),
            'breakfast_qty' => (int) $booking->breakfast_qty,
            'lunch_qty' => (int) $booking->lunch_qty,
            'dinner_qty' => (int) $booking->dinner_qty,
            'status' => $booking->status->value,
            'meal_cost' => $booking->mealCost(),
            'carry_over_amount' => $booking->carry_over_amount,
            'accepted_at' => $booking->accepted_at?->toIso8601String(),
            'cancelled_at' => $booking->cancelled_at?->toIso8601String(),
        ];
    }

    /** @return array<int, string> */
    private function enabledSlots(User $user): array
    {
        $canteen = $user->canteen;

        if ($canteen === null) {
            return [];
        }

        return array_values(array_filter([
            $canteen->breakfast_enabled ? MealSlot::BREAKFAST->value : null,
            $canteen->lunch_enabled ? MealSlot::LUNCH->value : null,
            $canteen->dinner_enabled ? MealSlot::DINNER->value : null,
        ]));
    }

    /** Meal Management: the Org Admin's caps, so the booking form offers only what will be accepted. */
    private function bookingRules(CanteenSession $session): array
    {
        $canteen = $session->canteen;
        $maxMeals = [];

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            $maxMeals[$slot->value] = $canteen?->maxMealsFor($slot) ?? Canteen::DEFAULT_MAX_MEALS;
        }

        return [
            'max_meals' => $maxMeals,
            'advance_booking_days' => $canteen?->advanceBookingDays() ?? Canteen::DEFAULT_ADVANCE_DAYS,
            'last_bookable_date' => $this->bookings->lastBookableDate($session)->toDateString(),
        ];
    }

    /** BR-05: expose each slot cut-off so the UI can lock the inputs. */
    private function cutoffStatus(CanteenSession $session): array
    {
        $today = Carbon::now();
        $rows = [];

        foreach ([MealSlot::BREAKFAST, MealSlot::LUNCH, MealSlot::DINNER] as $slot) {
            foreach ([0, 1] as $offset) {
                $date = $today->copy()->addDays($offset)->startOfDay();
                $cutoff = $session->cutoffFor($slot, $date);

                $rows[] = [
                    'slot' => $slot->value,
                    'meal_date' => $date->toDateString(),
                    'cutoff_at' => $cutoff?->toIso8601String(),
                    'locked' => $cutoff !== null && Carbon::now()->greaterThanOrEqualTo($cutoff),
                ];
            }
        }

        return $rows;
    }
}
