<?php

namespace App\Console\Commands;

use App\Services\RoleTermService;
use Illuminate\Console\Command;

/** Role delegation: nightly, due handovers happen and every lapsed manager term ends. */
class ExpireRoleTermsCommand extends Command
{
    protected $signature = 'roles:expire';

    protected $description = 'Apply due manager handovers and move every manager whose term has ended back to member';

    public function handle(RoleTermService $terms): int
    {
        $changed = $terms->settle();

        $this->info('Changed the role of '.count($changed).' account(s).');

        return self::SUCCESS;
    }
}
