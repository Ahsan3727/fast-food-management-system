@echo off
setlocal
pushd "%~dp0"

echo ========================================================
echo   FastFood Management System - Environment ^& App Setup
echo ========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    echo Install Node.js 20+ from https://nodejs.org/ and run setup.bat again.
    goto :fail
)

where pnpm >nul 2>nul
if errorlevel 1 (
    echo [INFO] pnpm not found in PATH. Trying corepack enable...
    call corepack enable >nul 2>nul
    where pnpm >nul 2>nul
)
if errorlevel 1 (
    echo [ERROR] pnpm is not installed or not in PATH.
    echo Run: npm install -g pnpm@9.12.3
    goto :fail
)

echo [1/3] Setting up .env files (API, Customer, Admin, Rider)...
node "%~dp0scripts\setup-env.mjs" %*
if errorlevel 1 (
    echo.
    echo [ERROR] Environment setup failed or was cancelled.
    goto :fail
)

echo.
echo [2/3] Installing workspace dependencies (pnpm install)...
call pnpm install
if errorlevel 1 (
    echo.
    echo [ERROR] pnpm install failed.
    goto :fail
)

echo.
echo [3/3] Building shared packages (@fastfood/shared-types, @fastfood/utils)...
call pnpm --filter @fastfood/shared-types build
if errorlevel 1 goto :fail
call pnpm --filter @fastfood/utils build
if errorlevel 1 goto :fail

echo.
echo ========================================================
echo   Setup complete! All .env files and packages are ready.
echo ========================================================
popd
if /i "%CI%"=="" if /i "%NO_PAUSE%"=="" pause
exit /b 0

:fail
echo.
echo Setup did not complete. Fix the issue above and re-run setup.bat.
popd
if /i "%CI%"=="" if /i "%NO_PAUSE%"=="" pause
exit /b 1
