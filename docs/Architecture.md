# Architecture

Clients (Web + Mobile) upload image/video via 1MB fixed chunks.

Flow:
1) INIT: `POST /api/uploads/init`
2) CHUNK: `POST /api/uploads/{uploadId}/chunk` (parallel; client caps at 3 in-flight)
3) FINALIZE: `POST /api/uploads/{uploadId}/finalize` (server reassembles + validates + stores)
4) STATUS: `GET /api/uploads/{uploadId}/status` (for resume)

Server-side:
- chunk reception + streaming reassembly
- secondary file validation via magic number
- MD5 deduplication
- storage organized by user/date
- cleanup: incomplete uploads (>30 min) and stored files (>30 days)

Client-side:
- validation (type/size/count)
- preview (thumbnail for images)
- upload manager: chunking, concurrency=3, progress, pause/resume/cancel, retries (exp backoff, max 3)
- web stores upload history in LocalStorage
- mobile persists upload state in AsyncStorage
