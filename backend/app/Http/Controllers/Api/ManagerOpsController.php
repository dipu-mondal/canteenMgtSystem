<?php

namespace App\Http\Controllers\Api;

use App\Enums\BookingStatus;
use App\Enums\DepositMethod;
use App\Models\BazarExpense;
use App\Models\BazarItem;
use App\Models\BazarUnit;
use App\Models\CanteenSession;
use App\Models\MealBooking;
use App\Models\MemberDeposit;
use App\Models\User;
use App\Services\LedgerService;
use App\Services\MealBookingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/** BR-04 bazar, BR-06 acceptance, BR-07 carry-over, BR-11 cash deposits, BR-12 cash in hand. */
class ManagerOpsController extends ApiController
{
    public function __construct(
        private readonly LedgerService $ledger,
        private readonly MealBookingService $bookings,
    ) {}

    /** The session roster the manager needs for cash deposits. */
    public function members(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        return response()->json([
            'members' => $session->sessionMembers()
                ->with('user:id,name,login_id,role')
                ->get()
                ->filter(fn ($member) => $member->user !== null)
                ->map(fn ($member) => [
                    'id' => $member->user_id,
                    'name' => $member->user->name,
                    'login_id' => $member->user->login_id,
                    'is_active' => (bool) $member->is_active,
                ])
                ->values()
                ->all(),
        ]);
    }

    /** BR-06 pending vs accepted headcount for a date. */
    public function meals(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));
        $date = $this->dateParam($request, 'date', $session);

        $bookings = $session->bookings()
            ->whereDate('meal_date', $date->toDateString())
            ->with('user:id,name,login_id')
            ->orderBy('status')
            ->get()
            ->map(fn (MealBooking $b) => $this->bookingRow($b))
            ->values();

        $summary = ['pending' => 0, 'accepted' => 0, 'breakfast' => 0, 'lunch' => 0, 'dinner' => 0];

        foreach ($bookings as $row) {
            if ($row['status'] === BookingStatus::PENDING->value) {
                $summary['pending']++;
            }

            if ($row['status'] === BookingStatus::ACCEPTED->value) {
                $summary['accepted']++;
                $summary['breakfast'] += $row['breakfast_qty'];
                $summary['lunch'] += $row['lunch_qty'];
                $summary['dinner'] += $row['dinner_qty'];
            }
        }

        return response()->json([
            'date' => $date->toDateString(),
            'session' => $this->sessionRow($session),
            'members' => $session->sessionMembers()->where('is_active', true)->count(),
            'bookings' => $bookings,
            'summary' => $summary,
        ]);
    }

    /** BR-06: confirm pending meals (single booking or every pending meal of a date). */
    public function acceptMeals(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));
        $this->requireOpenSession($session);

        $data = $request->validate([
            'date' => ['required', 'date'],
            'booking_ids' => ['nullable', 'array'],
            'booking_ids.*' => ['integer'],
        ]);

        $date = Carbon::parse($data['date']);

        if (! empty($data['booking_ids'])) {
            $bookings = $session->bookings()
                ->whereIn('id', $data['booking_ids'])
                ->get();

            $accepted = $bookings->map(fn (MealBooking $b) => $this->bookings->accept($b, $request->user()))->all();
        } else {
            $accepted = $this->bookings->acceptAllForDate($session, $date, $request->user());
        }

        return response()->json([
            'accepted' => collect($accepted)->map(fn (MealBooking $b) => $this->bookingRow($b))->values(),
            'accepted_count' => count($accepted),
        ]);
    }

    /** BR-07: approved cancellation carries the unconsumed value forward. */
    public function cancelBooking(Request $request, MealBooking $booking): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $booking->session?->canteen_id);

        $cancelled = $this->bookings->cancelByManager($booking, $request->user());

        return response()->json([
            'booking' => $this->bookingRow($cancelled),
            'carry_over_amount' => $cancelled->carry_over_amount,
        ]);
    }

    public function bazarIndex(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        $expenses = $session->bazarExpenses()
            ->with('recorder:id,name')
            ->orderBy('expense_date')
            ->get()
            ->map(fn (BazarExpense $e) => [
                'id' => $e->id,
                'expense_date' => $e->expense_date?->toDateString(),
                'items_summary' => $e->items_summary,
                'total_amount' => $e->total_amount,
                'recorded_by' => $e->recorder?->name,
                'note' => $e->note,
            ])->values();

        // the canteen's two bazar lists, kept by the Org Admin: the manager picks an item and a unit
        $pick = fn (string $model) => $model::query()
            ->where('canteen_id', $session->canteen_id)
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(fn ($entry) => ['id' => $entry->id, 'name' => $entry->name])
            ->values();
        $items = $pick(BazarItem::class);
        $units = $pick(BazarUnit::class);

        return response()->json([
            'session' => $this->sessionRow($session),
            'expenses' => $expenses,
            'items' => $items,
            'units' => $units,
            'total_bazar' => round((float) $expenses->sum('total_amount'), 2),
        ]);
    }

    /** BR-04: bazar expenses are voided immediately from the ledger. */
    public function bazarStore(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));
        $this->requireOpenSession($session);

        // the item and the unit are picked from the canteen's own bazar lists, with how much was bought
        $data = $request->validate([
            'expense_date' => ['required', 'date'],
            'bazar_item_id' => ['required', 'integer', Rule::exists('bazar_items', 'id')->where('canteen_id', $session->canteen_id)],
            'bazar_unit_id' => ['required', 'integer', Rule::exists('bazar_units', 'id')->where('canteen_id', $session->canteen_id)],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'total_amount' => ['required', 'numeric', 'min:0.01'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
        $item = BazarItem::query()->findOrFail($data['bazar_item_id']);
        $unit = BazarUnit::query()->findOrFail($data['bazar_unit_id']);
        $quantity = round((float) $data['quantity'], 2);

        $date = Carbon::parse($data['expense_date'])->startOfDay();

        if ($date->lessThan($session->monthStart()) || $date->greaterThan($session->monthEnd())) {
            return response()->json([
                'message' => 'The expense date must fall inside the session month '.$session->month_year.'.',
                'errors' => ['expense_date' => ['The expense date must fall inside the session month '.$session->month_year.'.']],
            ], 422);
        }

        $expense = $session->bazarExpenses()->create([
            'recorded_by' => $request->user()->id,
            'expense_date' => $date->toDateString(),
            'bazar_item_id' => $item->id,
            'bazar_unit_id' => $unit->id,
            'quantity' => $quantity,
            // the written line, e.g. "Rice 5 kg": it stays even if the item or unit later leaves its list
            'items_summary' => $item->name.' '.rtrim(rtrim(number_format($quantity, 2, '.', ''), '0'), '.').' '.$unit->name,
            'total_amount' => round((float) $data['total_amount'], 2),
            'note' => $data['note'] ?? null,
        ]);

        return response()->json([
            'expense' => [
                'id' => $expense->id,
                'expense_date' => $expense->expense_date?->toDateString(),
                'items_summary' => $expense->items_summary,
                'total_amount' => $expense->total_amount,
            ],
            'cash_in_hand' => $this->ledger->managerCashInHand($session),
        ], 201);
    }

    public function bazarDestroy(Request $request, BazarExpense $expense): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $expense->session?->canteen_id);
        $this->requireOpenSession($expense->session);

        $session = $expense->session;
        $expense->delete();

        return response()->json(['cash_in_hand' => $this->ledger->managerCashInHand($session)]);
    }

    /** BR-11: cash deposits collected by the Manager are recorded immediately. */
    public function depositIndex(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        $deposits = $session->deposits()
            ->with('user:id,name,login_id')
            ->orderByDesc('deposited_at')
            ->get()
            ->map(fn (MemberDeposit $d) => [
                'id' => $d->id,
                'user_id' => $d->user_id,
                'member' => $d->user?->name,
                'amount' => $d->amount,
                'method' => $d->method->value,
                'transaction_ref' => $d->transaction_ref,
                'deposited_at' => $d->deposited_at?->toIso8601String(),
            ])->values();

        return response()->json([
            'session' => $this->sessionRow($session),
            'deposits' => $deposits,
            'totals' => [
                'cash' => round((float) $deposits->where('method', DepositMethod::CASH->value)->sum('amount'), 2),
                'online' => round((float) $deposits->where('method', DepositMethod::ONLINE_MFS->value)->sum('amount'), 2),
            ],
        ]);
    }

    public function depositStore(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));
        $this->requireOpenSession($session);

        $data = $request->validate([
            'user_id' => ['required', 'integer'],
            'amount' => ['required', 'numeric', 'min:1'],
            'transaction_ref' => ['nullable', 'string', 'max:120'],
            'deposited_at' => ['nullable', 'date'],
        ]);

        $member = User::query()
            ->where('canteen_id', $this->canteenId($request->user()))
            ->whereKey($data['user_id'])
            ->first();

        if ($member === null) {
            return response()->json(['message' => 'That member does not belong to this organization.'], 404);
        }

        $deposit = $session->deposits()->create([
            'user_id' => $member->id,
            'amount' => round((float) $data['amount'], 2),
            'method' => DepositMethod::CASH->value,
            'transaction_ref' => $data['transaction_ref'] ?? null,
            'recorded_by' => $request->user()->id,
            'deposited_at' => $data['deposited_at'] ?? Carbon::now(),
        ]);

        return response()->json([
            'deposit' => [
                'id' => $deposit->id,
                'amount' => $deposit->amount,
                'method' => $deposit->method->value,
                'user_id' => $deposit->user_id,
            ],
            'statement' => $this->ledger->memberStatement($session, $member),
            'cash_in_hand' => $this->ledger->managerCashInHand($session),
        ], 201);
    }

    public function cashInHand(Request $request): JsonResponse
    {
        $session = $this->sessionFor($request->user(), $request->query('month'));

        return response()->json([
            'session' => $this->sessionRow($session),
            'cash' => $this->ledger->managerCashInHand($session),
        ]);
    }

    private function bookingRow(MealBooking $booking): array
    {
        return [
            'id' => $booking->id,
            'user_id' => $booking->user_id,
            'member' => $booking->user?->name,
            'login_id' => $booking->user?->login_id,
            'meal_date' => $booking->meal_date?->toDateString(),
            'breakfast_qty' => (int) $booking->breakfast_qty,
            'lunch_qty' => (int) $booking->lunch_qty,
            'dinner_qty' => (int) $booking->dinner_qty,
            'status' => $booking->status->value,
            'meal_cost' => $booking->mealCost(),
            'carry_over_amount' => $booking->carry_over_amount,
            'accepted_at' => $booking->accepted_at?->toIso8601String(),
        ];
    }

    private function sessionRow(CanteenSession $session): array
    {
        return [
            'id' => $session->id,
            'month_year' => $session->month_year,
            'status' => $session->status->value,
            'manager_user_id' => $session->manager_user_id,
            'breakfast_rate' => $session->breakfast_rate,
            'lunch_rate' => $session->lunch_rate,
            'dinner_rate' => $session->dinner_rate,
            'cutoffs_json' => $session->cutoffs_json,
        ];
    }

    private function dateParam(Request $request, string $key, CanteenSession $session): Carbon
    {
        $value = $request->query($key);
        $date = $value !== null ? Carbon::parse($value) : Carbon::now();

        return $date->startOfDay();
    }
}
