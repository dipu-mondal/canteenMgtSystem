<?php

namespace App\Http\Controllers\Api;

use App\Models\Advertisement;
use App\Services\AdService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-21 / BR-22 overlay pop-up delivery and management. */
class AdvertisementController extends ApiController
{
    public function __construct(private readonly AdService $ads) {}

    /** The ordered overlay queue: PLATFORM ads first, then the viewer's own canteen ads. */
    public function active(Request $request): JsonResponse
    {
        $queue = $this->ads->activeFor($request->user());

        return response()->json([
            'queue' => $queue->values()->map(fn (Advertisement $ad, int $index) => $this->row($ad, $index))->all(),
            'count' => $queue->count(),
            'ordering' => 'PLATFORM first, then priority (high to low), then start time',
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $ads = $this->ads->listFor($request->user());

        return response()->json([
            'advertisements' => $ads->values()->map(fn (Advertisement $ad, int $index) => $this->row($ad, $index))->all(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules());
        $ad = $this->ads->create($request->user(), $data);

        return response()->json(['advertisement' => $this->row($ad, 0)], 201);
    }

    public function update(Request $request, Advertisement $advertisement): JsonResponse
    {
        $data = $request->validate($this->rules(partial: true));
        $ad = $this->ads->update($advertisement, $request->user(), $data);

        return response()->json(['advertisement' => $this->row($ad, 0)]);
    }

    public function destroy(Request $request, Advertisement $advertisement): JsonResponse
    {
        $this->ads->delete($advertisement, $request->user());

        return response()->json(['deleted' => true]);
    }

    /** @return array<string, array<int, string>> */
    private function rules(bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$required, 'string', 'max:160'],
            'body' => ['nullable', 'string', 'max:2000'],
            'image_url' => ['nullable', 'string', 'max:500'],
            'target_url' => ['nullable', 'string', 'max:500'],
            'priority' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    private function row(Advertisement $ad, int $index): array
    {
        return [
            'id' => $ad->id,
            'scope' => $ad->scope->value,
            'queue_position' => $index + 1,
            'title' => $ad->title,
            'body' => $ad->body,
            'image_url' => $ad->image_url,
            'target_url' => $ad->target_url,
            'priority' => $ad->priority,
            'is_active' => (bool) $ad->is_active,
            'starts_at' => $ad->starts_at?->toIso8601String(),
            'ends_at' => $ad->ends_at?->toIso8601String(),
        ];
    }
}
