@echo off
chcp 65001 >nul
title La Meute
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installe. Installe la version LTS depuis https://nodejs.org puis relance ce fichier.
  start https://nodejs.org/fr/download
  pause
  exit /b
)
node scripts\lancer.mjs
pause
