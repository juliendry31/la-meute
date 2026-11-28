# Avancement — version 0.1 (28 novembre 2026)

## Fait et testé
- **Moteur de jeu** côté serveur : distribution, nuit (voyante → loups → sorcière), aube, chasseur, débat, vote, verdict, égalités, victoire, déconnexions et reconnexions, joueurs expulsés en cours de partie.
- **Rôles** : Loup-Garou, Villageois, Voyante, Sorcière (potions de vie et de mort), Chasseur.
- **Comptes** : mode invité, Discord OAuth2 (synchronisation à chaque connexion, dissociation), sessions persistantes.
- **Invitations** : lien unique, code, régénération, révocation, mot de passe, maximum de joueurs, fermeture des inscriptions, file d'attente.
- **Mode Streamer** : masquage du rôle, des secrets, du chat de la meute, du lien et du code ; écran privé sur téléphone par QR code ; overlay OBS 16:9 et transparent ; validation, tirage au sort, expulsion, bannissement, mute, transfert d'hôte, rejouer, renouveler.
- **Vocal** : salons village / meute / morts contrôlés par le serveur, micro, appuyer pour parler (touche au choix), volume par joueur et général, choix du micro et de la sortie, test du micro, suppression du bruit, annulation d'écho, indicateur de parole, reconnexion automatique.
- **Interface** : place du village jour/nuit animée, médaillons autour du feu, cartes de rôle illustrées, révélation, titres de phase, annonces de mort, votes, fin de partie ; version mobile.
- **Narrateur** et effets sonores ; lobby public avec filtres ; classement.
- **Lanceur en une commande** avec Cloudflare Tunnel.

### Tests
- `npm test` : partie complète gagnée par le village, partie gagnée par les loups avec tir du chasseur, admission/file/tirage/bannissement/mot de passe, règles du vocal.
- `npm run test:e2e` : vrai serveur, 6 clients par lien d'invitation, partie complète, **vérification de tous les états WebSocket** (aucun rôle ni secret ne fuit, y compris dans l'overlay OBS), blocage du vocal village→loups la nuit, statistiques en base, « rejouer ».
- Vérifié dans Chrome avec 6 à 8 joueurs : connexion vocale établie entre deux navigateurs, captures de chaque écran.

## Pas encore testé
- Le tunnel Cloudflare de bout en bout et la connexion Discord réelle : impossible depuis l'environnement de développement (pas d'accès Internet sortant ni d'identifiants Discord). Le code suit la documentation officielle ; à valider au premier lancement.

## Prochaines étapes proposées
1. Voix de narrateur enregistrée (fichiers dans `public/audio/narrateur/<cle>.mp3`, déjà pris en charge).
2. Nouveaux rôles : Cupidon, Garde, Petite Fille, Loup Blanc, Dictateur…
3. Page profil, historique des parties, succès et badges.
4. Signalements et espace d'administration.
5. Hébergement permanent + PostgreSQL + LiveKit (voir `DECISIONS.md`).
6. Discord : invitations « Rejoindre » via Rich Presence, bot d'annonce de partie.

## Blocages connus
- **Discord + tunnel gratuit** : l'adresse change à chaque lancement, donc l'URL de redirection Discord doit être mise à jour à chaque fois. Solution : adresse fixe (domaine) ou hébergement permanent.
- **Vocal sur réseaux fermés** : nécessite un serveur TURN (gratuit chez Cloudflare ou Metered).
- **Ordinateur de l'hôte** : s'il s'éteint ou se met en veille, la partie s'arrête pour tout le monde.
