<?php

namespace App\Http\Controllers\Api;

use App\Models\StaffMember;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/**
 * Staff Management: the Org Admin keeps the canteen's staff. A new staff member joins active; the
 * update changes the job, phone, address and status, while the name, NID and joining day
 * stay as written. Turning someone inactive stamps the day; turning them active again clears it.
 * The salary is the manager's (ManagerStaffController): the admin neither sends nor sees it.
 */
class AdminStaffController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $staff = StaffMember::query()
            ->where('canteen_id', $this->canteenId($request->user()))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get()
            ->map(fn (StaffMember $member) => $this->row($member))
            ->values();

        $jobs = collect(StaffMember::JOBS)
            ->map(fn (string $label, string $value) => ['value' => $value, 'label' => $label])
            ->values();

        return response()->json(['staff' => $staff, 'jobs' => $jobs]);
    }

    public function store(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());
        $data = $request->validate([
            'first_name' => ['required', 'string', 'max:80'],
            'last_name' => ['required', 'string', 'max:80'],
            ...$this->jobRules(),
            'phone' => ['required', 'string', 'max:40'],
            'short_address' => ['required', 'string', 'max:190'],
            'nid' => ['nullable', 'string', 'max:40'],
            'joined_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ], ['joined_on.before_or_equal' => 'The joining day cannot be in the future.']);

        $member = StaffMember::query()->create([
            'canteen_id' => $canteenId,
            'first_name' => trim($data['first_name']),
            'last_name' => trim($data['last_name']),
            ...$this->job($data),
            'phone' => trim($data['phone']),
            'short_address' => trim($data['short_address']),
            'nid' => filled($data['nid'] ?? null) ? trim($data['nid']) : null,
            'joined_on' => $data['joined_on'] ?? Carbon::today()->toDateString(),
            'status' => 'ACTIVE',
        ]);

        return response()->json(['staff' => $this->row($member)], 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $member = StaffMember::query()->find($id);
        $this->assertSameCanteen($request->user(), $member?->canteen_id);

        // only these may change; the name, NID and joining day are written once
        $data = $request->validate([
            'job' => ['sometimes', 'required', Rule::in(array_keys(StaffMember::JOBS))],
            'job_title' => ['nullable', 'string', 'max:60', Rule::requiredIf(fn () => $request->input('job', $member->job) === 'OTHER')],
            'phone' => ['sometimes', 'required', 'string', 'max:40'],
            'short_address' => ['sometimes', 'required', 'string', 'max:190'],
            'status' => ['sometimes', Rule::in(['ACTIVE', 'INACTIVE'])],
        ]);

        if (array_key_exists('job', $data)) {
            $member->fill($this->job($data));
        }
        foreach (['phone', 'short_address'] as $key) {
            if (array_key_exists($key, $data)) {
                $member->{$key} = trim($data[$key]);
            }
        }
        if (array_key_exists('status', $data) && $data['status'] !== $member->status) {
            $member->status = $data['status'];
            $member->deactivated_on = $data['status'] === 'INACTIVE' ? Carbon::today() : null;
        }
        $member->save();

        return response()->json(['staff' => $this->row($member->refresh())]);
    }

    /** @return array<string, array<int, mixed>> */
    private function jobRules(): array
    {
        return [
            'job' => ['required', Rule::in(array_keys(StaffMember::JOBS))],
            'job_title' => ['nullable', 'string', 'max:60', 'required_if:job,OTHER'],
        ];
    }

    /** The job and its title: a named job carries no title, another job is named in words. */
    private function job(array $data): array
    {
        $other = $data['job'] === 'OTHER';

        return ['job' => $data['job'], 'job_title' => $other ? trim((string) $data['job_title']) : null];
    }

    private function row(StaffMember $member): array
    {
        return [
            'id' => $member->id,
            'name' => trim($member->first_name.' '.$member->last_name),
            'first_name' => $member->first_name,
            'last_name' => $member->last_name,
            'job' => $member->job,
            'job_title' => $member->job_title,
            'job_label' => $member->jobLabel(),
            'phone' => $member->phone,
            'short_address' => $member->short_address,
            'nid' => $member->nid,
            'joined_on' => $member->joined_on?->toDateString(),
            'status' => $member->status,
            'deactivated_on' => $member->deactivated_on?->toDateString(),
        ];
    }
}
