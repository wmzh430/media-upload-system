# API

Base: `/api`

## POST /uploads/init
Request JSON:
- `fileName` string
- `size` number
- `mimeType` string

Response:
- `uploadId` string
- `chunkSize` number (1048576)
- `maxParallel` number (3)

## POST /uploads/{uploadId}/chunk
Headers:
- `X-Chunk-Index` (0-based)
- `X-Total-Chunks`
- `X-File-Name`
Body: raw bytes, `application/octet-stream`

## POST /uploads/{uploadId}/finalize
Response:
- `fileId` (md5)
- `path`
- `md5`
- `size`
- `deduped` boolean

## GET /uploads/{uploadId}/status
Response:
- `state`
- `receivedChunks`
- `totalChunks`
