<?php

namespace Tests\Feature;

use App\Models\BazarCategory;
use App\Models\BazarExpense;
use App\Models\BazarItem;
use App\Models\BazarUnit;
use App\Models\Canteen;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * Bazar Management: the Org Admin keeps three lists for the canteen, the bazar items (by name),
 * the measurement units and the bazar categories, each written in and saved on its own. The
 * manager records a bazar expense by picking an item and a unit from those lists and giving the
 * quantity; the expense line reads "Rice 5 kg". Each canteen sees only its own lists.
 */
class BazarItemTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2026-06-10 08:00:00'));
    }

    /** @return array<string, array{string}> */
    public static function lists(): array
    {
        return ['items' => ['bazar-items'], 'units' => ['bazar-units'], 'categories' => ['bazar-categories']];
    }

    /**
     * What the admin sends for a name on a list: an item also names its category, so one is put on
     * the acting canteen's category list for it.
     */
    private function entry(string $list, string $name, Canteen $canteen): array
    {
        if ($list !== 'bazar-items') {
            return ['name' => $name];
        }
        $category = BazarCategory::query()->firstOrCreate(['canteen_id' => $canteen->id, 'name' => 'General']);

        return ['name' => $name, 'bazar_category_id' => $category->id];
    }

    #[DataProvider('lists')]
    public function test_the_admin_writes_an_entry_and_lists_it_by_name(string $list): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->getJson("/api/admin/{$list}")->assertOk()->assertJsonPath('entries', []);

        $this->postJson("/api/admin/{$list}", $this->entry($list, '  Kg  ', $ctx['canteen']))
            ->assertStatus(201)
            ->assertJsonPath('entry.name', 'Kg');
        $this->postJson("/api/admin/{$list}", $this->entry($list, 'Bundle', $ctx['canteen']))->assertStatus(201);

        $names = array_column($this->getJson("/api/admin/{$list}")->assertOk()->json('entries'), 'name');
        $this->assertSame(['Bundle', 'Kg'], $names, 'listed by name');
    }

    #[DataProvider('lists')]
    public function test_an_entry_needs_a_name_of_at_most_sixty_characters(string $list): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);

        $this->postJson("/api/admin/{$list}", $this->entry($list, '   ', $ctx['canteen']))
            ->assertStatus(422)->assertJsonValidationErrors(['name']);
        $this->postJson("/api/admin/{$list}", $this->entry($list, str_repeat('a', 61), $ctx['canteen']))
            ->assertStatus(422)->assertJsonValidationErrors(['name']);

        $this->assertSame([], $this->getJson("/api/admin/{$list}")->json('entries'), 'nothing was saved');
    }

    #[DataProvider('lists')]
    public function test_a_name_is_taken_once_per_canteen(string $list): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin']);
        $this->postJson("/api/admin/{$list}", $this->entry($list, 'Rice', $ctx['canteen']))->assertStatus(201);
        $this->postJson("/api/admin/{$list}", $this->entry($list, 'rice', $ctx['canteen']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name' => 'This name is already on the list.']);

        // another canteen keeps lists of its own
        $this->actingAsUser($other['admin']);
        $this->postJson("/api/admin/{$list}", $this->entry($list, 'Rice', $other['canteen']))->assertStatus(201);
        $this->assertCount(1, $this->getJson("/api/admin/{$list}")->json('entries'));
    }

    #[DataProvider('lists')]
    public function test_only_the_admin_keeps_the_lists(string $list): void
    {
        $ctx = $this->makeLiveCanteen();

        foreach (['manager', 'member'] as $who) {
            $this->actingAsUser($ctx[$who]);
            $this->getJson("/api/admin/{$list}")->assertForbidden();
            $this->postJson("/api/admin/{$list}", ['name' => 'Rice'])->assertForbidden();
        }
    }

    public function test_the_admin_removes_an_item_or_a_unit_and_past_expenses_keep_their_line(): void
    {
        $ctx = $this->makeLiveCanteen();
        $item = $this->bazarItem($ctx['canteen']);
        $unit = $this->bazarUnit($ctx['canteen']);

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-06-11', 'bazar_item_id' => $item->id, 'bazar_unit_id' => $unit->id,
            'quantity' => 5, 'total_amount' => 400,
        ])->assertStatus(201);

        $this->actingAsUser($ctx['admin']);
        $this->deleteJson('/api/admin/bazar-items/'.$item->id)->assertOk();
        $this->deleteJson('/api/admin/bazar-units/'.$unit->id)->assertOk();

        $this->assertSame([], $this->getJson('/api/admin/bazar-items')->json('entries'));
        $this->assertSame([], $this->getJson('/api/admin/bazar-units')->json('entries'));
        $expense = BazarExpense::query()->sole();
        $this->assertSame('Rice 5 kg', $expense->items_summary, 'the recorded line stays as it was');
        $this->assertSame([null, null], [$expense->bazar_item_id, $expense->bazar_unit_id]);
    }

    public function test_another_canteens_admin_cannot_remove_an_entry(): void
    {
        $ctx = $this->makeLiveCanteen();
        $stranger = $this->makeLiveCanteen();
        $item = $this->bazarItem($ctx['canteen']);
        $unit = $this->bazarUnit($ctx['canteen']);
        $category = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Vegetables']);

        $this->actingAsUser($stranger['admin']);
        $this->deleteJson('/api/admin/bazar-items/'.$item->id)->assertStatus(404);
        $this->deleteJson('/api/admin/bazar-units/'.$unit->id)->assertStatus(404);
        $this->deleteJson('/api/admin/bazar-categories/'.$category->id)->assertStatus(404);
        $this->assertSame([1, 1, 1], [BazarItem::query()->count(), BazarUnit::query()->count(), BazarCategory::query()->count()]);
    }

    #[DataProvider('lists')]
    public function test_the_admin_renames_an_entry_and_a_name_stays_once_per_canteen(string $list): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);
        $first = $this->postJson("/api/admin/{$list}", $this->entry($list, 'Rice', $ctx['canteen']))->assertStatus(201)->json('entry.id');
        $this->postJson("/api/admin/{$list}", $this->entry($list, 'Oil', $ctx['canteen']))->assertStatus(201);

        $this->putJson("/api/admin/{$list}/{$first}", $this->entry($list, '  Aromatic rice ', $ctx['canteen']))
            ->assertOk()->assertJsonPath('entry.name', 'Aromatic rice');
        $this->putJson("/api/admin/{$list}/{$first}", $this->entry($list, 'aromatic RICE', $ctx['canteen']))
            ->assertOk()->assertJsonPath('entry.name', 'aromatic RICE');
        $this->putJson("/api/admin/{$list}/{$first}", $this->entry($list, 'OIL', $ctx['canteen']))
            ->assertStatus(422)->assertJsonValidationErrors(['name' => 'This name is already on the list.']);
        $this->putJson("/api/admin/{$list}/{$first}", $this->entry($list, '', $ctx['canteen']))
            ->assertStatus(422)->assertJsonValidationErrors(['name']);

        $this->assertEqualsCanonicalizing(['aromatic RICE', 'Oil'], array_column($this->getJson("/api/admin/{$list}")->json('entries'), 'name'));
    }

    #[DataProvider('lists')]
    public function test_only_this_canteens_admin_renames_an_entry(string $list): void
    {
        $ctx = $this->makeLiveCanteen();
        $stranger = $this->makeLiveCanteen();
        $this->actingAsUser($ctx['admin']);
        $id = $this->postJson("/api/admin/{$list}", $this->entry($list, 'Rice', $ctx['canteen']))->json('entry.id');

        $this->actingAsUser($stranger['admin']);
        $this->putJson("/api/admin/{$list}/{$id}", $this->entry($list, 'Wheat', $stranger['canteen']))->assertStatus(404);
        $this->actingAsUser($ctx['manager']);
        $this->putJson("/api/admin/{$list}/{$id}", ['name' => 'Wheat'])->assertForbidden();

        $this->actingAsUser($ctx['admin']);
        $this->assertSame('Rice', $this->getJson("/api/admin/{$list}")->json('entries.0.name'));
    }

    public function test_an_item_moves_to_another_category_of_this_canteen(): void
    {
        $ctx = $this->makeLiveCanteen();
        $fish = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Fish']);
        $veg = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Vegetables']);
        $stranger = BazarCategory::query()->create(['canteen_id' => $this->makeLiveCanteen()['canteen']->id, 'name' => 'Meat']);

        $this->actingAsUser($ctx['admin']);
        $id = $this->postJson('/api/admin/bazar-items', ['name' => 'Rui', 'bazar_category_id' => $veg->id])->json('entry.id');
        $this->putJson("/api/admin/bazar-items/{$id}", ['name' => 'Rui', 'bazar_category_id' => $fish->id])
            ->assertOk()->assertJsonPath('entry.category_id', $fish->id)->assertJsonPath('entry.category', 'Fish');
        $this->putJson("/api/admin/bazar-items/{$id}", ['name' => 'Rui', 'bazar_category_id' => $stranger->id])
            ->assertStatus(422)->assertJsonValidationErrors(['bazar_category_id']);
        $this->putJson("/api/admin/bazar-items/{$id}", ['name' => 'Rui'])
            ->assertStatus(422)->assertJsonValidationErrors(['bazar_category_id']);
        $this->assertSame($fish->id, BazarItem::query()->sole()->bazar_category_id);
    }

    public function test_an_item_is_added_under_a_category_and_listed_with_it(): void
    {
        $ctx = $this->makeLiveCanteen();
        $fish = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Fish']);
        $veg = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Vegetables']);

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/bazar-items', ['name' => 'Rui', 'bazar_category_id' => $fish->id])
            ->assertStatus(201)
            ->assertJsonPath('entry.category_id', $fish->id)
            ->assertJsonPath('entry.category', 'Fish');
        $this->postJson('/api/admin/bazar-items', ['name' => 'Potato', 'bazar_category_id' => $veg->id])->assertStatus(201);

        $this->getJson('/api/admin/bazar-items')
            ->assertOk()
            ->assertJsonPath('entries.0.name', 'Potato')
            ->assertJsonPath('entries.0.category', 'Vegetables')
            ->assertJsonPath('entries.1.name', 'Rui')
            ->assertJsonPath('entries.1.category', 'Fish');
    }

    public function test_an_item_needs_a_category_from_this_canteens_list(): void
    {
        $ctx = $this->makeLiveCanteen();
        $stranger = BazarCategory::query()->create(['canteen_id' => $this->makeLiveCanteen()['canteen']->id, 'name' => 'Fish']);

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/bazar-items', ['name' => 'Rui'])
            ->assertStatus(422)->assertJsonValidationErrors(['bazar_category_id' => 'Pick a category for the item.']);
        $this->postJson('/api/admin/bazar-items', ['name' => 'Rui', 'bazar_category_id' => $stranger->id])
            ->assertStatus(422)->assertJsonValidationErrors(['bazar_category_id']);
        $this->assertSame(0, BazarItem::query()->count());
    }

    public function test_removing_a_category_keeps_its_items_without_one(): void
    {
        $ctx = $this->makeLiveCanteen();
        $fish = BazarCategory::query()->create(['canteen_id' => $ctx['canteen']->id, 'name' => 'Fish']);

        $this->actingAsUser($ctx['admin']);
        $this->postJson('/api/admin/bazar-items', ['name' => 'Rui', 'bazar_category_id' => $fish->id])->assertStatus(201);
        $this->deleteJson('/api/admin/bazar-categories/'.$fish->id)->assertOk();

        $this->getJson('/api/admin/bazar-items')
            ->assertOk()
            ->assertJsonPath('entries.0.name', 'Rui')
            ->assertJsonPath('entries.0.category', null);
    }

    public function test_the_manager_gets_the_canteens_items_and_units_to_pick_from(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();
        $rice = $this->bazarItem($ctx['canteen']);
        $kg = $this->bazarUnit($ctx['canteen']);
        $this->bazarItem($other['canteen'], 'Fish');
        $this->bazarUnit($other['canteen'], 'gram');

        $this->actingAsUser($ctx['manager']);
        $this->getJson('/api/manager/bazar')
            ->assertOk()
            ->assertJsonPath('items', [['id' => $rice->id, 'name' => 'Rice']])
            ->assertJsonPath('units', [['id' => $kg->id, 'name' => 'kg']]);
    }

    public function test_the_manager_records_an_expense_from_a_picked_item_unit_and_quantity(): void
    {
        $ctx = $this->makeLiveCanteen();
        $oil = $this->bazarItem($ctx['canteen'], 'Soybean oil');
        $litre = $this->bazarUnit($ctx['canteen'], 'litre');

        $this->actingAsUser($ctx['manager']);
        $this->postJson('/api/manager/bazar', [
            'expense_date' => '2026-06-11', 'bazar_item_id' => $oil->id, 'bazar_unit_id' => $litre->id,
            'quantity' => 2.5, 'total_amount' => 450,
        ])
            ->assertStatus(201)
            ->assertJsonPath('expense.items_summary', 'Soybean oil 2.5 litre');

        $expense = BazarExpense::query()->sole();
        $this->assertSame([$oil->id, $litre->id, 2.5], [$expense->bazar_item_id, $expense->bazar_unit_id, (float) $expense->quantity]);
    }

    public function test_the_item_and_unit_must_be_on_this_canteens_lists_and_the_quantity_above_zero(): void
    {
        $ctx = $this->makeLiveCanteen();
        $other = $this->makeLiveCanteen();
        $item = $this->bazarItem($ctx['canteen']);
        $unit = $this->bazarUnit($ctx['canteen']);
        $theirItem = $this->bazarItem($other['canteen'], 'Fish');
        $theirUnit = $this->bazarUnit($other['canteen'], 'gram');

        $this->actingAsUser($ctx['manager']);
        $good = ['bazar_item_id' => $item->id, 'bazar_unit_id' => $unit->id, 'quantity' => 1];
        foreach ([
            [['bazar_item_id' => $theirItem->id] + $good, 'bazar_item_id'],
            [['bazar_unit_id' => $theirUnit->id] + $good, 'bazar_unit_id'],
            [array_diff_key($good, ['bazar_item_id' => 1]), 'bazar_item_id'],
            [array_diff_key($good, ['bazar_unit_id' => 1]), 'bazar_unit_id'],
            [['quantity' => 0] + $good, 'quantity'],
            [array_diff_key($good, ['quantity' => 1]), 'quantity'],
        ] as [$fields, $error]) {
            $this->postJson('/api/manager/bazar', ['expense_date' => '2026-06-11', 'total_amount' => 100] + $fields)
                ->assertStatus(422)
                ->assertJsonValidationErrors([$error]);
        }

        $this->assertSame(0, BazarExpense::query()->count());
    }
}
