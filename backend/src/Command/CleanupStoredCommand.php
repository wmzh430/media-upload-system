<?php
declare(strict_types=1);

namespace App\Command;

use App\Service\UploadService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

final class CleanupStoredCommand extends Command
{
    protected static $defaultName = 'app:cleanup-stored';

    public function __construct(private UploadService $svc) { parent::__construct(); }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $n = $this->svc->cleanupStored(30);
        $output->writeln("Removed {$n} stored files (older than 30 days).");
        return Command::SUCCESS;
    }
}
