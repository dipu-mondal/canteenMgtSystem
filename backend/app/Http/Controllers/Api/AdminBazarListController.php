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
 * Org Admin writes a name in and saves it; the manager picks from the lists when recording a bazar
 * expense. A name is listed once per canteen, in any case, and a canteen sees and changes only its
 * own lists.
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
        $data = Validator::make(['name' => trim((string) $request->input('name', ''))], [
            'name' => ['required', 'string', 'max:60'],
        ])->validate();

        $taken = $this->model()::query()
            ->where('canteen_id', $canteenId)
            ->whereRaw('LOWER(name) = ?', [mb_strtolower($data['name'])])
            ->exists();
        if ($taken) {
            throw ValidationException::withMessages(['name' => 'This name is already on the list.']);
        }
        $extra = $this->extra($request, $canteenId);

        $entry = $this->model()::query()->create(['canteen_id' => $canteenId, 'name' => $data['name'], ...$extra]);

        return response()->json(['entry' => $this->row($entry)], 201);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $entry = $this->model()::query()->find($id);
        $this->assertSameCanteen($request->user(), $entry?->canteen_id);

        // past expenses keep their written line; they only lose the link to the entry
        $entry->delete();

        return response()->json(['deleted' => true]);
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
