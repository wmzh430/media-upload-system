<?php
declare(strict_types=1);

namespace App\Command;

use App\Service\UploadService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

final class CleanupIncompleteCommand extends Command
{
    protected static $defaultName = 'app:cleanup-incomplete';

    public function __construct(private UploadService $svc) { parent::__construct(); }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $n = $this->svc->cleanupIncomplete(1800);
        $output->writeln("Removed {$n} incomplete uploads (older than 30 min).");
        return Command::SUCCESS;
    }
}
