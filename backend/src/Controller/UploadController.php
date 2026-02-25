<?php
declare(strict_types=1);

namespace App\Controller;

use App\Service\UploadService;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\JsonResponse;

final class UploadController
{
    public function __construct(private UploadService $svc) {}

    public function init(Request $request): JsonResponse
    {
        $payload = json_decode($request->getContent(), true) ?: [];
        $uploadId = $this->svc->init(
            (string)($payload['fileName'] ?? ''),
            (int)($payload['size'] ?? 0),
            (string)($payload['mimeType'] ?? '')
        );

        return new JsonResponse([
            'uploadId' => $uploadId,
            'chunkSize' => 1048576,
            'maxParallel' => 3,
        ]);
    }

    public function chunk(Request $request, string $uploadId): JsonResponse
    {
        $idx = (int)$request->headers->get('X-Chunk-Index', '-1');
        $total = (int)$request->headers->get('X-Total-Chunks', '0');
        $fileName = (string)$request->headers->get('X-File-Name', 'file');

        $this->svc->storeChunk($uploadId, $idx, $total, $fileName, $request->getContent());

        return new JsonResponse(['ok' => true]);
    }

    public function finalize(Request $request, string $uploadId): JsonResponse
    {
        return new JsonResponse($this->svc->finalize($uploadId));
    }

    public function status(Request $request, string $uploadId): JsonResponse
    {
        return new JsonResponse($this->svc->status($uploadId));
    }
}
