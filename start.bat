@echo off
setlocal

echo === Starting Thittam PM ===

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo Created .env from .env.example.
  ) else (
    echo NODE_ENV=development> .env
    echo PORT=3000>> .env
    echo DATABASE_URL="file:./dev.db">> .env
    echo ALLOWED_ORIGINS="http://localhost:3000">> .env
    echo APP_BASE_URL="http://localhost:3000">> .env
    echo RECOVERY_POLICY=token-only>> .env
  )
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20+ is required. Download it from https://nodejs.org
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies ^(first time only^)...
  call npm install
)

call npx prisma db push
call npx prisma generate

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
