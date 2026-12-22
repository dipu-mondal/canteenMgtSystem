<?php

namespace App\Http\Controllers\Api;

use App\Models\Notice;
use App\Services\NoticeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** BR-13 internal notice board, BR-18 platform notices. */
class NoticeController extends ApiController
{
    public function __construct(private readonly NoticeService $notices) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $rows = $this->notices->visibleFor($user)->map(fn (Notice $n) => $this->row($n))->values();

        return response()->json([
            'notices' => $rows,
            'counts' => [
                'platform' => $rows->whereIn('scope', ['PLATFORM_GLOBAL', 'PLATFORM_TARGETED'])->count(),
                'canteen' => $rows->where('scope', 'CANTEEN_INTERNAL')->count(),
            ],
        ]);
    }

    public function storePlatform(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'body' => ['required', 'string', 'max:5000'],
            'canteen_id' => ['nullable', 'integer'],
        ]);

        $notice = $this->notices->postPlatformNotice($request->user(), $data);

        return response()->json(['notice' => $this->row($notice)], 201);
    }

    public function storeCanteen(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'body' => ['required', 'string', 'max:5000'],
        ]);

        $notice = $this->notices->postCanteenNotice($request->user(), $data);

        return response()->json(['notice' => $this->row($notice)], 201);
    }

    private function row(Notice $notice): array
    {
        return [
            'id' => $notice->id,
            'scope' => $notice->scope->value,
            'poster_role' => $notice->poster_role,
            'title' => $notice->title,
            'body' => $notice->body,
            'canteen_id' => $notice->canteen_id,
            'posted_by' => $notice->poster?->name,
            'created_at' => $notice->created_at?->toIso8601String(),
        ];
    }
}
