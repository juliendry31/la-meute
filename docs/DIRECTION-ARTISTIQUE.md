# Direction artistique — « Lanterne & Brume »

Un village médiéval perdu dans la brume, peint en grands aplats superposés : perspective atmosphérique (chaque plan plus clair et plus bleu), lumière chaude des fenêtres et du feu contre la nuit froide.

## Palette
| Rôle | Couleur |
|---|---|
| Nuit | `#060d18` → `#3b5869` |
| Lumière chaude (fenêtres, feu, braise) | `#ffb455`, `#d9822b` |
| Parchemin | `#ecdcb6` |
| Bois | `#5c3b22` |
| Or des ornements | `#c9a14e` |
| Sang (loups, défaites) | `#8e2a22` |

## Typographie
- Titres : **Fredoka**. Texte : **Nunito**.

## Interface
Panneaux en verre sombre flouté, boutons arrondis en dégradé, compte à rebours circulaire.

## Personnages
Villageois animés générés par joueur (`public/js/perso.js`) : tenues (tunique, tablier, gilet, cape, robe, bure), coiffes, outils (fourche, lanterne, panier, bâton, livre). États : parle, dort, yeux de loup, fantôme, réactions (rire, colère, choc, louche, triste, coucou).

## Matériaux
- Panneaux : parchemin peint + cadre ornemental (Kenney, recoloré en brun).
- Enseigne et boutons : bois peint, liseré doré.
- Médaillons des joueurs : anneau de fer forgé à rivets, portrait peint ou avatar Discord.
- Cartes de rôle : fond peint à la couleur du rôle, emblème métallique en relief avec halo et rayons, cadre doré.

## Régénérer les illustrations
```
pip install numpy opencv-contrib-python pillow fonttools brotli
python3 outils-art/decors.py
python3 outils-art/cartes.py <icons.json de @iconify-json/game-icons> <dossier kenney/public/kenney> <police IM Fell SC .ttf>
python3 outils-art/icones.py <icons.json>
```
