#!/bin/bash
# Double-clic sur Mac pour lancer La Meute
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js n'est pas installé. Installe la version LTS depuis https://nodejs.org puis relance."
  open "https://nodejs.org/fr/download"; read -n 1; exit 1
fi
node scripts/lancer.mjs
