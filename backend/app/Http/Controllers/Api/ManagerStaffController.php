<?php

namespace App\Http\Controllers\Api;

use App\Models\StaffMember;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Staff salary: the Org Admin adds the staff, the manager sets what each active staff member is
 * paid a month. The manager sees the active staff only and changes the salary, nothing else.
 */
class ManagerStaffController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $staff = StaffMember::query()
            ->where('canteen_id', $this->canteenId($request->user()))
            ->where('status', 'ACTIVE')
            ->orderBy('first_name')
            ->orderBy('last_name')
            ->orderBy('id')
            ->get()
            ->map(fn (StaffMember $member) => $this->row($member))
            ->values();

        return response()->json(['staff' => $staff]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $member = StaffMember::query()->where('status', 'ACTIVE')->find($id);
        $this->assertSameCanteen($request->user(), $member?->canteen_id);

        $data = $request->validate([
            'monthly_salary' => ['present', 'nullable', 'numeric', 'min:0', 'max:9999999999'],
        ], ['monthly_salary.min' => 'The salary cannot be below zero.']);

        $member->monthly_salary = $data['monthly_salary'];
        $member->save();

        return response()->json(['staff' => $this->row($member->refresh())]);
    }

    private function row(StaffMember $member): array
    {
        return [
            'id' => $member->id,
            'name' => trim($member->first_name.' '.$member->last_name),
            'job_label' => $member->jobLabel(),
            'phone' => $member->phone,
            'joined_on' => $member->joined_on?->toDateString(),
            'monthly_salary' => $member->monthly_salary,
        ];
    }
}
