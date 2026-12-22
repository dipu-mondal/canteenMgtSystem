<?php

namespace App\Http\Controllers\Api;

use App\Models\CanteenSession;
use App\Services\MealSlotDefaults;
use App\Services\TenantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

/** BR-01 organization setup gate, including the first monthly session. */
class AdminSetupController extends ApiController
{
    public function __construct(private readonly TenantService $tenants) {}

    public function show(Request $request): JsonResponse
    {
        $canteen = $request->user()->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        $session = $canteen->sessions()->orderByDesc('month_year')->first();

        return response()->json([
            'setup_completed' => $canteen->setup_completed,
            'canteen' => [
                'id' => $canteen->id,
                'name' => $canteen->name,
                'slogan' => $canteen->slogan,
                'email' => $canteen->email,
                'logo' => $canteen->logoUrl(),
                'initial' => $canteen->initial(),
                'address' => $canteen->address,
                'division' => $canteen->division,
                'district' => $canteen->district,
                'thana' => $canteen->thana,
                'area' => $canteen->area,
                'phone' => $canteen->phone,
                'slots' => [
                    'breakfast' => $canteen->breakfast_enabled,
                    'lunch' => $canteen->lunch_enabled,
                    'dinner' => $canteen->dinner_enabled,
                ],
            ],
            'session' => $session === null ? null : [
                'id' => $session->id,
                'month_year' => $session->month_year,
                'breakfast_rate' => $session->breakfast_rate,
                'lunch_rate' => $session->lunch_rate,
                'dinner_rate' => $session->dinner_rate,
                'cutoffs_json' => $session->cutoffs_json,
                'status' => $session->status->value,
            ],
            'defaults' => ['cutoffs_json' => app(MealSlotDefaults::class)->cutoffs()],
        ]);
    }

    /** BR-01: profile, active slots, pricing, cut-offs and billing rules. */
    public function update(Request $request): JsonResponse
    {
        // the browser posts multipart so a logo can travel along, and php only reads multipart on
        // POST: the verb arrives as _method, and cut-offs arrive as a json string, not an array
        if (is_string($request->input('cutoffs_json'))) {
            $request->merge(['cutoffs_json' => json_decode($request->input('cutoffs_json'), true) ?: null]);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'slogan' => ['nullable', 'string', 'max:120'],
            'email' => ['nullable', 'email', 'max:190'],
            'logo' => ['nullable', 'image', 'max:2048'],
            'address' => ['nullable', 'string', 'max:255'],
            'division' => ['nullable', 'string', 'max:60'],
            'district' => ['nullable', 'string', 'max:60'],
            'thana' => ['nullable', 'string', 'max:60'],
            'area' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'breakfast_enabled' => ['sometimes', 'boolean'],
            'lunch_enabled' => ['sometimes', 'boolean'],
            'dinner_enabled' => ['sometimes', 'boolean'],
            'month_year' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
            'breakfast_rate' => ['nullable', 'numeric', 'min:0'],
            'lunch_rate' => ['nullable', 'numeric', 'min:0'],
            'dinner_rate' => ['nullable', 'numeric', 'min:0'],
            'cutoffs_json' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $canteen = $user->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        $canteen->forceFill([
            'name' => $data['name'],
            'slogan' => $data['slogan'] ?? $canteen->slogan,
            'email' => $data['email'] ?? $canteen->email,
            'address' => $data['address'] ?? $canteen->address,
            'division' => $data['division'] ?? $canteen->division,
            'district' => $data['district'] ?? $canteen->district,
            'thana' => $data['thana'] ?? $canteen->thana,
            'area' => $data['area'] ?? $canteen->area,
            'phone' => $data['phone'] ?? $canteen->phone,
            'breakfast_enabled' => $data['breakfast_enabled'] ?? $canteen->breakfast_enabled,
            'lunch_enabled' => $data['lunch_enabled'] ?? $canteen->lunch_enabled,
            'dinner_enabled' => $data['dinner_enabled'] ?? $canteen->dinner_enabled,
            'setup_completed' => true,
        ])->save();

        // the tenant logo replaces the last one it had, so storage keeps a single image per canteen
        if ($request->hasFile('logo')) {
            if ($canteen->logo_path !== null) {
                Storage::disk('public')->delete($canteen->logo_path);
            }

            $canteen->forceFill([
                'logo_path' => $request->file('logo')->store("canteen-logos/{$canteen->id}", 'public'),
            ])->save();
        }

        $session = null;

        if (! empty($data['month_year'])) {
            $session = $canteen->sessions()->where('month_year', $data['month_year'])->first();

            if ($session === null) {
                $session = $this->tenants->openSession($canteen->refresh(), [
                    'month_year' => $data['month_year'],
                    'breakfast_rate' => $data['breakfast_rate'] ?? 0,
                    'lunch_rate' => $data['lunch_rate'] ?? 0,
                    'dinner_rate' => $data['dinner_rate'] ?? 0,
                    'cutoffs_json' => $data['cutoffs_json'] ?? null,
                ]);
            } else {
                $session->forceFill([
                    'breakfast_rate' => $data['breakfast_rate'] ?? $session->breakfast_rate,
                    'lunch_rate' => $data['lunch_rate'] ?? $session->lunch_rate,
                    'dinner_rate' => $data['dinner_rate'] ?? $session->dinner_rate,
                    'cutoffs_json' => $data['cutoffs_json'] ?? $session->cutoffs_json,
                ])->save();
            }
        }

        return response()->json([
            'setup_completed' => true,
            'canteen' => [
                'id' => $canteen->id,
                'name' => $canteen->name,
                'slogan' => $canteen->slogan,
                'email' => $canteen->email,
                'logo' => $canteen->refresh()->logoUrl(),
                'initial' => $canteen->initial(),
            ],
            'session' => $session === null ? null : $this->sessionPayload($session),
            'redirect' => '/admin/dashboard',
        ]);
    }

    /** The tenant logo, uploaded straight from the sidebar without touching the rest of the setup. */
    public function uploadLogo(Request $request): JsonResponse
    {
        $request->validate([
            'logo' => ['required', 'image', 'max:2048'],
        ]);

        $canteen = $request->user()->canteen;

        if ($canteen === null) {
            abort(403, 'This account has no organization attached.');
        }

        if ($canteen->logo_path !== null) {
            Storage::disk('public')->delete($canteen->logo_path);
        }

        $canteen->forceFill([
            'logo_path' => $request->file('logo')->store("canteen-logos/{$canteen->id}", 'public'),
        ])->save();

        return response()->json([
            'logo' => $canteen->refresh()->logoUrl(),
            'initial' => $canteen->initial(),
        ]);
    }

    private function sessionPayload(CanteenSession $session): array    {
        return [
            'id' => $session->id,
            'month_year' => $session->month_year,
            'breakfast_rate' => $session->breakfast_rate,
            'lunch_rate' => $session->lunch_rate,
            'dinner_rate' => $session->dinner_rate,
            'cutoffs_json' => $session->cutoffs_json,
            'status' => $session->status->value,
        ];
    }
}
