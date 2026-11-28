# Décisions techniques

## Contrainte de départ
Jouer **tout de suite et gratuitement** depuis l'ordinateur de l'hôte, exposé par **Cloudflare Tunnel**, sans hébergement ni domaine. Ce choix pilote toute l'architecture.

## Stack retenue (version 0.1)
| Besoin | Choix | Pourquoi |
|---|---|---|
| Serveur | Node.js 22 + TypeScript (exécuté par `tsx`, sans étape de build) | Un seul processus à lancer, aucune compilation chez l'utilisateur |
| Temps réel | Socket.IO | WebSocket avec repli automatique, passe sans réglage dans Cloudflare Tunnel |
| Base de données | PostgreSQL (Neon, gratuit) en ligne ; SQLite intégré à Node en local | Même code, choisi par `DATABASE_URL`. Testé sur les deux |
| Vocal | WebRTC pair à pair, **signalisation contrôlée par le serveur** | Cloudflare Tunnel ne transporte que HTTP/WebSocket : un serveur média (LiveKit) hébergé chez soi ne serait pas joignable en UDP. Le P2P marche sans infrastructure jusqu'à environ 16 joueurs en audio |
| Authentification | Mode invité (pseudo) + Discord OAuth2 (`identify`) | Le mode invité permet de jouer sans compte ; Discord est facultatif |
| Interface | HTML/CSS/JS sans framework, illustrations SVG faites à la main | Chargement instantané, pas de build. Next.js et React ne sont pas nécessaires pour cette taille de projet ; PixiJS non plus (la scène est en SVG animé en CSS) |
| Tunnel | `cloudflared` (tunnel rapide gratuit, ou tunnel nommé avec `TUNNEL_TOKEN`) | Téléchargé automatiquement par le lanceur |

## Le serveur est l'unique source de vérité
- Toutes les actions passent par `Partie.agir()`, qui vérifie la phase, l'étape, le rôle, la vie et la cible.
- Chaque client reçoit une **vue filtrée** (`Partie.vue(id)`) : seuls son rôle, ceux de sa meute s'il est loup, ses visions s'il est voyante et la victime s'il est sorcière. Les morts voient les rôles (réglable).
- L'overlay OBS reçoit `vuePublique()`, qui ne contient aucun rôle de joueur vivant.
- Le test `tests/e2e.mjs` inspecte **tous** les états WebSocket reçus pendant une partie et échoue si un secret apparaît.

## Vocal : comment le serveur garde le contrôle
1. À chaque changement de phase, le serveur calcule pour chaque joueur `{ parler: canal | null, ecouter: canaux[] }` (canaux : village, loups, morts).
2. Il envoie à chaque client la liste exacte des joueurs **à qui il peut envoyer** son micro et **qu'il peut entendre**.
3. Il **ne relaie la signalisation WebRTC qu'entre paires autorisées** : impossible d'ouvrir une connexion avec un joueur qu'on n'a pas le droit d'entendre.
4. Les connexions qui ne sont plus autorisées sont fermées par les deux côtés au changement de phase.

Limite connue : un joueur qui modifierait son propre client pourrait *envoyer* sa voix à qui il est connecté, ce qui revient à tricher par Discord. En revanche, personne ne peut *écouter* un salon où il n'est pas autorisé : c'est l'expéditeur honnête qui coupe l'envoi. Avec LiveKit (étape « en ligne » ci-dessous), les permissions sont appliquées par le serveur média lui-même.

## Parcours d'invitation
`/join/<LIEN>` → si non connecté : pseudo invité ou Discord (la destination est conservée dans le `state` OAuth) → redirection automatique dans la partie. Le lien (`lien`) est distinct du code de partie : on peut le régénérer ou le désactiver sans casser la partie.

## Sécurité
- Cookie de session `HttpOnly`, `SameSite=Lax`, `Secure` dès que l'adresse publique est en HTTPS.
- OAuth Discord : `state` aléatoire lié à un cookie (anti-CSRF), destination de retour filtrée (pas de redirection ouverte).
- Limiteur de débit sur la création de comptes, les connexions Discord, les créations de parties et tous les événements Socket.IO ; anti-spam du chat (1 message / 700 ms, 300 caractères).
- En-têtes : CSP stricte (scripts du site uniquement), `nosniff`, `Referrer-Policy`.
- Clé secrète pour l'overlay OBS, lien à usage unique (5 min) pour l'écran privé sur téléphone.
- RGPD : seules les données publiques Discord (identifiant, pseudo, nom, avatar) sont stockées. Pas d'e-mail.

## Passer « vraiment en ligne » plus tard (montée en charge)
| Étape | Changement |
|---|---|
| Serveur toujours allumé | Fait : Render (offre gratuite, `render.yaml`), voir `MISE-EN-LIGNE.md`. Pour éviter la mise en veille : offre payante de Render ou autre hébergeur |
| Base | Fait : PostgreSQL via Neon |
| Vocal à grande échelle | Remplacer le P2P par LiveKit Cloud (offre gratuite) : un salon LiveKit par canal, jetons émis par le serveur, permissions retirées côté serveur au changement de phase |
| Plusieurs serveurs | Parties en mémoire → Redis + adaptateur Socket.IO Redis, répartition des parties par code |

Les prix des hébergeurs changent souvent : vérifier les offres gratuites du moment avant de choisir.
