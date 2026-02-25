<?php
declare(strict_types=1);

namespace App\Tests;

use PHPUnit\Framework\TestCase;
use App\Service\UploadService;

final class UploadServiceTest extends TestCase
{
    private string $tmp;
    private string $storage;

    protected function setUp(): void
    {
        $this->tmp = sys_get_temp_dir() . '/upl_' . bin2hex(random_bytes(4));
        $this->storage = sys_get_temp_dir() . '/st_' . bin2hex(random_bytes(4));
        @mkdir($this->tmp, 0777, true);
        @mkdir($this->storage, 0777, true);
    }

    public function testReassemblyAndMd5(): void
    {
        $svc = new UploadService($this->tmp, $this->storage, null);

        // PNG header + payload
        $data = hex2bin('89504E470D0A1A0A') . str_repeat('A', 1024 * 2);
        $uploadId = $svc->init('x.png', strlen($data), 'image/png');

        $chunkSize = 1048576;
        $total = (int)ceil(strlen($data) / $chunkSize);

        for ($i = 0; $i < $total; $i++) {
            $chunk = substr($data, $i * $chunkSize, $chunkSize);
            $svc->storeChunk($uploadId, $i, $total, 'x.png', $chunk);
        }

        $res = $svc->finalize($uploadId);
        $this->assertSame(md5($data), $res['md5']);
        $this->assertFileExists($res['path']);
        $this->assertSame(strlen($data), $res['size']);
        $this->assertFalse($res['deduped']);
    }

    public function testMagicNumberRejects(): void
    {
        $svc = new UploadService($this->tmp, $this->storage, null);
        $data = str_repeat('Z', 5000);
        $uploadId = $svc->init('x.mp4', strlen($data), 'video/mp4');
        $svc->storeChunk($uploadId, 0, 1, 'x.mp4', $data);

        $this->expectException(\RuntimeException::class);
        $svc->finalize($uploadId);
    }
}
