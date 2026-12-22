<?php

namespace App\Console\Commands;

use App\Models\Canteen;
use App\Services\SubscriptionLifecycleService;
use Illuminate\Console\Command;

/** BR-17: nightly evaluation of every tenant's subscription phase. */
class EvaluateSubscriptions extends Command
{
    protected $signature = 'subscriptions:evaluate';

    protected $description = 'Move every tenant to its subscription phase (free/active/grace/restricted/suspended)';

    public function handle(SubscriptionLifecycleService $lifecycle): int
    {
        $rows = [];

        Canteen::query()->orderBy('id')->chunk(200, function ($canteens) use ($lifecycle, &$rows) {
            foreach ($canteens as $canteen) {
                $before = $canteen->subscription_status;
                $after = $lifecycle->sync($canteen);

                $rows[] = [$canteen->id, $canteen->name, $before->value, $after->value];
            }
        });

        $this->table(['ID', 'Organization', 'Before', 'After'], $rows);
        $this->info('Evaluated '.count($rows).' organizations.');

        return self::SUCCESS;
    }
}
