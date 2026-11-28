# Mettre La Meute en ligne (gratuit, adresse fixe)

Résultat : un site du type `https://la-meute-xxxx.onrender.com`, allumé même quand ton ordinateur est éteint.
Compte environ 15 minutes la première fois. Trois comptes gratuits, sans carte bancaire : GitHub, Neon, Render.

> Les écrans de ces sites changent de temps en temps : si un bouton n'a pas exactement le même nom, cherche le plus proche.

---

## 1. GitHub : déposer le projet

1. Crée un compte sur https://github.com (gratuit).
2. En haut à droite, **+** > **New repository**. Nom : `la-meute`. Choisis **Private**, puis **Create repository**.
3. Sur la page du dépôt, clique sur le lien **uploading an existing file**.
4. Dézippe `la-meute.zip` sur ton ordinateur, ouvre le dossier `lameute`, sélectionne **tout son contenu** (pas le dossier lui-même) et glisse-le dans la page.
5. Attends que tous les fichiers soient chargés, puis **Commit changes**.

Vérifie que le fichier `render.yaml` apparaît bien à la racine du dépôt.

## 2. Neon : la base de données

1. Crée un compte sur https://neon.tech.
2. Crée un projet (nom `la-meute`, région **Europe / Frankfurt** si proposée).
3. Sur le tableau de bord, bouton **Connect** : copie l'adresse de connexion qui commence par `postgresql://`. Garde-la pour l'étape 3.

## 3. Render : le serveur du jeu

1. Crée un compte sur https://render.com en choisissant **Se connecter avec GitHub**.
2. **New** > **Blueprint**, autorise Render à voir ton dépôt `la-meute`, sélectionne-le.
3. Render lit `render.yaml` et te demande les variables :
   - `DATABASE_URL` : colle l'adresse Neon de l'étape 2 ;
   - les autres (Discord, TURN) : laisse vide pour l'instant.
4. **Apply** / **Deploy**. Le premier déploiement prend quelques minutes.
5. Quand c'est vert (**Live**), l'adresse du jeu s'affiche en haut : `https://la-meute-xxxx.onrender.com`. C'est ton lien à partager.

**À savoir** : sur l'offre gratuite, le serveur s'endort après 15 minutes sans joueur. La première personne qui ouvre le site attend environ 30 secondes, ensuite tout est fluide.

## 4. Discord (facultatif, une seule fois)

1. https://discord.com/developers/applications > **New Application**.
2. **OAuth2** : copie le **Client ID**, puis **Reset Secret** et copie le secret.
3. Toujours dans OAuth2 > **Redirects** > **Add Redirect** : `https://la-meute-xxxx.onrender.com/auth/discord/retour` (avec ta vraie adresse), puis **Save Changes**.
4. Sur Render : ton service > **Environment** > remplis `DISCORD_CLIENT_ID` et `DISCORD_CLIENT_SECRET` > **Save**. Render redémarre le jeu tout seul.

## 5. Mettre à jour le jeu plus tard

Quand je te donne une nouvelle version : dans ton dépôt GitHub, **Add file** > **Upload files**, glisse le contenu du nouveau dossier, **Commit changes**. Render redéploie automatiquement en quelques minutes.

---

## En cas de souci
- **Le déploiement échoue** : sur Render, ouvre l'onglet **Logs** et envoie-moi une capture.
- **« Partie introuvable » après une mise à jour** : normal, les parties en cours sont perdues au redémarrage du serveur (les comptes et les stats, eux, sont gardés dans Neon).
- **Le vocal ne passe pas chez quelqu'un** : il lui faut un relais TURN (voir le README).
