# Testing

## Backend
PHPUnit tests cover:
- reassembly correctness
- magic-number validation rejection
- md5 output

Run:
`cd backend && vendor/bin/phpunit`

## Web
Jest tests cover:
- file validation rules
- concurrency pool cap (<=3)
- retry helper

Run:
`cd web && npm test`

## Mobile
Jest tests cover:
- concurrency pool cap (<=3)
- retry helper

Run:
`cd mobile && npm test`
