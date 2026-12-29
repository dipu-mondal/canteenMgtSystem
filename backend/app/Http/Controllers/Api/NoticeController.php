<?php

namespace App\Http\Controllers\Api;

use App\Enums\NoticeScope;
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

    /**
     * BR-13: the notices the Org Admin's own setup page lists — the platform notices aimed at this
     * canteen and the ones the canteen posted itself. The same shape as index(), so the setup page
     * reads `notices` off it.
     */
    public function adminIndex(Request $request): JsonResponse
    {
        $rows = $this->notices->visibleFor($request->user())->map(fn (Notice $n) => $this->row($n))->values();

        return response()->json(['notices' => $rows]);
    }

    /**
     * BR-13: the setup page's remove button clears a notice this canteen posted. A platform notice
     * belongs to the Super Admin and another canteen's notice does not exist for this caller (BR-16).
     */
    public function destroy(Request $request, Notice $notice): JsonResponse
    {
        $actor = $request->user();
        $this->assertSameCanteen($actor, $notice->canteen_id);

        if ($notice->scope !== NoticeScope::CANTEEN_INTERNAL) {
            return response()->json(['message' => 'This notice cannot be removed here.'], 403);
        }

        $notice->delete();

        return response()->json(['message' => 'Notice removed.']);
    }

    /** BR-13: the reader opened this notice; from now on it carries the double tick on their board. */
    public function seen(Request $request, Notice $notice): JsonResponse
    {
        $this->notices->markSeen($request->user(), $notice);

        return response()->json(['id' => $notice->id, 'seen' => true]);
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
            'recipient_user_id' => ['nullable', 'integer'],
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
            'recipient' => $notice->recipient === null ? null : ['id' => $notice->recipient->id, 'name' => $notice->recipient->name],
            'seen' => (bool) ($notice->seen ?? false),
            'in_reply_to' => $notice->answers === null ? null : ['id' => $notice->answers->id, 'subject' => $notice->answers->subject],
            'created_at' => $notice->created_at?->toIso8601String(),
        ];
    }
}
