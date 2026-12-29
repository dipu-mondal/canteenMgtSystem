<?php

namespace App\Http\Controllers\Api;

use App\Enums\NoticeScope;
use App\Enums\Role;
use App\Models\ManagerMessage;
use App\Models\Notice;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * BR-13: a member cannot post a notice, only read them. A member writes to the manager instead;
 * the message lands in the manager's message box, and the manager answers it with a personal
 * notice to that member.
 */
class ManagerMessageController extends ApiController
{
    /** The member's own messages, newest first, each with the manager's reply once it is sent. */
    public function mine(Request $request): JsonResponse
    {
        $user = $request->user();

        $rows = ManagerMessage::query()
            ->with(['reply.poster:id,name'])
            ->where('canteen_id', $this->canteenId($user))
            ->where('sender_id', $user->id)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get()
            ->map(fn (ManagerMessage $m) => $this->row($m))
            ->values();

        return response()->json(['messages' => $rows]);
    }

    /** A member writes to the manager. The manager has no one to write to here. */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user->role === Role::MANAGER) {
            return response()->json(['message' => 'The manager answers messages; there is no one to write to here.'], 403);
        }

        $data = $request->validate([
            'subject' => ['required', 'string', 'max:160'],
            'body' => ['required', 'string', 'max:2000'],
        ]);

        $message = ManagerMessage::query()->create([
            'canteen_id' => $this->canteenId($user),
            'sender_id' => $user->id,
            'subject' => $data['subject'],
            'body' => $data['body'],
        ]);

        return response()->json(['message' => 'Message sent to the manager.', 'item' => $this->row($message)], 201);
    }

    /** The manager's message box: every member's message to this canteen's manager. */
    public function inbox(Request $request): JsonResponse
    {
        $rows = ManagerMessage::query()
            ->with(['sender:id,name,photo_path', 'reply.poster:id,name'])
            ->where('canteen_id', $this->canteenId($request->user()))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get()
            ->map(fn (ManagerMessage $m) => $this->row($m, true))
            ->values();

        return response()->json([
            'messages' => $rows,
            'counts' => [
                'unread' => $rows->whereNull('read_at')->count(),
                'waiting' => $rows->whereNull('reply')->count(),
            ],
        ]);
    }

    /** The manager opened a message. */
    public function markRead(Request $request, ManagerMessage $message): JsonResponse
    {
        $this->assertSameCanteen($request->user(), $message->canteen_id);

        if ($message->read_at === null) {
            $message->update(['read_at' => now()]);
        }

        return response()->json(['item' => $this->row($message->fresh(['sender', 'reply.poster']), true)]);
    }

    /** The manager answers a message with a personal notice to the member who wrote it. */
    public function reply(Request $request, ManagerMessage $message): JsonResponse
    {
        $actor = $request->user();
        $this->assertSameCanteen($actor, $message->canteen_id);

        if ($message->reply_notice_id !== null) {
            return response()->json(['message' => 'This message has been answered already.'], 409);
        }

        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'body' => ['required', 'string', 'max:5000'],
        ]);

        $message = DB::transaction(function () use ($actor, $message, $data) {
            $notice = Notice::query()->create([
                'canteen_id' => $message->canteen_id,
                'posted_by' => $actor->id,
                'recipient_user_id' => $message->sender_id,
                'poster_role' => $actor->role->value,
                'scope' => NoticeScope::CANTEEN_INTERNAL->value,
                'title' => $data['title'],
                'body' => $data['body'],
            ]);

            $message->update(['reply_notice_id' => $notice->id, 'read_at' => $message->read_at ?? now()]);

            return $message->fresh(['sender', 'reply.poster']);
        });

        return response()->json(['message' => 'Reply sent as a personal notice.', 'item' => $this->row($message, true)], 201);
    }

    private function row(ManagerMessage $message, bool $withSender = false): array
    {
        $reply = $message->reply;

        $row = [
            'id' => $message->id,
            'subject' => $message->subject,
            'body' => $message->body,
            'read_at' => $message->read_at?->toIso8601String(),
            'created_at' => $message->created_at?->toIso8601String(),
            'reply' => $reply === null ? null : [
                'id' => $reply->id,
                'title' => $reply->title,
                'body' => $reply->body,
                'posted_by' => $reply->poster?->name,
                'created_at' => $reply->created_at?->toIso8601String(),
            ],
        ];

        if ($withSender) {
            $row['sender'] = $message->sender === null ? null : [
                'id' => $message->sender->id,
                'name' => $message->sender->name,
                'photo' => $message->sender->photoUrl(),
            ];
        }

        return $row;
    }
}
