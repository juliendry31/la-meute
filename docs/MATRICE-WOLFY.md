# Matrice fonctionnelle : Wolfy → La Meute

Analyse faite à partir des pages publiques de wolfy.net, de sa fiche App Store et de descriptions publiques. Aucun code, texte ni visuel de Wolfy n'est repris : seules les mécaniques de jeu (non protégeables) servent de référence.

Légende : ✅ fait · 🟡 partiel · ⏳ à faire · ➕ nouveauté La Meute

| Fonctionnalité Wolfy | La Meute | État |
|---|---|---|
| Parties de Loups-Garous en ligne, 5 à 20 joueurs | 5 à 16 joueurs | ✅ |
| Rôle différent à chaque partie, attribution secrète | Distribution aléatoire côté serveur | ✅ |
| Loup-Garou, Voyante, Sorcière, Chasseur, Simple Villageois | Les 5 rôles, illustrations originales | ✅ |
| Cupidon, Garde, Petite Fille, Loup Blanc, Loup Noir, Dictateur… (environ 30 rôles) | Architecture modulaire prête (`server/engine/roles.ts`) | ⏳ |
| Phases nuit / jour, débat, vote | Machine à états complète, durées réglables | ✅ |
| Chat pendant les débats | Chat village, meute (nuit), morts | ✅ |
| Parties publiques / privées | Lobby public avec filtres, parties privées par lien | ✅ |
| Parties « fun » / « sérieuses » | Réglages de partie (égalité, durées, rôles visibles des morts) | 🟡 |
| Classement lunaire par « lauriers » (type Elo), récompenses par saison | Classement par victoires | 🟡 |
| Profil, statistiques | Parties, victoires, stats par rôle en base | 🟡 (page profil à faire) |
| Personnalisation de l'avatar au fil du jeu | Avatar Discord ou médaillon généré | ⏳ (cosmétiques) |
| Application iOS / Android | Site utilisable sur mobile | 🟡 |
| Français / anglais | Français | ⏳ anglais |
| — | **Vocal intégré contrôlé par les phases** | ➕ ✅ |
| — | **Mode invité (juste un pseudo)** | ➕ ✅ |
| — | **Connexion Discord** (pseudo, nom, avatar synchronisés, dissociation) | ➕ ✅ |
| — | **Lien d'invitation** régénérable / révocable, mot de passe, file d'attente | ➕ ✅ |
| — | **Mode Streamer** : masquage, écran privé sur téléphone, overlay OBS 16:9 et transparent | ➕ ✅ |
| — | **Gestion de commu** : validation, tirage au sort, expulsion, bannissement, mute, rejouer, renouveler | ➕ ✅ |
| — | **Narrateur** automatique et effets sonores | ➕ 🟡 (voix du navigateur, voix pro à enregistrer) |
| Modération, signalements | Expulsion / bannissement / mute par l'hôte | 🟡 (signalements et admin à faire) |
| Liste d'amis, succès, titres, badges | — | ⏳ |
