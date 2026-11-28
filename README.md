# La Meute

> **Mettre le jeu en ligne avec une adresse fixe** (gratuit, sans ton ordinateur) : suis [docs/MISE-EN-LIGNE.md](docs/MISE-EN-LIGNE.md).
> **Jouer tout de suite depuis ton ordinateur** : suis la suite de ce fichier.

Loups-Garous en ligne avec **vocal intégré**, **invitations par lien**, **mode invité**, **connexion Discord** et **mode Streamer** (Twitch + OBS).
Le jeu tourne sur ton ordinateur et Cloudflare Tunnel le rend accessible sur Internet : pas d'hébergement à payer, pas de nom de domaine à acheter.

---

## Lancer le jeu (5 minutes la première fois)

### 1. Installer Node.js (une seule fois)
Télécharge la version **LTS** sur https://nodejs.org/fr/download et installe-la (suivant, suivant, terminer).

### 2. Lancer
- **Windows** : double-clic sur **`LANCER.bat`**
- **Mac** : clic droit sur **`lancer.command`** > Ouvrir (la première fois), puis double-clic les fois suivantes
- **Linux** : `./lancer.sh`

Le lanceur fait tout seul :
1. installe les dépendances (la première fois) ;
2. télécharge Cloudflare Tunnel (la première fois) ;
3. démarre le serveur de jeu (avec la base de données) ;
4. ouvre le tunnel et **affiche ton lien public**, du type `https://mots-au-hasard.trycloudflare.com` ;
5. copie le lien et ouvre le jeu dans ton navigateur.

### 3. Jouer
1. Entre ton pseudo (mode invité) et clique sur **Allumer le feu**.
2. Clique sur **Copier** à côté du lien d'invitation, puis envoie-le à tes amis ou colle-le dans ton chat Twitch.
3. Ils cliquent, entrent un pseudo et arrivent directement dans ta partie.
4. Clique sur **Rejoindre le vocal**, puis **Lancer la partie** dès que vous êtes au moins 5.

**Laisse la fenêtre du lanceur ouverte** pendant que vous jouez. Ferme-la (ou Ctrl+C) pour tout arrêter.

> Le lien `trycloudflare.com` change à chaque lancement. Pour une adresse fixe, voir « Adresse fixe » plus bas.

---

## Mode Streamer (Twitch + OBS)

Aucune connexion Twitch n'est nécessaire.

- **Masquer tes secrets à l'écran** : ⚙ Réglages > *Mode Streamer*. Ton rôle, tes visions, le chat de la meute, le lien d'invitation et le code sont masqués sur ton écran.
- **Écran privé sur ton téléphone** : ⚙ Réglages > *Écran privé sur téléphone* > scanne le QR code. Ton rôle et tes actions de nuit s'affichent sur le téléphone, hors de ta capture.
- **Overlay OBS** : dans le salon, *Copier le lien OBS*. Dans OBS : Sources > + > **Navigateur** > colle le lien > largeur 1920, hauteur 1080. Deux versions :
  - **16:9** : la place du village complète, à mettre en plein écran ;
  - **overlay transparent** : seulement les joueurs, à superposer à ta caméra.
  L'overlay n'affiche que les informations publiques (joueurs, vocal, votes, morts, phase, chrono).
- **Gérer ta commu** : admission automatique ou *sur validation*, file d'attente, **tirage au sort**, expulsion, bannissement, fermeture des inscriptions, *Rejouer avec les mêmes*, *Nouveaux joueurs* (tout le monde repasse dans la file).

---

## Connexion Discord (facultative)

Le mode invité marche sans rien configurer. Pour ajouter « Continuer avec Discord » :

1. Va sur https://discord.com/developers/applications > **New Application**, donne-lui un nom.
2. Menu **OAuth2** : copie le **Client ID**, puis **Reset Secret** et copie le **Client Secret**.
3. Ouvre le fichier **`.env`** (créé au premier lancement) avec le Bloc-notes et remplis :
   ```
   DISCORD_CLIENT_ID=ton_client_id
   DISCORD_CLIENT_SECRET=ton_client_secret
   ```
4. Relance. Le lanceur affiche une ligne « Discord : … mets `https://…/auth/discord/retour` ».
   Dans le portail Discord > **OAuth2 > Redirects** > **Add Redirect**, colle cette adresse et **Save Changes**.

Avec le tunnel gratuit, l'adresse change à chaque lancement : il faut refaire l'étape 4 à chaque fois (30 secondes). Avec une adresse fixe, une seule fois suffit.
Le pseudo, le nom d'affichage et l'avatar Discord sont repris et resynchronisés à chaque connexion. On peut dissocier son compte dans ⚙ Réglages.

---

## Adresse fixe (facultatif)
Il faut un nom de domaine géré par Cloudflare (compte gratuit, mais le domaine coûte environ 10 € par an).
Cloudflare > Zero Trust > Networks > Tunnels > **Create a tunnel** > copie le **token**, ajoute un *Public Hostname* vers `http://localhost:3000`, puis dans `.env` :
```
TUNNEL_TOKEN=le_token
PUBLIC_URL=https://jeu.ton-domaine.fr
```

## Vocal qui ne passe pas chez quelqu'un ?
Le vocal se connecte directement entre joueurs. Sur certains réseaux très fermés (réseau d'entreprise, certaines 4G), il faut un relais **TURN**. Il en existe des gratuits (Cloudflare Realtime TURN, Metered). Mets ses identifiants dans `.env` (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`).

---

## Pour les développeurs
```
npm install
npm start          # serveur seul sur http://localhost:3000
npm test           # tests du moteur (parties complètes, règles, admission)
npm run test:e2e   # vrai serveur + 6 clients : partie complète, fuites de secrets, vocal
```
- `server/engine/` : moteur de jeu (machine à états, rôles modulaires)
- `server/index.ts` : HTTP, authentification (invité, Discord OAuth2), Socket.IO, vocal
- `server/db.ts` : base de données (PostgreSQL si `DATABASE_URL` est défini, sinon SQLite `data/lameute.db`)
- `public/` : interface (illustrations SVG originales dans `public/js/art.js`)
- `outils-art/` : scripts qui peignent les décors, les cartes et les textures
- `docs/` : décisions techniques, avancement, matrice Wolfy, direction artistique
- `CREDITS.md` : icônes game-icons.net (CC BY 3.0), ornements et sons Kenney (CC0)
