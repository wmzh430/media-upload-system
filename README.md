# Media File Upload System (Web + Mobile + PHP API)

Folders:
- `web/` React (TypeScript)
- `mobile/` React Native (Expo)
- `backend/` PHP API (Symfony-style components, REST endpoints)
- `docs/` setup + architecture + API + testing + stress plan

## Quick start

### Backend
```bash
cd backend
composer install
# optional redis
docker compose up -d redis
php -S 127.0.0.1:8000 -t public
vendor/bin/phpunit
```

### Web
```bash
cd web
npm install
npm run dev
npm test
```

### Mobile
```bash
cd mobile
npm install
npx expo start
npm test
```
