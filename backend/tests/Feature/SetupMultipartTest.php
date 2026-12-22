<?php

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\CanteenSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\Feature\Concerns\ScenarioHelpers;
use Tests\TestCase;

/**
 * The setup form posts multipart (so a logo can travel with it) and carries PUT as _method.
 * The cut-off rules therefore arrive as a json string, not as an array — this is the shape the
 * browser sends, and it must save exactly like the json body the api tests use.
 */
class SetupMultipartTest extends TestCase
{
    use RefreshDatabase;
    use ScenarioHelpers;

    public function test_the_browser_multipart_form_completes_the_setup(): void
    {
        $canteen = $this->makeCanteen(['setup_completed' => false, 'name' => 'Probe Canteen']);
        $admin = $this->makeUser($canteen, Role::ORG_ADMIN);
        $this->actingAsUser($admin);

        $response = $this->post('/api/admin/setup', [
            '_method' => 'PUT',
            'name' => 'Probe Canteen',
            'slogan' => 'Fresh food',
            'email' => 'probe@example.com',
            'phone' => '01700000000',
            'address' => 'Mirpur 10, Mirpur, Dhaka, Dhaka',
            'division' => 'Dhaka',
            'district' => 'Dhaka',
            'thana' => 'Mirpur',
            'area' => 'Mirpur 10',
            'month_year' => '2026-12',
            'breakfast_rate' => '40',
            'lunch_rate' => '70',
            'dinner_rate' => '65',
            'breakfast_cutoff' => '22:00',
            'lunch_cutoff' => '09:00',
            'dinner_cutoff' => '15:00',
            'cutoffs_json' => json_encode([
                'breakfast' => ['time' => '22:00', 'offset_days' => -1],
                'lunch' => ['time' => '09:00', 'offset_days' => 0],
                'dinner' => ['time' => '15:00', 'offset_days' => 0],
            ]),
            'logo' => UploadedFile::fake()->image('logo.png', 80, 80),
        ]);

        $response->assertOk();

        $canteen->refresh();
        $this->assertTrue($canteen->setup_completed);
        $this->assertSame('probe@example.com', $canteen->email);
        $this->assertSame('Mirpur 10, Mirpur, Dhaka, Dhaka', $canteen->address);
        $this->assertNotNull($canteen->logo_path);

        $session = CanteenSession::query()->where('canteen_id', $canteen->id)->firstOrFail();
        $this->assertSame('2026-12', $session->month_year);
        $this->assertSame('09:00', $session->cutoffs_json['lunch']['time']);

        $this->getJson('/api/admin/users')->assertOk();
    }
}
