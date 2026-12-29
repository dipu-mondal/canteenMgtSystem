<?php

namespace App\Http\Controllers\Api;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Bazar Management: one of the canteen's three bazar lists, the items, units or categories. The
 * Org Admin writes a name in and saves it, changes it later, or takes it off; the manager picks
 * from the lists when recording a bazar expense. A name is listed once per canteen, in any case,
 * and a canteen sees and changes only its own lists.
 */
abstract class AdminBazarListController extends ApiController
{
    /** @return class-string<Model> */
    abstract protected function model(): string;

    public function index(Request $request): JsonResponse
    {
        $entries = $this->query($this->model()::query())
            ->where('canteen_id', $this->canteenId($request->user()))
            ->orderBy('name')
            ->get()
            ->map(fn (Model $entry) => $this->row($entry))
            ->values();

        return response()->json(['entries' => $entries]);
    }

    public function store(Request $request): JsonResponse
    {
        $canteenId = $this->canteenId($request->user());
        $name = $this->name($request, $canteenId);
        $extra = $this->extra($request, $canteenId);

        $entry = $this->model()::query()->create(['canteen_id' => $canteenId, 'name' => $name, ...$extra]);

        return response()->json(['entry' => $this->row($entry)], 201);
    }

    /**
     * A new name for an entry (and, for an item, its category). Past expenses keep the line they
     * were written with; the lists read the new name from now on.
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $entry = $this->model()::query()->find($id);
        $this->assertSameCanteen($request->user(), $entry?->canteen_id);

        $name = $this->name($request, $entry->canteen_id, $entry->id);
        $extra = $this->extra($request, $entry->canteen_id);
        $entry->update(['name' => $name, ...$extra]);

        return response()->json(['entry' => $this->row($this->query($this->model()::query())->findOrFail($entry->id))]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $entry = $this->model()::query()->find($id);
        $this->assertSameCanteen($request->user(), $entry?->canteen_id);

        // past expenses keep their written line; they only lose the link to the entry
        $entry->delete();

        return response()->json(['deleted' => true]);
    }

    /**
     * The name sent, trimmed and checked: at most 60 characters, and not already on the canteen's
     * list in any case (the entry being renamed, `$except`, aside).
     */
    private function name(Request $request, int $canteenId, ?int $except = null): string
    {
        $data = Validator::make(['name' => trim((string) $request->input('name', ''))], [
            'name' => ['required', 'string', 'max:60'],
        ])->validate();

        $taken = $this->model()::query()
            ->where('canteen_id', $canteenId)
            ->when($except !== null, fn (Builder $query) => $query->whereKeyNot($except))
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($data['name'])])
            ->exists();
        if ($taken) {
            throw ValidationException::withMessages(['name' => 'This name is already on the list.']);
        }

        return $data['name'];
    }

    /** What an entry loads with when listed; a list with links widens it. */
    protected function query(Builder $query): Builder
    {
        return $query;
    }

    /**
     * The fields a list asks for beside the name, validated; none by default.
     *
     * @return array<string, mixed>
     */
    protected function extra(Request $request, int $canteenId): array
    {
        return [];
    }

    protected function row(Model $entry): array
    {
        return ['id' => $entry->id, 'name' => $entry->name];
    }
}
