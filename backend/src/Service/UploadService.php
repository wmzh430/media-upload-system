<?php
declare(strict_types=1);

namespace App\Service;

use Symfony\Component\Uid\Uuid;
use Predis\Client as RedisClient;

final class UploadService
{
    public function __construct(
        private string $tmpRoot,
        private string $storageRoot,
        private ?RedisClient $redis = null,
        private int $chunkSize = 1048576,
    ) {}

    public function init(string $fileName, int $size, string $mimeType): string
    {
        if ($size <= 0) throw new \InvalidArgumentException('Invalid size');
        if (!str_starts_with($mimeType, 'image/') && !str_starts_with($mimeType, 'video/')) {
            throw new \InvalidArgumentException('Invalid mime type');
        }

        $uploadId = Uuid::v4()->toRfc4122();
        $dir = $this->uploadDir($uploadId);
        @mkdir($dir, 0777, true);

        $meta = [
            'fileName' => $this->safeName($fileName),
            'size' => $size,
            'mimeType' => $mimeType,
            'state' => 'INIT',
            'totalChunks' => (int)ceil($size / $this->chunkSize),
            'createdAt' => time(),
        ];
        $this->writeMeta($uploadId, $meta);

        $this->redisSet($this->rk($uploadId), json_encode($meta), 24 * 3600);
        $this->redisSet($this->rk($uploadId, 'chunks'), json_encode([]), 24 * 3600);

        return $uploadId;
    }

    public function storeChunk(string $uploadId, int $index, int $totalChunks, string $fileName, string $bytes): void
    {
        if ($index < 0) throw new \InvalidArgumentException('Invalid chunk index');
        if ($totalChunks <= 0) throw new \InvalidArgumentException('Invalid total chunks');

        $dir = $this->uploadDir($uploadId);
        if (!is_dir($dir)) throw new \RuntimeException('Upload not initialized');

        $meta = $this->readMeta($uploadId);
        $meta['state'] = 'UPLOADING';
        $meta['totalChunks'] = $totalChunks;
        $meta['fileName'] = $this->safeName($fileName);
        $this->writeMeta($uploadId, $meta);

        file_put_contents($dir . '/chunk_' . $index, $bytes);

        $st = $this->status($uploadId);
        $chunks = $st['receivedChunks'];
        if (!in_array($index, $chunks, true)) $chunks[] = $index;
        sort($chunks);
        $this->redisSet($this->rk($uploadId, 'chunks'), json_encode($chunks), 24 * 3600);
    }

    public function status(string $uploadId): array
    {
        $meta = $this->readMeta($uploadId);
        $dir = $this->uploadDir($uploadId);

        $chunks = $this->redisGetJson($this->rk($uploadId, 'chunks'));
        if (!is_array($chunks)) {
            $chunks = [];
            foreach (glob($dir . '/chunk_*') ?: [] as $p) {
                $idx = (int)str_replace('chunk_', '', basename($p));
                $chunks[] = $idx;
            }
            sort($chunks);
        }

        return [
            'state' => (string)($meta['state'] ?? 'INIT'),
            'receivedChunks' => $chunks,
            'totalChunks' => (int)($meta['totalChunks'] ?? 0),
        ];
    }

    public function finalize(string $uploadId): array
    {
        $meta = $this->readMeta($uploadId);
        $dir = $this->uploadDir($uploadId);

        $total = (int)($meta['totalChunks'] ?? 0);
        $received = $this->status($uploadId)['receivedChunks'];
        if ($total <= 0) throw new \RuntimeException('Missing total chunk count');
        if (count($received) !== $total) throw new \RuntimeException('Missing chunks');

        $meta['state'] = 'FINALIZING';
        $this->writeMeta($uploadId, $meta);

        $assembled = $dir . '/assembled.bin';
        $out = fopen($assembled, 'wb');
        if ($out === false) throw new \RuntimeException('Cannot create assembled file');

        for ($i = 0; $i < $total; $i++) {
            $in = fopen($dir . '/chunk_' . $i, 'rb');
            if ($in === false) { fclose($out); throw new \RuntimeException('Missing chunk file'); }
            stream_copy_to_stream($in, $out);
            fclose($in);
        }
        fclose($out);

        $detected = $this->detectByMagic($assembled);
        if ($detected === null) throw new \RuntimeException('File content not allowed');

        $md5 = md5_file($assembled);
        if (!$md5) throw new \RuntimeException('Cannot compute md5');

        $existing = $this->redisGet($this->rk('md5', $md5));
        if ($existing && file_exists($existing)) {
            $meta['state'] = 'COMPLETED';
            $this->writeMeta($uploadId, $meta);
            $this->cleanupDir($dir);
            return ['fileId'=>$md5,'path'=>$existing,'md5'=>$md5,'size'=>(int)filesize($existing),'deduped'=>true];
        }

        $userId = 'anonymous';
        $dt = new \DateTimeImmutable('now');
        $destDir = sprintf('%s/%s/%s/%s/%s', rtrim($this->storageRoot,'/'), $userId, $dt->format('Y'), $dt->format('m'), $dt->format('d'));
        @mkdir($destDir, 0777, true);

        $safe = $this->safeName((string)($meta['fileName'] ?? 'file'));
        $dest = $destDir . '/' . $md5 . '_' . $safe;
        rename($assembled, $dest);

        $this->redisSet($this->rk('md5', $md5), $dest, 30 * 24 * 3600);

        $meta['state'] = 'COMPLETED';
        $meta['completedAt'] = time();
        $meta['md5'] = $md5;
        $meta['storedPath'] = $dest;
        $this->writeMeta($uploadId, $meta);

        $this->cleanupDir($dir);

        return ['fileId'=>$md5,'path'=>$dest,'md5'=>$md5,'size'=>(int)filesize($dest),'deduped'=>false];
    }

    // --- cleanup jobs ---
    public function cleanupIncomplete(int $olderThanSeconds = 1800): int
    {
        $count = 0;
        foreach (glob($this->tmpRoot . '/*') ?: [] as $dir) {
            if (!is_dir($dir)) continue;
            $meta = $dir . '/meta.json';
            $mtime = file_exists($meta) ? filemtime($meta) : filemtime($dir);
            if ($mtime !== false && (time() - $mtime) > $olderThanSeconds) {
                $this->cleanupDir($dir);
                $count++;
            }
        }
        return $count;
    }

    public function cleanupStored(int $olderThanDays = 30): int
    {
        $count = 0;
        $cutoff = time() - ($olderThanDays * 86400);
        if (!is_dir($this->storageRoot)) return 0;

        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($this->storageRoot, \FilesystemIterator::SKIP_DOTS));
        foreach ($it as $file) {
            /** @var \SplFileInfo $file */
            if (!$file->isFile()) continue;
            if ($file->getMTime() < $cutoff) {
                @unlink($file->getPathname());
                $count++;
            }
        }
        return $count;
    }

    // --- internals ---
    private function uploadDir(string $uploadId): string { return rtrim($this->tmpRoot,'/') . '/' . $uploadId; }
    private function metaPath(string $uploadId): string { return $this->uploadDir($uploadId) . '/meta.json'; }

    private function writeMeta(string $uploadId, array $meta): void {
        file_put_contents($this->metaPath($uploadId), json_encode($meta));
        $this->redisSet($this->rk($uploadId), json_encode($meta), 24*3600);
    }

    private function readMeta(string $uploadId): array {
        $raw = $this->redisGet($this->rk($uploadId));
        if (is_string($raw)) {
            $m = json_decode($raw, true);
            if (is_array($m)) return $m;
        }
        $p = $this->metaPath($uploadId);
        if (!file_exists($p)) throw new \RuntimeException('Upload not found');
        $m = json_decode((string)file_get_contents($p), true);
        return is_array($m) ? $m : [];
    }

    private function detectByMagic(string $path): ?string
    {
        $fh = fopen($path, 'rb');
        if ($fh === false) return null;
        $head = fread($fh, 16);
        fclose($fh);
        if ($head === false) return null;
        $bytes = array_values(unpack('C*', $head));

        // JPEG
        if (count($bytes) >= 3 && $bytes[0]===0xFF && $bytes[1]===0xD8 && $bytes[2]===0xFF) return 'image/jpeg';
        // PNG
        $png = [0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A];
        if (count($bytes) >= 8 && array_slice($bytes,0,8) === $png) return 'image/png';
        // GIF
        if (count($bytes) >= 4 && $bytes[0]===0x47 && $bytes[1]===0x49 && $bytes[2]===0x46 && $bytes[3]===0x38) return 'image/gif';
        // MP4 ftyp at offset 4
        if (count($bytes) >= 8 && $bytes[4]===0x66 && $bytes[5]===0x74 && $bytes[6]===0x79 && $bytes[7]===0x70) return 'video/mp4';

        return null;
    }

    private function cleanupDir(string $dir): void {
        if (!is_dir($dir)) return;
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $f) {
            $p = $f->getPathname();
            if ($f->isDir()) @rmdir($p); else @unlink($p);
        }
        @rmdir($dir);
    }

    private function safeName(string $name): string {
        $name = trim($name);
        $name = preg_replace('/[^a-zA-Z0-9._-]+/', '_', $name) ?? 'file';
        return $name === '' ? 'file' : $name;
    }

    private function rk(string ...$parts): string { return 'upload:' . implode(':', $parts); }

    private function redisSet(string $key, string $val, int $ttl): void {
        if (!$this->redis) return;
        try { $this->redis->setex($key, $ttl, $val); } catch (\Throwable $e) {}
    }

    private function redisGet(string $key): ?string {
        if (!$this->redis) return null;
        try { $v = $this->redis->get($key); return is_string($v) ? $v : null; } catch (\Throwable $e) { return null; }
    }

    private function redisGetJson(string $key): mixed {
        $raw = $this->redisGet($key);
        return $raw ? json_decode($raw, true) : null;
    }
}
