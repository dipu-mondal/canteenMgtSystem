<?php

namespace Tests\Feature;

use App\Models\Advertisement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The Org Admin's pop-up ads: an image uploaded on the Pop-Ups page, listed there, and one ad at a
 * time active for the canteen. The active ad reaches everyone in the canteen; activating an older
 * ad switches the others off, and removing an ad removes its image too.
 */
class AdPopupTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    private function upload(array $ctx, string $title): array
    {
        return $this->actingAsUser($ctx['admin'])
            ->post('/api/admin/advertisements/upload', [
                'title' => $title,
                'image' => UploadedFile::fake()->image("{$title}.png", 500, 500),
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('advertisement');
    }

    private function states(array $ctx): array
    {
        return $this->actingAsUser($ctx['admin'])
            ->getJson('/api/admin/advertisements')
            ->assertOk()
            ->collect('advertisements')
            ->mapWithKeys(fn (array $ad) => [$ad['title'] => $ad['is_active']])
            ->sortKeys()
            ->all();
    }

    public function test_an_uploaded_image_becomes_the_one_active_ad_with_its_picture(): void
    {
        $ctx = $this->makeLiveCanteen();

        $first = $this->upload($ctx, 'Iftar offer');
        $this->assertTrue($first['is_active']);
        $this->assertNotNull($first['image_url']);
        $this->assertNotNull($first['created_at']);
        Storage::disk('public')->assertExists(Advertisement::query()->find($first['id'])->image_path);

        $this->upload($ctx, 'Eid menu');

        // the newest upload is the one shown; the earlier ad is switched off
        $this->assertSame(['Eid menu' => true, 'Iftar offer' => false], $this->states($ctx));
    }

    public function test_activating_an_older_ad_switches_the_others_off_and_it_can_be_switched_off_too(): void
    {
        $ctx = $this->makeLiveCanteen();
        $first = $this->upload($ctx, 'Iftar offer');
        $this->upload($ctx, 'Eid menu');

        $this->actingAsUser($ctx['admin'])
            ->postJson("/api/admin/advertisements/{$first['id']}/activate")
            ->assertOk()
            ->assertJsonPath('advertisement.is_active', true);
        $this->assertSame(['Eid menu' => false, 'Iftar offer' => true], $this->states($ctx));

        $this->actingAsUser($ctx['admin'])
            ->patchJson("/api/admin/advertisements/{$first['id']}", ['is_active' => false])
            ->assertOk();
        $this->assertSame(['Eid menu' => false, 'Iftar offer' => false], $this->states($ctx));
    }

    public function test_everyone_in_the_canteen_gets_the_active_ad_and_no_one_elsewhere_does(): void
    {
        $ctx = $this->makeLiveCanteen();
        $this->upload($ctx, 'Iftar offer');
        $this->upload($ctx, 'Eid menu');

        foreach (['member', 'manager', 'admin'] as $who) {
            $queue = $this->actingAsUser($ctx[$who])->getJson('/api/advertisements/active')->assertOk()->json('queue');
            $this->assertSame(['Eid menu'], array_column($queue, 'title'), "{$who} sees the active ad only");
            $this->assertStringContainsString('ads/', $queue[0]['image_url']);
        }

        $elsewhere = $this->makeLiveCanteen();
        $queue = $this->actingAsUser($elsewhere['member'])->getJson('/api/advertisements/active')->json('queue');
        $this->assertSame([], $queue);
    }

    public function test_an_upload_needs_a_title_and_an_image(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->post('/api/admin/advertisements/upload', [
                'title' => '',
                'image' => UploadedFile::fake()->create('notes.pdf', 20, 'application/pdf'),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'image']);

        $this->assertSame(0, Advertisement::query()->count());
    }

    public function test_an_upload_image_is_capped_at_500_kb(): void
    {
        $ctx = $this->makeLiveCanteen();

        $this->actingAsUser($ctx['admin'])
            ->post('/api/admin/advertisements/upload', [
                'title' => 'Too big',
                'image' => UploadedFile::fake()->image('big.png', 500, 500)->size(501),
            ], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['image']);
        $this->assertSame(0, Advertisement::query()->count());

        $this->actingAsUser($ctx['admin'])
            ->post('/api/admin/advertisements/upload', [
                'title' => 'Just fits',
                'image' => UploadedFile::fake()->image('ok.png', 500, 500)->size(500),
            ], ['Accept' => 'application/json'])
            ->assertCreated();
    }

    public function test_another_canteens_ad_cannot_be_activated_and_a_member_cannot_upload(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ad = $this->upload($ctx, 'Iftar offer');
        $elsewhere = $this->makeLiveCanteen();

        $this->actingAsUser($elsewhere['admin'])
            ->postJson("/api/admin/advertisements/{$ad['id']}/activate")
            ->assertNotFound();

        $this->actingAsUser($ctx['member'])
            ->post('/api/admin/advertisements/upload', [
                'title' => 'Mine',
                'image' => UploadedFile::fake()->image('mine.png'),
            ], ['Accept' => 'application/json'])
            ->assertForbidden();
    }

    public function test_removing_an_ad_removes_its_image(): void
    {
        $ctx = $this->makeLiveCanteen();
        $ad = $this->upload($ctx, 'Iftar offer');
        $path = Advertisement::query()->find($ad['id'])->image_path;

        $this->actingAsUser($ctx['admin'])->deleteJson("/api/admin/advertisements/{$ad['id']}")->assertOk();

        Storage::disk('public')->assertMissing($path);
        $this->assertSame(0, Advertisement::query()->count());
    }
}
