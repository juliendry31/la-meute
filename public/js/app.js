import * as art from './art.js';
import * as sons from './sons.js';
import { Vocal, peripheriques } from './voix.js';
import { perso, tete } from './perso.js';
import { ouvrirGarderobe, apparenceLocale, oublierApparenceLocale } from './editeur-perso.js';
import { logoDiscord, logoGoogle } from './marques.js';
import { Place } from './place.js';
import { Fleches } from './fleches.js';

// ================= Utilitaires =================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const memo = (k, d) => { try { return { ...d, ...(JSON.parse(localStorage.getItem('lm_' + k)) || {}) }; } catch { return d; } };
const garder = (k, v) => { try { localStorage.setItem('lm_' + k, JSON.stringify(v)); } catch {} };
const attendre = (ms) => new Promise(r => setTimeout(r, ms));
const app = $('#app');

function toast(t, erreur = false) {
  const d = document.createElement('div'); d.className = 'toast' + (erreur ? ' erreur' : ''); d.textContent = t;
  $('#toasts').append(d); setTimeout(() => d.remove(), 3800);
}
async function api(url, corps) {
  const r = await fetch(url, corps === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erreur || 'Erreur réseau');
  return j;
}
const emettre = (evt, data = {}) => new Promise((res) => {
  if (!E.socket) return res({ ok: false, erreur: 'Connexion perdue.' });
  E.socket.timeout(8000).emit(evt, data, (err, r) => res(err ? { ok: false, erreur: 'Le serveur ne répond pas.' } : r));
});
async function faire(evt, data) { const r = await emettre(evt, data); if (!r.ok) toast(r.erreur, true); return r; }

function avatarHTML(j, cls = '') {
  if (j?.avatar) return `<span class="avatar ${cls}"><img src="${h(j.avatar)}" alt="" referrerpolicy="no-referrer" loading="lazy"></span>`;
  return `<span class="avatar ${cls}">${tete(j?.id || j?.nom || '?', j?.apparence)}</span>`;
}

// ================= État global =================
const E = {
  moi: null, discordDispo: false, googleDispo: false, roles: {}, succes: [], mesSucces: [], socket: null, vue: null, publique: null,
  vocal: null, parlent: new Set(), code: null, decalage: 0, debutPhase: { cle: '', t: 0 },
  prefs: memo('prefs', { streamer: false, effets: 0.6, narrateur: 0, voixConteur: 'homme', narrateurCoupe: 1 }),
  onglet: 'village', lus: {}, finFermee: false, selection: null, mode: 'jeu',
};
// Téléphone : son du jeu coupé par défaut (une seule fois), pour ne pas couper le live regardé en même temps
// Voix du narrateur coupée par défaut (une seule fois : chacun peut la remettre dans les réglages)
if (!E.prefs.narrateurCoupe) { E.prefs.narrateur = 0; E.prefs.narrateurCoupe = 1; garder('prefs', E.prefs); }
// Téléphone : version allégée (pas de flou ni d'animations décoratives, feu dessiné au lieu du feu 3D)
if (sons.TELEPHONE) document.documentElement.classList.add('leger');
if (sons.TELEPHONE && !E.prefs.sonTelephone) { E.prefs.effets = 0; E.prefs.narrateur = 0; E.prefs.sonTelephone = 1; garder('prefs', E.prefs); }
sons.volumes({ effets: E.prefs.effets, narrateur: E.prefs.narrateur, general: memo('voix', {}).general ?? 1, voixConteur: E.prefs.voixConteur || 'homme' });
const sauverPrefs = () => { garder('prefs', E.prefs); sons.volumes({ effets: E.prefs.effets, narrateur: E.prefs.narrateur, voixConteur: E.prefs.voixConteur || 'homme' }); };
document.addEventListener('pointerdown', () => sons.debloquer(), { once: true });
document.addEventListener('click', (e) => { if (e.target.closest('.btn, .btn-ico, .onglets button, .segment button')) sons.sonInterface('clic'); }, true);
document.addEventListener('change', (e) => { if (e.target.matches('input[type=checkbox]')) sons.sonInterface('bascule'); }, true);

// ================= Routeur =================
function aller(chemin, remplacer = false) {
  if (location.pathname + location.search !== chemin) history[remplacer ? 'replaceState' : 'pushState']({}, '', chemin);
  route();
}
addEventListener('popstate', route);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-lien]');
  if (a) { e.preventDefault(); aller(a.getAttribute('href')); }
});

async function chargerMoi() {
  const r = await api('/api/moi');
  E.moi = r.utilisateur; E.discordDispo = r.discordDispo; E.googleDispo = r.googleDispo; E.roles = r.roles; E.stats = r.stats; E.succes = r.succes || [];
  E.mesSucces = r.mesSucces || E.mesSucces;
  E.partieEnCours = r.partieEnCours || null;
  // Personnage composé sur l'accueil avant d'avoir un compte : on l'enregistre maintenant
  const locale = apparenceLocale();
  if (E.moi && locale) {
    if (!E.moi.apparence) api('/api/apparence', { apparence: locale }).then(x => { E.moi.apparence = x.apparence; }).catch(() => {});
    oublierApparenceLocale();
  }
}

// ================= Garde-robe =================
window.ouvrirGarderobe = ouvrirGarderobe;
addEventListener('apparence', (e) => {
  toast('Personnage enregistré');
  if (!E.moi) { const c = $('.defile-persos .perso.centre'); if (c) c.innerHTML = perso('moi', e.detail); return; }
  E.moi.apparence = e.detail;
  $$('.avatar-moi').forEach(el => { el.outerHTML = avatarHTML(E.moi, 'avatar-moi'); });
  const z = $('#reactions'); if (z) z.dataset.v = '';
  if (E.vue) majReactions();
});

function connecterSocket() {
  E.socket?.disconnect();
  const s = io({ transports: ['websocket', 'polling'] });
  E.socket = s;
  s.on('etat', (v) => { E.vue = v; E.decalage = v.partie.maintenant - Date.now(); majPartie(); });
  s.on('etat-public', (v) => { E.publique = v; E.decalage = v.maintenant - Date.now(); majObs(); });
  s.on('annonce', surAnnonce);
  s.on('animation', surAnimation);
  s.on('reaction', (r) => jouerReaction(r));
  s.on('progression', surProgression);
  s.on('voix:parle', ({ id, actif }) => { actif ? E.parlent.add(id) : E.parlent.delete(id); majParole(id); });
  s.on('expulse', () => { toast("L'hôte t'a retiré de la partie.", true); quitterPartieLocale(); aller('/'); });
  s.on('connect', async () => {
    if (E.code && E.mode !== 'obs') {
      const r = await emettre('rejoindre', { code: E.code, prive: E.mode === 'prive' });
      if (!r.ok) return;
      if (E.vocal?.actif) { E.vocal.actif = false; E.vocal.rejoindre().catch(() => {}); }
    }
  });
  return s;
}
// Téléphone revenu au premier plan, réseau retrouvé, page restaurée depuis le cache : on se reconnecte tout de suite
// (sans attendre le prochain essai automatique), le serveur renvoie alors l'état complet de la partie.
const relancerSocket = () => { if (E.socket && !E.socket.connected && document.visibilityState !== 'hidden') E.socket.connect(); };
document.addEventListener('visibilitychange', relancerSocket);
addEventListener('online', relancerSocket);
addEventListener('pageshow', (e) => { if (e.persisted) relancerSocket(); });

async function route() {
  fermerPopover();
  const p = location.pathname;
  const params = new URLSearchParams(location.search);
  if (params.get('erreur')) {
    const err = params.get('erreur');
    toast({ 'discord-non-configure': "La connexion Discord n'est pas encore configurée sur ce serveur.", 'google-non-configure': "La connexion Google n'est pas encore configurée sur ce serveur.",
      google: 'La connexion avec Google a échoué. Réessaie.' }[err] || 'La connexion avec Discord a échoué. Réessaie.', true);
    history.replaceState({}, '', p);
  }
  let m;
  if ((m = p.match(/^\/obs\/([A-Z0-9]+)/i))) return pageObs(m[1].toUpperCase(), params);
  if ((m = p.match(/^\/obs-perso\/([\w.-]+)/))) return pageObs(null, params, m[1]);
  if ((m = p.match(/^\/prive\/([A-Z0-9]+)/i))) return pagePrive(m[1].toUpperCase(), params.get('t'));
  if (!document.querySelector('#fond .decor')) $('#fond').innerHTML = art.scene();
  // Hors d'une partie, on recharge le compte (niveau, stats) à chaque page : ça sert aussi de signal de présence.
  if (!E.moi || !/^\/(partie|join)\//.test(p)) await chargerMoi().catch(() => {});
  if (E.moi && !E.socket) connecterSocket();
  if ((m = p.match(/^\/join\/([A-Z0-9]+)/i))) return E.moi ? rejoindreParLien(m[1].toUpperCase()) : pageAccueil({ lien: m[1].toUpperCase() });
  if ((m = p.match(/^\/partie\/([A-Z0-9]+)/i))) return E.moi ? entrerPartie(m[1].toUpperCase()) : pageAccueil({ code: m[1].toUpperCase() });
  if (E.code && !p.startsWith('/partie')) quitterPartieLocale(true);
  if (p === '/classement') return pageClassement();
  if ((m = p.match(/^\/profil(?:\/([A-Za-z0-9_-]+))?\/?$/))) return m[1] ? pageProfil(m[1]) : E.moi ? pageProfil(E.moi.id) : pageAccueil({});
  // Partie en cours (onglet fermé, téléphone redémarré…) : à l'ouverture du site, retour direct à sa place
  const premiere = !E.routeVue; E.routeVue = true;
  if (premiere && p === '/' && E.moi && E.partieEnCours?.enJeu) return aller('/partie/' + E.partieEnCours.code, true);
  return E.moi ? pageLobby() : pageAccueil({});
}

// ================= Petits éléments : niveau, logo Discord, temps =================
const badgeNiveau = (n, cls = '') => n ? `<b class="niv ${cls}" title="Niveau ${n}">${n}</b>` : '';
const estDiscord = (j) => j?.fournisseur === 'discord' || !!j?.discord;
const marqueDiscord = (j) => estDiscord(j) ? `<i class="marque-discord" title="Connecté avec Discord">${logoDiscord()}</i>` : '';
const pourcent = (a, b) => b ? Math.round(100 * a / b) : 0;
function barreXp(st, cls = '') {
  const p = Math.max(3, pourcent(st?.xpNiveau || 0, st?.xpSuivant || 60));
  return `<div class="barre-xp ${cls}" title="${st?.xpNiveau || 0} / ${st?.xpSuivant || 60} XP"><i style="width:${p}%"></i></div>`;
}
function depuis(t) {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000));
  if (s < 60) return "à l'instant";
  const m = Math.round(s / 60); if (m < 60) return `il y a ${m} min`;
  const hh = Math.round(m / 60); if (hh < 24) return `il y a ${hh} h`;
  const j = Math.round(hh / 24); return j === 1 ? 'hier' : `il y a ${j} jours`;
}
const NOMS_CAMPS = { village: 'Village', loups: 'Loups-Garous', amoureux: 'Amoureux' };
const masquerEmail = (e) => e.replace(/^(.)[^@]*(@.*)$/, '$1•••$2');
const succesDef = (cle) => (E.succes || []).find(s => s.cle === cle) || { nom: cle, description: '', icone: 'trophee' };
const icoSucces = (s) => art.sigil(s.icone) || art.icone(s.icone) || art.icone('trophee');

// ================= Connexion : Discord, Google, e-mail, invité =================
function blocConnexion({ resume = null, invite = true, titre = 'Entrer au village' } = {}) {
  return `<div class="carte-connexion verre">
    <h2>${h(titre)}</h2>
    <p class="sous-connexion">${invite ? 'Un compte garde ton niveau, tes succès et tes statistiques.' : 'Ta progression actuelle sera gardée sur ton nouveau compte.'}</p>
    <div class="boutons-auth">
      ${E.discordDispo ? `<button type="button" class="btn discord plein" data-auth="discord">${logoDiscord('', true)} Continuer avec Discord</button>` : ''}
      ${E.googleDispo ? `<button type="button" class="btn google plein" data-auth="google">${logoGoogle()} Continuer avec Google</button>` : ''}
      <div class="duo-auth"><button type="button" class="btn braise" data-auth="inscription">S'inscrire</button><button type="button" class="btn clair" data-auth="connexion">Se connecter</button></div>
    </div>
    <form class="form-email" id="f-email" hidden novalidate>
      <div class="segment onglets-email"><button type="button" data-m="inscription" class="actif">Créer un compte</button><button type="button" data-m="connexion">J'ai déjà un compte</button></div>
      <label class="champ" data-seul="inscription"><span>Pseudo</span><input type="text" name="pseudo" maxlength="20" placeholder="Ton nom au village" autocomplete="nickname"></label>
      <label class="champ"><span>Adresse e-mail</span><input type="email" name="email" maxlength="250" placeholder="nom@exemple.fr" autocomplete="email"></label>
      <label class="champ"><span>Mot de passe</span><input type="password" name="mdp" maxlength="200" placeholder="8 caractères minimum" autocomplete="new-password"></label>
      <p class="erreur-form" hidden></p>
      <button class="btn braise plein" type="submit">Créer mon compte</button>
    </form>
    ${invite ? `<div class="ou">ou</div>
    <form id="f-invite" class="form-invite">
      <label class="champ"><span>Jouer en invité, sans compte</span>
        <div class="ligne-invite"><input type="text" id="pseudo" maxlength="20" placeholder="Ton pseudo" autocomplete="nickname" required>
        <button class="btn braise" type="submit">${resume ? 'Rejoindre' : 'Jouer'}</button></div></label>
    </form>` : ''}
  </div>`;
}
const ICONE_PERSO = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8.6 3h6.8l.4 1.2c.3.9 1.2 1.5 2.2 1.5h.3l3.3 2.6-2.3 3.4-1.8-1.1V21H6.5V10.6l-1.8 1.1-2.3-3.4 3.3-2.6H6c1 0 1.9-.6 2.2-1.5L8.6 3Zm1.5 2c-.6 1.5-2 2.6-3.6 2.7l-1.4 1.1.6.9 2.8-1.7V19h7V8l2.8 1.7.6-.9-1.4-1.1c-1.6-.1-3-1.2-3.6-2.7h-3.8Z"/></svg>';
const ICONE_EMAIL = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2.4V17h16V7.4l-7.4 5.2a1 1 0 0 1-1.2 0L4 7.4ZM5.8 7l6.2 4.4L18.2 7H5.8Z"/></svg>';

/** Branche les boutons d'un bloc de connexion. `apres` est appelé une fois connecté. */
function brancherConnexion(racine, apres) {
  const form = $('#f-email', racine);
  let mode = 'inscription';
  const majMode = () => {
    $$('[data-m]', form).forEach(b => b.classList.toggle('actif', b.dataset.m === mode));
    $$('[data-seul]', form).forEach(el => el.hidden = el.dataset.seul !== mode);
    $('[name=mdp]', form).autocomplete = mode === 'connexion' ? 'current-password' : 'new-password';
    $('button[type=submit]', form).textContent = mode === 'connexion' ? 'Se connecter' : 'Créer mon compte';
    $('.erreur-form', form).hidden = true;
  };
  racine.addEventListener('click', (e) => {
    const b = e.target.closest('[data-auth]'); if (!b) return;
    const suite = encodeURIComponent(location.pathname);
    if (b.dataset.auth === 'discord') location.href = '/auth/discord?suite=' + suite;
    if (b.dataset.auth === 'google') location.href = '/auth/google?suite=' + suite;
    if (b.dataset.auth === 'inscription' || b.dataset.auth === 'connexion') {
      const meme = !form.hidden && mode === b.dataset.auth;
      mode = b.dataset.auth; majMode();
      form.hidden = meme;
      $$('[data-auth="inscription"], [data-auth="connexion"]', racine).forEach(x => { const actif = form.hidden ? x.dataset.auth === 'inscription' : x === b; x.classList.toggle('braise', actif); x.classList.toggle('clair', !actif); });
      if (!form.hidden) { const p = $('[name=pseudo]', form); if (!p.value) p.value = E.moi?.nom || $('#pseudo', racine)?.value || ''; (mode === 'inscription' && !p.value ? p : $('[name=email]', form)).focus(); }
    }
  });
  form.addEventListener('click', (e) => { const m = e.target.closest('[data-m]')?.dataset.m; if (m) { mode = m; majMode(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const err = $('.erreur-form', form);
    const montrer = (t) => { err.textContent = t; err.hidden = false; };
    if (mode === 'inscription' && String(d.pseudo).trim().length < 2) return montrer('Choisis un pseudo (2 caractères minimum).');
    if (!/^\S+@\S+\.\S+$/.test(String(d.email).trim())) return montrer('Entre une adresse e-mail valide.');
    if (mode === 'inscription' && String(d.mdp).length < 8) return montrer('Ton mot de passe doit faire au moins 8 caractères.');
    const bouton = $('button[type=submit]', form); bouton.disabled = true;
    try {
      const r = await api(mode === 'inscription' ? '/api/inscription' : '/api/connexion', mode === 'inscription' ? d : { email: d.email, mdp: d.mdp });
      E.moi = r.utilisateur; await chargerMoi().catch(() => {}); connecterSocket();
      toast(mode === 'inscription' ? `Bienvenue au village, ${E.moi.nom} !` : `Bon retour, ${E.moi.nom} !`);
      apres();
    } catch (x) { montrer(x.message); } finally { bouton.disabled = false; }
  });
  majMode();
  $('#f-invite', racine)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pseudo = $('#pseudo', racine).value.trim();
    try {
      const r = await api('/api/invite', { pseudo, apparence: apparenceLocale() || undefined });
      garder('dernier', { pseudo }); oublierApparenceLocale();
      E.moi = r.utilisateur; await chargerMoi().catch(() => {}); connecterSocket(); apres();
    } catch (err) { toast(err.message, true); }
  });
  if ($('#pseudo', racine)) $('#pseudo', racine).value = memo('dernier', { pseudo: '' }).pseudo || '';
}

function modaleCompte() {
  const f = document.createElement('div'); f.className = 'modale-fond';
  f.innerHTML = `<div class="modale modale-compte">${blocConnexion({ invite: false, titre: 'Créer mon compte' })}</div>`;
  document.body.append(f);
  f.addEventListener('click', (e) => { if (e.target === f) f.remove(); });
  brancherConnexion(f, () => { f.remove(); route(); });
  $('[data-auth=email]', f).click();
}

// ================= Accueil (non connecté) =================
async function pageAccueil({ lien, code }) {
  document.body.className = 'nuit';
  let resume = null;
  try {
    if (lien) resume = (await api('/api/invitation/' + lien)).resume;
    else if (code) resume = (await api('/api/partie/' + code)).resume;
  } catch (e) { if (lien || code) toast(e.message, true); }
  app.innerHTML = `<div class="voile"></div><section class="ecran accueil"><div class="accueil-grille">
    <div class="accueil-heros">
      ${art.logo('geant')}
      <p class="accroche">Loups-Garous en ligne, en vocal, entre amis ou avec la communauté.</p>
      <div class="defile-persos">${['Ambre', 'Basile', 'Céleste', 'Dorian', 'Elise'].map((n, i) => `<div class="perso ${i === 2 ? 'exp-coucou centre' : ''}">${i === 2 && apparenceLocale() ? perso('moi', apparenceLocale()) : perso('accueil-' + n)}</div>`).join('')}</div>
      <div class="pouls-village verre fonce" id="pouls"><span><i class="point-vert"></i><b id="a-ligne">–</b> <span id="a-ligne-t">joueurs en ligne</span></span><span><b id="a-cours">–</b> <span id="a-cours-t">parties en cours</span></span><span class="tetes-pouls" id="a-tetes"></span></div>
    </div>
    <div class="accueil-connexion">
      ${resume ? `<div class="invitation-bandeau verre">${avatarHTML({ id: resume.idHote || resume.hote })}
        <div><div class="petit">Tu es invité à rejoindre</div><div class="titre" style="font-size:22px">${h(resume.nom)}</div>
        <div class="petit">${resume.joueurs}/${resume.max} joueurs${resume.vocal ? ' · vocal' : ''}</div></div></div>` : ''}
      ${blocConnexion({ resume })}
    </div>
  </div></section>`;
  brancherConnexion(app, () => route());
  api('/api/communaute').then(r => {
    if (!$('#pouls')) return;
    $('#a-ligne').textContent = r.nbEnLigne; $('#a-cours').textContent = r.enCours;
    $('#a-ligne-t').textContent = r.nbEnLigne > 1 ? 'joueurs en ligne' : 'joueur en ligne'; $('#a-cours-t').textContent = r.enCours > 1 ? 'parties en cours' : 'partie en cours';
    $('#a-tetes').innerHTML = r.enLigne.slice(0, 6).map(u => `<span class="avatar" title="${h(u.nom)}">${tete(u.id, u.apparence)}</span>`).join('');
  }).catch(() => {});
}

// ================= En-tête (connecté) =================
function entete() {
  const u = E.moi; const st = E.stats || {};
  return `<header class="entete">
    <a href="/" data-lien class="lien-logo">${art.logo()}</a>
    <nav class="nav-entete">
      <a href="/" data-lien class="btn mini clair ${location.pathname === '/' ? 'actif' : ''}">Accueil</a>
      <a href="/classement" data-lien class="btn mini clair ${location.pathname === '/classement' ? 'actif' : ''}">${art.icone('trophee')} Classement</a>
    </nav>
    <div class="moi-entete">
      <a href="/profil/${encodeURIComponent(u.id)}" data-lien class="profil-chip verre fonce" id="b-profil" title="Voir mon profil">
        <span class="avatar">${tete(u.id, u.apparence)}</span>
        <span class="infos"><span class="nom">${h(u.nom)}${marqueDiscord(u)}</span>
          <span class="ligne-niv">${badgeNiveau(st.niveau || 1)}${barreXp(st, 'mini')}</span></span>
      </a>
      <button class="btn mini clair" id="b-perso" type="button" title="Changer l'apparence de mon personnage">${ICONE_PERSO}<span class="lbl">Mon personnage</span></button>
      <button class="btn-ico" id="b-reglages" type="button" title="Réglages">${art.icone('roue')}</button>
    </div></header>`;
}
function brancherEntete() {
  $('#b-reglages')?.addEventListener('click', () => modaleReglages());
  $('#b-perso')?.addEventListener('click', () => ouvrirGarderobe());
}

// ================= Accueil (connecté) =================
// Partie en cours dont on fait encore partie : un bandeau pour y retourner
function bandeauReprise() {
  const pc = E.partieEnCours; if (!pc) return '';
  return `<div class="bandeau-invite verre fonce"><span>${art.icone('feu')}<span><b>Partie en cours</b> · ${h(pc.nom)}</span></span>
    <span class="actions-bandeau"><a class="btn mini braise" href="/partie/${h(pc.code)}" data-lien id="b-reprendre">Reprendre</a></span></div>`;
}
let minuterieLobby = null;
async function pageLobby() {
  document.body.className = 'nuit';
  clearInterval(minuterieLobby);
  const filtre = memo('filtre', { v: 'toutes' }).v;
  const u = E.moi, st = E.stats || { parties: 0, victoires: 0, niveau: 1, xpNiveau: 0, xpSuivant: 60 };
  const heure = new Date().getHours();
  const salut = heure >= 18 || heure < 5 ? 'Bonsoir' : 'Bonjour';
  // Prochain succès à débloquer : un petit objectif pour la prochaine partie
  const prochain = (E.succes || []).find(s => !(E.mesSucces || []).includes(s.cle));
  app.innerHTML = `<div class="voile"></div><section class="ecran">${entete()}
  <div id="bandeau-reprise">${bandeauReprise()}</div>
  ${u.fournisseur === 'invite' ? `<div class="bandeau-invite verre fonce"><span>${art.icone('cadenas')}<span><b>Tu joues en invité.</b> Crée un compte pour garder ton niveau et tes succès sur tous tes appareils.</span></span>
    <span class="actions-bandeau">${E.discordDispo ? `<a class="btn mini discord" href="/auth/discord?suite=/">${logoDiscord('', true)} Discord</a>` : ''}${E.googleDispo ? `<a class="btn mini google" href="/auth/google?suite=/">${logoGoogle()} Google</a>` : ''}<button class="btn mini clair" id="b-compte">${ICONE_EMAIL} E-mail</button></span></div>` : ''}
  <div class="lobby">
    <div class="colonne">
      <div class="carte-moi verre">
        <div class="perso-moi">${perso(u.id, u.apparence)}</div>
        <div class="infos-moi">
          <div class="petit">${salut},</div>
          <div class="nom-moi">${h(u.nom)}${marqueDiscord(u)}</div>
          <div class="ligne-niv grand">${badgeNiveau(st.niveau, 'grand')}<div class="xp-texte"><b>Niveau ${st.niveau}</b><small>${st.xpNiveau} / ${st.xpSuivant} XP</small></div></div>
          ${barreXp(st)}
          <div class="chiffres-moi"><span><b>${st.parties}</b> parties</span><span><b>${st.victoires}</b> victoires</span></div>
        </div>
        ${prochain ? `<div class="objectif">${icoSucces(prochain)}<span><small>Prochain succès</small><b>${h(prochain.nom)}</b> · ${h(prochain.description)}</span></div>` : ''}
      </div>
      <form class="panneau verre bloc-jouer" id="f-creer">
        <h2>Jouer</h2>
        <div class="choix-type">
          <label><input type="radio" name="type" value="publique" checked><span><b>Partie publique</b><small>Visible par tout le monde</small></span></label>
          <label><input type="radio" name="type" value="privee"><span><b>Partie privée</b><small>Seulement avec ton lien</small></span></label>
        </div>
        <button class="btn braise plein grand" type="submit">${art.icone('feu')} Créer la partie</button>
        <div class="ou petit-ou">ou rejoindre avec un code</div>
        <div class="ligne-code" id="f-code"><input type="text" id="code" maxlength="8" placeholder="CODE" autocomplete="off" aria-label="Code de la partie"><button class="btn" type="button" id="b-code" title="Rejoindre">${art.icone('fleche', 'droite')}</button></div>
      </form>
    </div>
    <div class="panneau verre parties-publiques">
      <div class="titre-bloc"><h2>Parties publiques</h2><div class="stats-village"><span class="stat"><i class="point-vert"></i><b id="n-ligne">–</b> en ligne</span><span class="stat"><b id="n-cours">–</b> en cours</span></div></div>
      <div class="filtres segment" id="filtres">${[['toutes', 'Toutes'], ['ouvertes', 'Places libres'], ['vocal', 'Vocales'], ['texte', 'Textuelles']].map(([k, t]) => `<button type="button" data-f="${k}" class="${filtre === k ? 'actif' : ''}">${t}</button>`).join('')}</div>
      <ul class="registre" id="registre"><li class="vide" style="display:block">Chargement…</li></ul>
    </div>
    <div class="colonne communaute">
      <div class="panneau verre bloc-commu"><h3><i class="point-vert"></i> En ligne maintenant</h3><div class="tetes-en-ligne" id="c-ligne"><span class="petit">…</span></div></div>
      <div class="panneau verre bloc-commu"><h3>${art.icone('trophee')} Top de la semaine</h3><ol class="top5" id="c-top"></ol>
        <a href="/classement" data-lien class="lien-discret">Voir tout le classement ${art.icone('fleche', 'droite')}</a></div>
      <div class="panneau verre bloc-commu"><h3>${art.icone('trophee2')} Derniers succès</h3><ul class="succes-recents" id="c-succes"></ul></div>
    </div>
  </div></section>`;
  brancherEntete();
  $('#b-compte')?.addEventListener('click', () => modaleCompte());
  $('#f-creer').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.submitter?.id === 'b-code') return;
    const f = new FormData(e.target);
    const reglages = { nom: 'Partie de ' + E.moi.nom, vocal: true, publique: f.get('type') === 'publique', modeStreamer: !!E.prefs.streamer, admission: 'auto', maxJoueurs: 12 };
    const r = await faire('creer', { reglages });
    if (r.ok) aller('/partie/' + r.code);
  });
  const rejoindreCode = () => { const c = $('#code').value.trim().toUpperCase(); if (c) aller('/partie/' + c); };
  $('#b-code').addEventListener('click', rejoindreCode);
  $('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rejoindreCode(); } });
  $('#filtres').addEventListener('click', (e) => { const f = e.target.dataset.f; if (!f) return; garder('filtre', { v: f }); $$('#filtres button').forEach(b => b.classList.toggle('actif', b.dataset.f === f)); rafraichir(); });
  let tour = 0;
  const rafraichir = async () => {
    if (!$('#registre')) return clearInterval(minuterieLobby);
    try {
      const r = await api('/api/parties');
      if (JSON.stringify(r.partieEnCours || null) !== JSON.stringify(E.partieEnCours || null)) { E.partieEnCours = r.partieEnCours || null; $('#bandeau-reprise').innerHTML = bandeauReprise(); }
      $('#n-ligne').textContent = r.enLigne; $('#n-cours').textContent = r.enCours;
      const f = memo('filtre', { v: 'toutes' }).v;
      const liste = r.parties.filter(p => f === 'vocal' ? p.vocal : f === 'texte' ? !p.vocal : f === 'ouvertes' ? p.phase === 'lobby' && p.joueurs < p.max : true)
        .sort((a, b) => (a.phase === 'lobby' ? 0 : 1) - (b.phase === 'lobby' ? 0 : 1) || (b.joueurs - a.joueurs));
      $('#registre').innerHTML = liste.length ? liste.map(p => {
        const libres = p.max - p.joueurs; const ouverte = p.phase === 'lobby' && libres > 0;
        return `<li class="${ouverte ? '' : 'pleine'}">${avatarHTML({ id: p.idHote || p.hote, apparence: p.apparenceHote })}
        <div><div class="nom-partie">${h(p.nom)}</div><div class="etiquettes">
          <span class="etiquette ${ouverte ? 'libre' : ''}">${art.icone('gens')} ${p.joueurs}/${p.max}${ouverte ? ` · ${libres} place${libres > 1 ? 's' : ''} libre${libres > 1 ? 's' : ''}` : ''}</span>
          <span class="etiquette">${art.icone(p.vocal ? 'micro' : 'bulle')} ${p.vocal ? 'Vocal' : 'Texte'}</span>
          ${p.phase !== 'lobby' ? '<span class="etiquette">En cours</span>' : ''}
          ${p.protegee ? `<span class="etiquette">${art.icone('cadenas')} Mot de passe</span>` : ''}
          ${p.streamer ? `<span class="etiquette">${art.icone('ecran')} Stream</span>` : ''}
          ${p.admission === 'manuelle' ? '<span class="etiquette">Sur validation</span>' : ''}
        </div></div>
        <a class="btn mini ${ouverte ? 'braise' : ''}" href="/partie/${p.code}" data-lien>${p.phase === 'lobby' ? 'Rejoindre' : 'Regarder'}</a></li>`; }).join('')
        : `<li class="vide" style="display:block">${art.icone('feu')}<br>Aucune partie publique pour l'instant.<br>Crée la première de la soirée : les joueurs en ligne la verront ici.</li>`;
    } catch {}
    if (tour++ % 3 === 0) majCommunaute();
  };
  rafraichir(); minuterieLobby = setInterval(rafraichir, 5000);
}

async function majCommunaute() {
  const r = await api('/api/communaute').catch(() => null);
  if (!r || !$('#c-ligne')) return;
  $('#c-ligne').innerHTML = r.enLigne.length ? r.enLigne.map(u => `<a href="/profil/${encodeURIComponent(u.id)}" data-lien class="tete-ligne" title="${h(u.nom)} · niveau ${u.niveau}">
      <span class="avatar">${tete(u.id, u.apparence)}</span>${badgeNiveau(u.niveau, 'coin')}<span class="n">${h(u.nom)}</span></a>`).join('')
    : '<span class="petit">Personne pour le moment.</span>';
  $('#c-top').innerHTML = r.semaine.length ? r.semaine.map((u, i) => `<li><span class="rang r${i + 1}">${i + 1}</span>
      <a href="/profil/${encodeURIComponent(u.id)}" data-lien class="qui"><span class="avatar">${tete(u.id, u.apparence)}</span><span class="n">${h(u.nom)}</span>${marqueDiscord(u)}</a>
      <span class="xp">${u.xp} XP</span></li>`).join('')
    : '<li class="petit vide-top">Personne n\'a encore joué cette semaine. La première place t\'attend.</li>';
  $('#c-succes').innerHTML = r.succes.length ? r.succes.map(s => { const d = succesDef(s.cle); return `<li>${icoSucces(d)}<span>
      <a href="/profil/${encodeURIComponent(s.id)}" data-lien>${h(s.nom)}</a> a débloqué <b>${h(d.nom)}</b><small>${depuis(s.obtenu_le)}</small></span></li>`; }).join('')
    : '<li class="petit">Les succès débloqués par les joueurs apparaîtront ici.</li>';
}

// ================= Classement =================
async function pageClassement() {
  document.body.className = 'nuit';
  const periode = memo('periode', { v: 'semaine' }).v;
  const r = await api('/api/classement' + (periode === 'semaine' ? '?periode=semaine' : '')).catch(() => ({ classement: [] }));
  const l = r.classement;
  const podium = l.slice(0, 3);
  const ordre = [1, 0, 2].filter(i => podium[i]);
  app.innerHTML = `<div class="voile"></div><section class="ecran">${entete()}<div class="page-classement">
    <div class="titre-bloc"><div><h2>Classement du village</h2><p class="petit">Classé par expérience gagnée : 10 XP par partie, +20 pour une victoire, +5 si tu survis.</p></div>
      <div class="segment" id="periode"><button data-p="semaine" class="${periode === 'semaine' ? 'actif' : ''}">Cette semaine</button><button data-p="toujours" class="${periode === 'toujours' ? 'actif' : ''}">Depuis toujours</button></div></div>
    ${l.length ? `<div class="podium">${ordre.map(i => { const u = podium[i]; return `<a href="/profil/${encodeURIComponent(u.id)}" data-lien class="marche m${i + 1}">
        <div class="perso">${perso(u.id, u.apparence)}</div>
        <div class="socle verre"><span class="rang r${i + 1}">${i + 1}</span><b class="n">${h(u.nom)}${marqueDiscord(u)}</b>
        <span class="petit">${badgeNiveau(u.niveau)} ${u.xp} XP · ${u.victoires} victoire${u.victoires > 1 ? 's' : ''}</span></div></a>`; }).join('')}</div>` : ''}
    <div class="panneau verre">
    <ul class="registre classement">${l.slice(3).map((u, i) => `<li>
      <span class="rang">${i + 4}</span>
      <a href="/profil/${encodeURIComponent(u.id)}" data-lien class="qui"><span class="avatar">${tete(u.id, u.apparence)}</span>
        <span><span class="nom-partie">${h(u.nom)}${marqueDiscord(u)}</span><span class="petit">${u.parties} partie${u.parties > 1 ? 's' : ''} · ${pourcent(u.victoires, u.parties)} % de victoires</span></span></a>
      ${badgeNiveau(u.niveau)}<b class="xp">${u.xp} XP</b></li>`).join('')
      || `<li class="vide" style="display:block">${l.length ? 'Le podium est au complet. Joue pour y entrer !' : (periode === 'semaine' ? 'Aucune partie terminée cette semaine.' : 'Aucune partie terminée pour le moment.')}</li>`}</ul>
    </div></div></section>`;
  brancherEntete();
  $('#periode').addEventListener('click', (e) => { const p = e.target.dataset.p; if (p) { garder('periode', { v: p }); pageClassement(); } });
}

// ================= Profil =================
function htmlProfil(d, compact = false) {
  const { utilisateur: u, stats: st } = d;
  const moi = E.moi?.id === u.id;
  const obtenus = d.succes.filter(s => s.obtenu_le).length;
  const prefere = [...st.parRole].sort((a, b) => b.parties - a.parties)[0];
  const camps = ['village', 'loups'].map(c => ({ c, ...(st.parCamp.find(x => x.camp === c) || { parties: 0, victoires: 0 }) }));
  const date = u.cree_le > 1e12 ? new Date(u.cree_le).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
  return `<div class="profil ${compact ? 'compact' : ''}">
    <div class="profil-tete verre">
      <div class="perso-profil">${perso(u.id, u.apparence)}</div>
      <div class="identite">
        <div class="nom-profil">${h(u.nom)}${d.enLigne ? '<i class="point-vert" title="En ligne"></i>' : ''}</div>
        ${u.discord ? `<div class="id-discord">${logoDiscord()} <span>@${h(u.discord)}</span></div>` : ''}
        <div class="ligne-niv grand">${badgeNiveau(st.niveau, 'grand')}<div class="xp-texte"><b>Niveau ${st.niveau}</b><small>${st.xpNiveau} / ${st.xpSuivant} XP vers le niveau ${st.niveau + 1}</small></div></div>
        ${barreXp(st)}
        <div class="petit">${date ? `Au village depuis ${h(date)} · ` : ''}${st.xp} XP au total</div>
        ${moi && !compact ? `<div class="actions-profil"><button class="btn mini clair" id="b-perso-profil">${ICONE_PERSO} Mon personnage</button>
          ${u.fournisseur !== 'discord' ? '<button class="btn mini clair" id="b-pseudo">Changer de pseudo</button>' : ''}</div>` : ''}
      </div>
      ${obtenus ? `<div class="medailles"><small>Derniers succès</small><div>${d.succes.filter(s => s.obtenu_le).sort((a, b) => b.obtenu_le - a.obtenu_le).slice(0, 4)
        .map(s => `<span class="medaille" title="${h(s.nom)} : ${h(s.description)}">${icoSucces(s)}</span>`).join('')}</div></div>` : ''}
    </div>
    <div class="profil-grille">
      <div class="panneau verre">
        <h3>Statistiques</h3>
        <div class="tuiles-stats">
          <div><b>${st.parties}</b><span>parties</span></div><div><b>${st.victoires}</b><span>victoires</span></div>
          <div><b>${pourcent(st.victoires, st.parties)} %</b><span>de victoires</span></div><div><b>${st.survies}</b><span>survies</span></div>
        </div>
        <div class="camps">${camps.map(x => `<div class="camp camp-${x.c}"><span><span class="mini-carte camp-carte">${art.carteRole(x.c === 'loups' ? 'loup' : 'villageois', '', null, true)}</span> ${NOMS_CAMPS[x.c]}</span>
          <div class="jauge"><i style="width:${pourcent(x.victoires, x.parties)}%"></i></div><small>${x.parties ? `${pourcent(x.victoires, x.parties)} % de victoires sur ${x.parties} partie${x.parties > 1 ? 's' : ''}` : 'Pas encore joué'}</small></div>`).join('')}</div>
        ${prefere ? `<div class="role-prefere"><span class="ico-role carte-ico"><span class="mini-carte">${art.carteRole(prefere.role, '', null, true)}</span></span><span><small>Rôle le plus joué</small><b>${h(E.roles[prefere.role]?.nom || prefere.role)}</b> · ${prefere.parties} fois</span></div>` : ''}
      </div>
      <div class="panneau verre">
        <h3>Succès <span class="compte-succes">${obtenus} / ${d.succes.length}</span></h3>
        <div class="grille-succes">${[...d.succes.filter(s => !s.obtenu_le), ...d.succes.filter(s => s.obtenu_le).sort((a, b) => b.obtenu_le - a.obtenu_le)].map(s => `<div class="succes ${s.obtenu_le ? 'obtenu' : 'verrou'}" title="${h(s.description)}${s.obtenu_le ? ' · débloqué ' + depuis(s.obtenu_le) : ''}">
          <span class="ico-succes">${s.obtenu_le ? icoSucces(s) : art.icone('cadenas')}</span><b>${h(s.nom)}</b><small>${h(s.description)}</small></div>`).join('')}</div>
      </div>
      <div class="panneau verre">
        <h3>Dernières parties</h3>
        <ul class="dernieres">${d.parties.map(p => `<li class="${p.gagne ? 'gagne' : 'perdu'}"><span class="ico-role carte-ico"><span class="mini-carte">${art.carteRole(p.role, '', null, true)}</span></span>
          <span><b>${h(E.roles[p.role]?.nom || p.role)}</b><small>${p.joueurs} joueurs · ${depuis(p.fini_le)}${p.survivant ? ' · a survécu' : ''}</small></span>
          <span class="resultat-p">${p.gagne ? 'Victoire' : 'Défaite'}<small>+${p.xp} XP</small></span></li>`).join('') || '<li class="vide" style="display:block">Aucune partie terminée pour le moment.</li>'}</ul>
      </div>
    </div>
  </div>`;
}

async function pageProfil(id) {
  document.body.className = 'nuit';
  let d;
  try { d = await api('/api/profil/' + encodeURIComponent(id)); }
  catch (e) { toast(e.message, true); return aller('/', true); }
  app.innerHTML = `<div class="voile"></div><section class="ecran">${E.moi ? entete() : `<header class="entete"><a href="/" data-lien class="lien-logo">${art.logo()}</a></header>`}${htmlProfil(d)}</section>`;
  brancherEntete();
  $('#b-perso-profil')?.addEventListener('click', () => window.ouvrirGarderobe?.());
  $('#b-pseudo')?.addEventListener('click', changerPseudo);
}

async function modaleProfil(id) {
  const d = await api('/api/profil/' + encodeURIComponent(id)).catch(e => { toast(e.message, true); return null; });
  if (!d) return;
  const f = document.createElement('div'); f.className = 'modale-fond';
  f.innerHTML = `<div class="modale modale-profil verre">${htmlProfil(d, true)}<div class="actions"><button class="btn" data-a="ok">Fermer</button></div></div>`;
  document.body.append(f);
  f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-a=ok]')) f.remove(); if (e.target.closest('a[data-lien]')) f.remove(); });
}

async function changerPseudo() {
  const p = await demander('Changer de pseudo', 'Nouveau pseudo', 'text', E.moi.nom);
  if (p === null) return;
  try {
    const r = await api('/api/pseudo', { pseudo: p });
    E.moi = r.utilisateur; toast('Pseudo modifié.'); connecterSocket(); route();
  } catch (e) { toast(e.message, true); }
}

// Fin de partie : XP gagnée, niveau, succès débloqués
function surProgression(pr) {
  E.stats = { ...(E.stats || {}), xp: pr.xp, niveau: pr.niveau, xpNiveau: pr.xpNiveau, xpSuivant: pr.xpSuivant };
  E.mesSucces = [...new Set([...(E.mesSucces || []), ...pr.succes.map(s => s.cle)])];
  const html = `<div class="progression-fin">
    <div class="ligne-gain"><span class="gain-xp">+${pr.gain} XP</span>${badgeNiveau(pr.niveau)}${barreXp(pr)}<small>${pr.xpNiveau} / ${pr.xpSuivant}</small></div>
    ${pr.monte ? `<div class="monte-niveau">Niveau ${pr.niveau} atteint !</div>` : ''}
    ${pr.succes.length ? `<div class="succes-fin-liste">${pr.succes.map(s => `<span class="succes-fin" title="${h(s.description)}">${icoSucces(s)}<b>${h(s.nom)}</b></span>`).join('')}</div>` : ''}
  </div>`;
  const placer = (essai = 0) => {
    const fin = $('.fin-ecran .fin');
    if (fin && !$('.progression-fin', fin)) { const sous = $('.sous', fin); sous ? sous.insertAdjacentHTML('afterend', html) : fin.insertAdjacentHTML('beforeend', html); return; }
    if (essai < 12) return setTimeout(() => placer(essai + 1), 500);
    toast(`+${pr.gain} XP${pr.monte ? ` · niveau ${pr.niveau} atteint !` : ''}`);
    for (const s of pr.succes) toast(`Succès débloqué : ${s.nom}`);
  };
  placer();
  if (pr.monte || pr.succes.length) sons.sonInterface?.('bascule');
}

// ================= Entrée dans une partie =================
async function rejoindreParLien(lien) {
  try { const r = await api('/api/invitation/' + lien); aller('/partie/' + r.code, true); }
  catch (e) { toast(e.message, true); aller('/', true); }
}

async function entrerPartie(code, motDePasse) {
  if (E.code === code && E.vue && $('.jeu')) return majPartie();
  if (!E.socket?.connected) await new Promise(r => { E.socket.once('connect', r); setTimeout(r, 3000); });
  const r = await emettre('rejoindre', { code, motDePasse });
  if (!r.ok) {
    if (r.erreur === 'MOT_DE_PASSE') {
      const mdp = await demander('Partie protégée', 'Mot de passe', 'password');
      if (mdp === null) return aller('/', true);
      if (motDePasse !== undefined) toast('Mot de passe incorrect.', true);
      return entrerPartie(code, mdp);
    }
    toast(r.erreur, true); return aller('/', true);
  }
  E.code = code; E.mode = 'jeu'; E.finFermee = false; E.dernierePhase = null;
  montrerJeu();
}

function quitterPartieLocale(prevenir = false) {
  if (prevenir && E.code) { E.socket?.emit('quitter', {}); E.partieEnCours = null; }
  E.vocal?.detruire(); E.vocal = null; E.code = null; E.vue = null; E.parlent.clear();
  sons.ambianceFeu(false);
}

function demander(titre, label, type = 'text', valeur = '') {
  return new Promise((res) => {
    const f = document.createElement('div'); f.className = 'modale-fond';
    f.innerHTML = `<form class="modale verre"><h2>${h(titre)}</h2><label class="champ"><span>${h(label)}</span><input type="${type}" value="${h(valeur)}" required></label>
      <div class="actions"><button type="button" class="btn clair" data-a="annuler">Annuler</button><button class="btn braise">Valider</button></div></form>`;
    document.body.append(f); $('input', f).focus();
    $('form', f).addEventListener('submit', (e) => { e.preventDefault(); const v = $('input', f).value; f.remove(); res(v); });
    $('[data-a=annuler]', f).addEventListener('click', () => { f.remove(); res(null); });
  });
}

// ================= Écran de jeu =================
const NOMS_PHASES = {
  lobby: ['Rassemblement', 'Le feu attend ses villageois'], distribution: ['Distribution', 'Chacun découvre son rôle'],
  aube: ['Aube', 'Le village découvre la nuit passée'], chasseur: ['Dernière balle', 'Le chasseur vise…'], election: ['Élection', 'Le village élit son maire'], succession: ['Succession', 'Le maire désigne son successeur'],
  debat: ['Jour', 'Débattez : qui sont les loups ?'], vote: ['Jour', 'Le village vote'], verdict: ['Verdict', 'Le village a tranché'], fin: ['Fin de partie', ''],
};
const estLoup = (r) => !!r && (E.roles?.[r]?.camp === 'loups' || r === 'loupblanc');
const ETAPES = { loupnoir: 'Le loup noir s\'attarde', flute: 'La flûte résonne dans la nuit', voleur: 'Le voleur rôde dans l\'ombre', cupidon: 'Cupidon décoche ses flèches', salvateur: 'Le salvateur veille', voyante: 'La voyante sonde les âmes', loups: 'Les loups chassent', corbeau: 'Le corbeau survole le village', sorciere: 'La sorcière prépare ses potions', enfant: 'L\'enfant sauvage choisit son modèle', renard: 'Le renard flaire la nuit', loupblanc: 'Le loup blanc rôde', gml: 'Le grand méchant loup a faim' };
const masque = () => E.prefs.streamer;
const enJeu = () => E.vue && !['lobby', 'fin'].includes(E.vue.partie.phase);

function montrerJeu() {
  app.innerHTML = `<div class="jeu">
    <div class="table" id="table"><div class="feu-centre">${art.feu()}</div></div>
    <div class="lucioles">${Array.from({ length: 12 }, (_, i) => `<i style="left:${5 + Math.random() * 90}%;top:${35 + Math.random() * 55}%;animation-delay:${(i * 0.6).toFixed(1)}s;animation-duration:${6 + Math.random() * 4}s"></i>`).join('')}</div>
    <div class="barre-haut"><a href="/" data-lien id="b-quitter" title="Quitter la partie" style="text-decoration:none">${art.logo()}</a>
      <div style="display:flex;gap:8px"><button class="btn-ico" id="b-reglages" title="Réglages">${art.icone('roue')}</button><a href="/" data-lien class="btn-ico sortie" id="b-sortir" title="Quitter la partie et revenir au lobby">${art.icone('porte')}</a></div></div>
    <div id="enseigne"></div><div class="sous-titre" id="sous-titre"></div>
    <div id="rassemblement"></div>
    <aside class="cote" id="cote"></aside>
    <div class="bas-gauche" id="bas-gauche"></div>
    <div id="consigne"></div>
  </div>`;
  $('#b-reglages').addEventListener('click', () => modaleReglages());
  for (const sel of ['#b-quitter', '#b-sortir']) $(sel).addEventListener('click', (e) => {
    if (enJeu() && E.vue.moi.statut === 'joueur' && E.vue.moi.vivant && !confirm('Quitter la partie en cours ? Tu seras éliminé.')) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  E.place?.detruire();
  E.place = new Place($('#table'), { surSol: deplacerMoi, moi: () => E.vue?.moi?.id, leger: sons.TELEPHONE });
  construireCote();
  sons.ambianceFeu(true);
  boucleTemps();
  if (E.vue) majPartie();
}

function majPartie() {
  if (E.mode === 'prive') return majPrive();
  if (!$('.jeu') || !E.vue) return;
  const { partie: p, moi } = E.vue;
  const cle = p.phase + (p.etape || '') + p.tour;
  if (E.debutPhase.cle !== cle) {
    E.debutPhase = { cle, t: Date.now() + E.decalage }; E.selection = null;
    for (const id of [...E.parlent]) if (id !== E.moi?.id) E.parlent.delete(id); // les salons vocaux changent à chaque phase
    if (p.phase === 'lobby') { E.finFermee = false; $('.ecran-noir.fin-ecran')?.remove(); }
  }
  sons.ambiance(p.phase === 'nuit' ? 'nuit' : 'jour');
  document.body.className = (p.phase === 'nuit' ? 'nuit' : p.phase === 'distribution' ? 'crepuscule' : 'jour') + ' en-jeu';
  $('.jeu').classList.toggle('avec-rassemblement', p.phase === 'lobby' && !!E.vue.moi.estHote);
  $('.jeu').classList.toggle('avec-resume', p.phase === 'lobby' && !E.vue.moi.estHote);
  majEnseigne(); majTable(); majRassemblement(); majCote(); majBasGauche(); majConsigne();
  // Les nouveaux messages apparaissent en bulle au-dessus de leur auteur
  const dernier = p.messages.at(-1)?.id || 0;
  if (E.dernierMsgVu !== undefined) for (const m of p.messages) if (m.id > E.dernierMsgVu && !m.systeme && !(masque() && m.canal === 'loups')) bulle(m.auteur, m.texte.length > 90 ? m.texte.slice(0, 88) + '…' : m.texte, 'bulle-message');
  E.dernierMsgVu = dernier;
  if (p.phase === 'fin' && !E.finFermee && !$('.fin-ecran')) setTimeout(montrerFin, $('.annonce-mort') ? 3500 : 400);
  E.dernierePhase = p.phase;
}

function hudHTML(p, cache) {
  let [titre, sous] = NOMS_PHASES[p.phase] || ['', ''];
  if (p.phase === 'nuit') { titre = `Nuit ${p.tour}`; sous = cache ? 'Le village dort' : (ETAPES[p.etape] || 'Le village dort'); }
  if (p.phase === 'debat' || p.phase === 'vote' || p.phase === 'election') titre = `Jour ${p.tour}`;
  if (p.phase === 'fin') sous = p.vainqueur === 'loups' ? 'La meute a gagné' : 'Le village a gagné';
  if (p.phase === 'lobby') { const pr = p.joueurs.filter(j => j.pret).length; sous = `${p.joueurs.length}${p.reglages?.maxJoueurs ? '/' + p.reglages.maxJoueurs : ''} joueurs autour du feu · ${pr} prêt${pr > 1 ? 's' : ''}`; }
  const mode = p.phase === 'nuit' ? 'nuit' : ['vote', 'verdict', 'chasseur'].includes(p.phase) ? 'vote' : 'jour';
  const ico = mode === 'nuit' ? 'lune' : mode === 'vote' ? 'vote' : p.phase === 'lobby' ? 'feu' : p.phase === 'fin' ? 'trophee2' : 'soleil';
  if (p.phase === 'lobby' && !cache) {
    const n = p.joueurs.length, max = p.reglages?.maxJoueurs || n, pr = p.joueurs.filter(j => j.pret && j.id !== p.hoteId).length, aP = Math.max(0, n - 1);
    return `<div class="hud-phase hud-salon verre jour"><div class="icone-phase">${art.icone('feu')}</div>
      <div class="textes"><div class="phase">Rassemblement</div>
        <div class="stats-salon"><span class="stat"><span class="txt"><b>${n}</b>/${max} joueurs</span></span><span class="stat pret ${pr && pr === aP ? 'tous' : ''}">${art.icone('ok')}<span class="txt"><b>${pr}</b>/${aP} prêt${aP > 1 ? 's' : ''}</span></span></div>
        <div class="jauge-salon"><i style="width:${aP ? Math.round(pr / aP * 100) : 0}%"></i></div></div></div>`;
  }
  return `<div class="hud-phase verre ${mode}"><div class="icone-phase">${art.icone(ico)}</div>
    <div class="textes"><div class="phase">${h(titre)}</div><div class="sous">${h(sous)}</div></div>
    ${p.finPhase ? '<div class="chrono"><svg viewBox="0 0 50 50"><circle class="fond-anneau" cx="25" cy="25" r="21"/><circle class="reste" cx="25" cy="25" r="21" stroke-dasharray="131.95" stroke-dashoffset="0"/></svg><span class="temps"></span></div>' : ''}</div>`;
}
function majEnseigne() {
  const p = E.vue.partie;
  const cle = [p.phase, p.etape, p.tour, masque(), p.joueurs.length, p.joueurs.filter(j => j.pret).length, p.hoteId, !!p.finPhase].join('|');
  if (E.hudCle === cle) return;
  E.hudCle = cle;
  $('#enseigne').innerHTML = hudHTML(p, masque());
}

function boucleTemps() {
  const t = () => {
    if (!$('.jeu') && !$('.obs-racine') && !$('.prive')) return;
    const p = E.vue?.partie || E.publique;
    if (p?.finPhase) {
      const now = Date.now() + E.decalage, reste = Math.max(0, p.finPhase - now);
      const total = Math.max(1, p.finPhase - E.debutPhase.t);
      $$('.chrono').forEach(c => {
        const r = $('.reste', c); if (r) r.style.strokeDashoffset = String(131.95 * (1 - Math.min(1, reste / total)));
        const x = $('.temps', c); if (x) x.textContent = Math.ceil(reste / 1000);
        c.classList.toggle('urgent', reste < 10000 && reste > 0);
      });
    }
    setTimeout(t, 200); // 5 fois par seconde suffit pour le chrono (au lieu de 60) : moins de calcul
  };
  t();
}

// ----- Médaillons autour du feu -----
function positions(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.PI / 2 + (i / n) * Math.PI * 2;
    out.push({ x: 50 + Math.cos(a) * 38, y: 60 + Math.sin(a) * 30 });
  }
  return out;
}
const COULEURS_ACTION = { voter: '#ff4d5e', mordre: '#ff3b3b', voir: '#8b6cff', tirer: '#ffb547', poison: '#35d48f', sorciere: '#35d48f', unir: '#ff6fa8', proteger: '#5db4ff', marquer: '#9fb0c8', voler: '#e2bf63', infecter: '#b46aff', charmer: '#4ff0c6', elire: '#ffc940', succeder: '#ffc940', modele: '#7ad05a', flairer: '#ff9030', devorer: '#bfe8ff', devorer2: '#ff3a2a' };
const ICONES_ACTION = { voter: 'vote', mordre: 'crocs', voir: 'oeil', tirer: 'cible', poison: 'sorciere', unir: 'cupidon', proteger: 'salvateur', marquer: 'corbeau', voler: 'voleur', infecter: 'loupnoir', charmer: 'flute', elire: 'couronne', succeder: 'couronne', modele: 'enfant', flairer: 'renard', devorer: 'loupblanc', devorer2: 'crocs' };

function roleAffiche(j) {
  if (!j.role) return null;
  if (masque() && j.vivant && E.vue?.partie.phase !== 'fin') return null; // mode streamer : seulement les rôles publics
  return j.role;
}

function majTable(racine = $('#table'), vue = E.vue) {
  if (!racine) return;
  const p = vue.partie || vue;
  const moi = vue.moi;
  const n = p.joueurs.length;
  const place = racine.place; // place 2,5D (absente pour la rangée de l'OBS transparent)
  const taille = n <= 6 ? 156 : n <= 9 ? 138 : n <= 12 ? 120 : 104;
  const pos = place ? null : positions(n);
  const action = moi && !(masque() && p.phase === 'nuit') ? p.action : null;
  const typeCible = E.selection === 'poison' ? 'poison' : action?.type;
  const cibles = new Set(action && (action.type !== 'sorciere' || E.selection === 'poison') ? action.cibles : []);
  const comptes = {}; for (const j of p.joueurs) if (j.vote) (comptes[j.vote] ||= []).push(j.nom);
  const loupsChoix = {}; for (const j of p.joueurs) if (j.choixLoup && !masque()) (loupsChoix[j.choixLoup] ||= []).push(j.nom);
  const nuit = p.phase === 'nuit';
  const voitLoups = moi && !masque() && (estLoup(moi.role) || (!moi.vivant && p.reglages?.mortsVoientRoles));
  const presents = new Set();
  p.joueurs.forEach((j, i) => {
    presents.add(j.id);
    let el = racine.querySelector(`.joueur[data-id="${CSS.escape(j.id)}"]`);
    if (!el) {
      el = document.createElement('div'); el.className = 'joueur'; el.dataset.id = j.id;
      el.innerHTML = `<div class="anneau-sol"></div><div class="perso">${perso(j.id, j.apparence)}</div><div class="pastilles"></div><div class="jetons"></div><div class="marque"></div><div class="etiquette-nom"></div>`;
      el.addEventListener('click', () => clicMedaillon(j.id));
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (E.mode !== 'obs') popoverJoueur(j.id, e.clientX, e.clientY); });
      racine.append(el);
    }
    const role = moi ? roleAffiche(j) : (j.role || null);
    const ciblable = cibles.has(j.id), choisi = action?.choix === j.id || !!action?.choixMultiples?.includes(j.id);
    const estMoi = moi?.id === j.id;
    const enAction = estMoi && !!p.action && !masque();
    const dort = nuit && j.vivant && !enAction && !(voitLoups && estLoup(j.role));
    const yeuxLoup = nuit && j.vivant && voitLoups && estLoup(j.role);
    el.classList.toggle('mort', !j.vivant); el.classList.toggle('absent', !j.connecte); el.classList.toggle('moi', estMoi);
    el.classList.toggle('ciblable', ciblable); el.classList.toggle('choisi', choisi);
    if (!place) { el.style.left = pos[i].x + '%'; el.style.top = pos[i].y + '%'; el.style.zIndex = String(Math.round(pos[i].y * 10)); el.style.setProperty('--taille', taille + 'px'); }
    el.style.setProperty('--couleur-cible', COULEURS_ACTION[typeCible] || '#ffb547');
    const pe = $('.perso', el);
    const cleApp = JSON.stringify(j.apparence || null);
    if (el.dataset.app === undefined) el.dataset.app = cleApp;
    else if (el.dataset.app !== cleApp) { el.dataset.app = cleApp; pe.innerHTML = perso(j.id, j.apparence); }
    const exp = [...pe.classList].filter(c => c.startsWith('exp-'));
    pe.className = 'perso' + (j.vivant ? '' : ' mort') + (dort ? ' dort' : '') + (yeuxLoup ? ' loup-nuit' : '') + (p.hoteId === j.id ? ' hote' : '') +
      (E.parlent.has(j.id) && j.vivant ? ' parle' : '') + (j.vote ? ' vise' : '') + (exp.length ? ' ' + exp.join(' ') : '');
    const votes = comptes[j.id] || [], loups = loupsChoix[j.id] || [];
    el.title = votes.length ? 'Votes : ' + votes.join(', ') : loups.length ? 'Choisi par : ' + loups.join(', ') : j.nom;
    // Rôle connu (loups entre eux, morts, fin de partie) : la vraie carte, en petit à côté du joueur
    const carteJ = role ? `<span class="carte-joueur" data-role-info="${role}">${art.carteRole(role, E.roles[role]?.nom || '', null, true)}</span>` : '';
    if (role) el.dataset.roleInfo = role; else delete el.dataset.roleInfo; // survol du joueur : aperçu de son rôle avec la carte
    if (!$('.carte-j', el)) el.insertAdjacentHTML('beforeend', '<div class="carte-j"></div><div class="vote-pour"></div>');
    if ($('.carte-j', el).dataset.v !== carteJ) { $('.carte-j', el).innerHTML = carteJ; $('.carte-j', el).dataset.v = carteJ; }
    const cibleVote = j.vote && j.vivant ? p.joueurs.find(x => x.id === j.vote) : null;
    const votePour = cibleVote ? `<span class="pour">${art.icone('vote')}<b>${h(cibleVote.nom)}</b></span>` : '';
    if ($('.vote-pour', el).dataset.v !== votePour) { $('.vote-pour', el).innerHTML = votePour; $('.vote-pour', el).dataset.v = votePour; }
    const pastilles = `${j.muet ? `<span class="pastille" title="Rendu muet par l'hôte">${art.icone('microOff')}</span>` : ''}${p.amoureux?.includes(j.id) && !masque() ? `<span class="pastille amoureux" title="Amoureux">${art.icone('coeur')}</span>` : ''}${p.idiots?.includes(j.id) ? `<span class="pastille" title="Ne vote plus">${art.icone('croix')}</span>` : ''}${j.envoute && !masque() ? `<span class="pastille envoute" title="Envoûté par la flûte">${art.sigil('flute')}</span>` : ''}`;
    if ($('.pastilles', el).innerHTML !== pastilles) $('.pastilles', el).innerHTML = pastilles;
    const jetons = `${votes.length ? `<span class="compte">${art.icone('vote')}<b>${votes.length}</b><small>vote${votes.length > 1 ? 's' : ''}</small></span>` : ''}${loups.length ? `<span class="compte loup"><b>${loups.length}</b></span>` : ''}`;
    if ($('.jetons', el).dataset.v !== jetons) { $('.jetons', el).innerHTML = jetons; $('.jetons', el).dataset.v = jetons; }
    const marque = choisi ? `<span class="cible-marque">${art.icone(ICONES_ACTION[typeCible] || 'cible')}</span>` : '';
    if ($('.marque', el).dataset.v !== marque) { $('.marque', el).innerHTML = marque; $('.marque', el).dataset.v = marque; }
    const nom = `${p.maire === j.id ? `<i class="maire-nom" title="Maire : voix double">Maire</i>` : ''}${p.hoteId === j.id ? `<i class="couronne-nom" title="Chef de la partie">${art.icone('couronne')}</i>` : ''}${j.avatar ? avatarHTML(j) : ''}${p.phase === 'lobby' ? badgeNiveau(j.niveau) : ''}<span>${h(j.nom)}</span>${marqueDiscord(j)}${j.pret ? `<i class="pret-nom" title="Prêt">${art.icone('ok')}</i>` : ''}`;
    if ($('.etiquette-nom', el).dataset.v !== nom) { $('.etiquette-nom', el).innerHTML = nom; $('.etiquette-nom', el).dataset.v = nom; }
  });
  for (const el of racine.querySelectorAll('.joueur')) if (!presents.has(el.dataset.id)) { el.style.opacity = 0; setTimeout(() => el.remove(), 500); }
  place?.maj(p.joueurs, { phase: p.phase, nuit: nuit ? 1 : p.phase === 'distribution' ? 0.5 : 0 });
  if (place) majFleches(racine, p, moi);
}

// Flèches de vote : votant -> cible (vote du village, élection du maire, choix de la meute pour les loups)
function majFleches(racine, p, moi) {
  const vivant = new Set(p.joueurs.filter(j => j.vivant).map(j => j.id));
  const voulues = [];
  for (const j of p.joueurs) {
    if (!vivant.has(j.id)) continue;
    const ajouter = (vers, type) => { if (vers && vers !== j.id && vivant.has(vers)) voulues.push({ de: j.id, vers, type, mienne: j.id === moi?.id }); };
    if (p.phase === 'vote') ajouter(j.vote, 'vote');
    else if (p.phase === 'election') ajouter(j.voteMaire, 'maire');
    else if (p.phase === 'nuit' && p.etape === 'loups' && !masque()) ajouter(j.choixLoup, 'loups');
  }
  if (!voulues.length && !racine.fleches) return;
  if (!racine.fleches || racine.fleches.table !== racine) racine.fleches = new Fleches(racine);
  racine.fleches.maj(voulues);
}

// Salon : un clic sur le sol fait marcher mon personnage jusque-là
let dernierPas = 0, pasEnAttente = null;
function deplacerMoi(pos) {
  const v = E.vue; if (!v || v.partie.phase !== 'lobby' || v.moi.statut !== 'joueur' || E.mode !== 'jeu') return;
  E.place?.allerA(v.moi.id, pos);
  const envoyer = () => { pasEnAttente = null; dernierPas = Date.now(); emettre('bouger', { x: +pos.x.toFixed(3), z: +pos.z.toFixed(3) }); };
  clearTimeout(pasEnAttente);
  const reste = 400 - (Date.now() - dernierPas);
  if (reste > 0) pasEnAttente = setTimeout(envoyer, reste); else envoyer();
}

// Bulles au-dessus des personnages : messages du chat et réactions
function bulle(id, texte, classe = '') {
  const el = $(`.joueur[data-id="${CSS.escape(id)}"]`); if (!el) return;
  el.querySelector('.bulle-reaction')?.remove();
  const b = document.createElement('div'); b.className = 'bulle-reaction ' + classe; b.textContent = texte;
  el.append(b); setTimeout(() => b.remove(), classe ? 4200 : 2600);
  if (classe) b.style.animationDuration = '4.2s';
}
const REACTIONS = { rire: 'Haha !', colere: 'Grr…', choc: 'Quoi ?!', louche: 'Louche…', triste: 'Non…', coucou: 'Salut !' };
function jouerReaction({ id, type }) {
  if (!REACTIONS[type]) return;
  const pe = $(`.joueur[data-id="${CSS.escape(id)}"] .perso`); if (!pe) return;
  pe._descente?.forEach(a => a.cancel()); pe._descente = null;
  [...pe.classList].forEach(c => c.startsWith('exp-') && pe.classList.remove(c));
  void pe.offsetWidth; pe.classList.add('exp-' + type);
  bulle(id, REACTIONS[type]); sons.sonInterface('survol');
  clearTimeout(pe._t); pe._t = setTimeout(() => type === 'coucou' ? finCoucou(pe) : pe.classList.remove('exp-' + type), 2600);
}
// Fin du coucou : le bras libre (et la tête) redescendent en douceur depuis leur position du moment jusqu'au repos
function finCoucou(pe) {
  const parties = [...pe.querySelectorAll('.salue .haut-bras, .salue .avant-bras, .salue .main, .tete')];
  const depart = parties.map(el => getComputedStyle(el).transform);
  pe.classList.replace('exp-coucou', 'exp-coucou-fin');
  pe._descente = parties.map((el, i) => el.animate([{ transform: depart[i] }, { transform: getComputedStyle(el).transform }], { duration: 380, easing: 'cubic-bezier(.45,0,.3,1)' }));
  pe._t = setTimeout(() => { pe.classList.remove('exp-coucou-fin'); pe._descente = null; }, 400);
}

function majParole(id) {
  for (const el of $$(`.joueur[data-id="${CSS.escape(id)}"] .perso`)) el.classList.toggle('parle', E.parlent.has(id) && !el.classList.contains('mort'));
}

async function clicMedaillon(id) {
  if (E.mode === 'obs') return;
  const p = E.vue?.partie; if (!p) return;
  const a = p.action;
  if (a && !(masque() && p.phase === 'nuit')) {
    if (E.selection === 'poison' && a.cibles.includes(id)) { E.selection = null; return faire('agir', { type: 'empoisonner', cible: id }); }
    if (a.type !== 'sorciere' && a.cibles.includes(id)) {
      sons.effets.clic();
      if (a.type === 'voter' && a.choix === id) return faire('agir', { type: 'voter' });
      return faire('agir', { type: a.type, cible: id });
    }
  }
  popoverJoueur(id);
}

// ----- Consigne (action contextuelle) -----
function majConsigne() {
  const c = $('#consigne'); if (!c) return;
  const { partie: p, moi } = E.vue;
  const a = p.action;
  const nom = (id) => p.joueurs.find(j => j.id === id)?.nom || '?';
  let html = '';
  if (moi.statut === 'attente') html = `<div class="texte">${moi.typeAttente === 'demande' ? "Demande envoyée, l'hôte va te faire entrer" : `Tu es dans la file d'attente (position ${moi.positionFile})`}</div>`;
  else if (moi.statut === 'spectateur') html = `<div class="texte">${art.icone('oeil')} Tu regardes la partie en spectateur</div>`;
  else if (p.phase === 'nuit' && masque()) html = `<div class="texte">Le village dort…</div><button class="btn mini" data-a="tel">${art.icone('tel')} Écran privé</button>`;
  else if (a?.type === 'voter') html = `<div><div class="texte">${a.choix ? `Tu votes contre ${h(nom(a.choix))}` : 'Clique sur la personne que tu accuses'}</div><div class="detail">Tu peux changer d'avis jusqu'à la fin du vote.</div></div>`;
  else if (a?.type === 'voir') html = `<div class="texte">Choisis le joueur dont tu veux voir le rôle</div>`;
  else if (a?.type === 'mordre') html = `<div><div class="texte">${a.choix ? `Tu veux dévorer ${h(nom(a.choix))}` : 'Choisis la victime de la meute'}</div><div class="detail">La meute doit se mettre d'accord.</div></div>`;
  else if (a?.type === 'tirer') html = `<div class="texte">Ta dernière balle : choisis ta cible</div>`;
  else if (a?.type === 'elire') html = `<div><div class="texte">${a.choix ? `Tu votes pour ${h(nom(a.choix))} comme maire` : 'Élis le maire du village'}</div><div class="detail">Sa voix comptera double au vote.</div></div>`;
  else if (a?.type === 'succeder') html = `<div><div class="texte">Désigne le nouveau maire</div><div class="detail">Il héritera de ta voix double.</div></div>`;
  else if (a?.type === 'unir') html = `<div><div class="texte">${a.choixMultiples?.length ? `Tu as choisi ${h(nom(a.choixMultiples[0]))}, choisis son amoureux` : 'Choisis deux joueurs qui tomberont amoureux'}</div><div class="detail">Tu peux te choisir toi-même. Clique à nouveau pour annuler.</div></div>`;
  else if (a?.type === 'proteger') html = `<div><div class="texte">Choisis le joueur à protéger cette nuit</div><div class="detail">Pas deux nuits de suite la même personne.</div></div>`;
  else if (a?.type === 'infecter') html = `<div><div class="texte">Infecter ${h(nom(a.cibles[0]))} ? Il deviendra loup-garou au lieu de mourir</div><div class="detail">Tu ne peux le faire qu'une fois dans la partie.</div></div><button class="btn mini clair" data-a="passer">Le laisser mourir</button>`;
  else if (a?.type === 'charmer') html = `<div><div class="texte">${a.choixMultiples?.length ? `Tu as choisi ${h(nom(a.choixMultiples[0]))}, choisis le second` : 'Choisis deux joueurs à envoûter'}</div><div class="detail">Tu gagnes quand tous les survivants sont envoûtés.</div></div>`;
  else if (a?.type === 'modele') html = `<div><div class="texte">Choisis ton modèle</div><div class="detail">S'il meurt, tu deviendras loup-garou.</div></div>`;
  else if (a?.type === 'flairer') html = `<div><div class="texte">Flaire un joueur</div><div class="detail">Tu sauras si un loup se cache parmi lui et ses deux voisins.</div></div>`;
  else if (a?.type === 'devorer') html = `<div><div class="texte">Dévore un loup, si tu le veux</div><div class="detail">Tu gagnes si tu es le dernier survivant.</div></div>`;
  else if (a?.type === 'devorer2') html = `<div><div class="texte">Choisis une seconde victime</div><div class="detail">Tant qu'aucun loup n'est mort.</div></div>`;
  else if (a?.type === 'voler') html = `<div><div class="texte">Vole la carte d'un joueur : tu prendras son rôle</div><div class="detail">Il deviendra simple villageois. Tu peux aussi garder ta carte.</div></div><button class="btn mini clair" data-a="passer">Garder ma carte</button>`;
  else if (a?.type === 'marquer') html = `<div><div class="texte">Désigne un suspect : il aura 2 voix contre lui demain</div></div><button class="btn mini clair" data-a="passer">Personne</button>`;
  else if (p.phase === 'nuit' && p.etape === 'loups' && moi.role === 'petitefille' && moi.vivant && !p.pouvoirsPerdus) html = `<div class="texte">${art.icone('petitefille')} Tu espionnes la meute : leur chat s'affiche dans l'onglet Meute</div>`;
  else if (a?.type === 'sorciere') {
    html = `<div><div class="texte">${a.victime ? `Les loups ont attaqué ${h(nom(a.victime))}` : "Personne n'a été attaqué cette nuit"}</div>
      <div class="detail">${E.selection === 'poison' ? 'Clique sur le joueur à empoisonner.' : 'Que fais-tu de tes potions ?'}</div></div>
      ${a.potions.vie ? '<button class="btn mini mousse" data-a="soigner">Potion de vie</button>' : ''}
      ${a.potions.mort ? `<button class="btn mini sang" data-a="poison">${E.selection === 'poison' ? 'Annuler' : 'Potion de mort'}</button>` : ''}
      <button class="btn mini clair" data-a="passer">Ne rien faire</button>`;
  } else if (p.phase === 'nuit' && !moi.vivant) html = `<div class="texte">${art.icone('crane')} Les morts observent la nuit</div>`;
  else if (p.phase === 'nuit') html = `<div class="texte">Tu dors… ferme les yeux et tends l'oreille.</div>`;
  else if (p.phase === 'debat' && moi.vivant) html = `<div class="texte">Débattez ! Le vote commence bientôt.</div>`;
  else if (p.phase === 'chasseur') html = `<div class="texte">${h(nom(p.chasseur))} tient le village en joue…</div>`;
  const couleur = COULEURS_ACTION[E.selection === 'poison' ? 'poison' : a?.type] || '#ffb547';
  const avant = !!c.firstElementChild;
  c.innerHTML = html ? `<div class="consigne verre" style="--couleur-consigne:${couleur}">${html}</div>` : '';
  if (avant !== !!html) requestAnimationFrame(() => $('#table')?.place?.recadrer?.()); // la consigne prend de la place : on replace les persos autour
  $('[data-a=soigner]', c)?.addEventListener('click', () => faire('agir', { type: 'soigner' }));
  $('[data-a=passer]', c)?.addEventListener('click', () => { E.selection = null; faire('agir', { type: 'passer' }); });
  $('[data-a=poison]', c)?.addEventListener('click', () => { E.selection = E.selection === 'poison' ? null : 'poison'; majTable(); majConsigne(); });
  $('[data-a=tel]', c)?.addEventListener('click', modaleTelephone);
}

// ----- Panneau de droite : chat et journal -----
const NOMS_CANAUX = { village: 'Village', loups: 'Meute', morts: 'Morts' };
const ICONES_GENRE = { mort: 'crane', vote: 'vote', annonce: 'lune', info: 'feu', pret: 'ok' };
// Ligne d'annonce dans le chat (arrivées, départs, morts, votes, étapes de la partie)
function ligneSysteme(m) {
  if (m.genre === 'arrivee') return `<div class="msg systeme arrivee"><span>${h(m.texte)}</span></div>`;
  const ico = m.genre === 'annonce' ? (['jour', 'debat', 'vote', 'verdict'].includes(m.cle) || m.cle?.startsWith('fin') ? 'soleil' : 'lune') : (ICONES_GENRE[m.genre] || 'feu');
  return `<div class="msg systeme ${m.genre || 'info'}">${art.icone(ico)}<span>${h(m.texte)}</span></div>`;
}
function ligneMessage(m, avatars) {
  if (m.systeme) return ligneSysteme(m);
  if (m.secret) return `<div class="msg secret">${art.icone('oeil')}<span>${h(m.texte)}</span></div>`;
  return `<div class="msg ${m.canal}">${avatarHTML(avatars[m.auteur] || { id: m.auteur, nom: m.nom })}<div class="bulle"><b>${h(m.nom)}${marqueDiscord(avatars[m.auteur])}</b>${h(m.texte)}</div></div>`;
}
function construireCote() {
  E.cleFil = null; E.filLibre = false;
  $('#cote').innerHTML = `<div class="tete-cote"><div class="onglets" id="onglets"></div><button type="button" class="replier-chat" id="b-replier" title="Cacher le chat" aria-label="Cacher le chat">${art.icone('bulle')}<i class="chevron"></i></button></div><div class="carnet verre"><div class="fil" id="fil"></div><div class="reactions" id="reactions" hidden></div>
    <form class="saisie" id="f-chat"><input type="text" id="msg" maxlength="300" autocomplete="off"><button class="btn mini">${art.icone('fleche', 'droite')}</button></form>
    <div class="saisie canal" id="canal-ecriture" style="border:0;padding-top:0"></div></div>`;
  $('#f-chat').addEventListener('submit', async (e) => {
    e.preventDefault(); const t = $('#msg').value.trim(); if (!t) return;
    const r = await faire('chat', { texte: t }); if (r.ok) $('#msg').value = '';
  });
  $('#reactions').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) faire('reaction', { type: b.dataset.r }); });
  // pointerdown : réagit tout de suite au toucher, même si l'écran se met à jour pendant l'appui
  const choisirOnglet = (e) => { const b = e.target.closest('button[data-o]'); if (!b || E.onglet === b.dataset.o) return; E.onglet = b.dataset.o; E.filLibre = false; E.ongletChoisi = Date.now(); majCote(); };
  $('#onglets').addEventListener('pointerdown', choisirOnglet);
  $('#onglets').addEventListener('click', choisirOnglet);
  if (!$('#b-chat')) $('#cote').insertAdjacentHTML('afterend', `<button type="button" class="bouton-chat" id="b-chat" title="Afficher le chat" aria-label="Afficher le chat">${art.icone('bulle')}<b class="badge-chat" hidden></b></button>`);
  $('#b-replier').addEventListener('click', basculerChat);
  $('#b-chat').addEventListener('click', basculerChat);
  appliquerChat();
}
// ----- Chat repliable : la place prend tout l'écran (surtout sur téléphone) -----
// Préférence mémorisée à part pour le téléphone à l'horizontale (replié par défaut) et le reste (déplié par défaut)
const MQ_PAYSAGE = matchMedia('(max-height: 520px) and (min-width: 600px)');
const cleChat = () => MQ_PAYSAGE.matches ? 'paysage' : 'normal';
const chatReplie = () => { const v = memo('chat', {})[cleChat()]; return typeof v === 'boolean' ? v : cleChat() === 'paysage'; };
function basculerChat() { garder('chat', { ...memo('chat', {}), [cleChat()]: !chatReplie() }); appliquerChat(); }
function appliquerChat() {
  const jeu = $('.jeu'); if (!jeu || !$('#cote')) return;
  const r = chatReplie();
  if (jeu.classList.contains('chat-replie') !== r) {
    if (r && document.activeElement?.id === 'msg') document.activeElement.blur();
    jeu.classList.add('bascule-chat'); // pas de transition de la place : elle se recadre d'un coup
    jeu.classList.toggle('chat-replie', r);
    $('#table')?.place?.recadrer();
    requestAnimationFrame(() => requestAnimationFrame(() => jeu.classList.remove('bascule-chat')));
    if (!r && E.vue) { E.filLibre = false; majCote(); }
  }
  majBadgeChat();
}
MQ_PAYSAGE.addEventListener?.('change', appliquerChat);
// Chat replié : un badge discret compte les nouveaux messages (et les visions privées)
function majBadgeChat() {
  const b = $('#b-chat .badge-chat'); if (!b || !E.vue) return;
  const { partie: p, moi } = E.vue;
  const dernier = p.messages.at(-1)?.id || 0, nbSecrets = p.secrets?.length || 0;
  if (dernier < (E.chatVu || 0)) E.chatVu = 0;
  if (nbSecrets < (E.chatSecrets || 0)) E.chatSecrets = 0;
  if (!$('.jeu')?.classList.contains('chat-replie') || E.chatVu === undefined) { E.chatVu = dernier; E.chatSecrets = nbSecrets; }
  const n = p.messages.filter(m => m.id > E.chatVu && !m.systeme && m.auteur !== moi.id && !(masque() && m.canal === 'loups')).length + (masque() ? 0 : nbSecrets - E.chatSecrets);
  const t = n > 9 ? '9+' : String(n);
  if (b.textContent !== t || b.hidden !== !n) { b.textContent = t; b.hidden = !n; }
  $('#b-chat').title = n ? `Afficher le chat (${n} nouveau${n > 1 ? 'x' : ''} message${n > 1 ? 's' : ''})` : 'Afficher le chat';
}
function majCote() {
  if (!$('#fil')) return;
  majBadgeChat();
  const { partie: p, moi } = E.vue;
  const msgs = p.messages;
  const canaux = ['village', ...['loups', 'morts'].filter(c => msgs.some(m => m.canal === c) || (c === 'loups' && estLoup(moi.role) && enJeu()) || (c === 'morts' && !moi.vivant && enJeu()))]
    .filter(c => !(masque() && c === 'loups' && moi.vivant));
  if (!canaux.includes(E.onglet)) E.onglet = 'village';
  const dernier = (c) => msgs.filter(m => m.canal === c).at(-1)?.id || 0;
  E.lus[E.onglet] = dernier(E.onglet);
  // Onglets redessinés seulement s'ils changent : sinon un toucher sur téléphone tombe entre deux mises à jour et se perd
  const htmlOnglets = canaux.map(c => `<button type="button" data-o="${c}" class="${E.onglet === c ? 'actif' : ''}">${NOMS_CANAUX[c]}${dernier(c) > (E.lus[c] || 0) ? '<i class="non-lu"></i>' : ''}</button>`).join('');
  if ($('#onglets')._html !== htmlOnglets) { $('#onglets').innerHTML = htmlOnglets; $('#onglets')._html = htmlOnglets; }
  const fil = $('#fil');
  // Le chat reste collé en bas, sauf si le joueur est remonté lire l'historique
  if (!fil._ecoute) { fil._ecoute = true; fil.addEventListener('scroll', () => { E.filLibre = fil.scrollHeight - fil.scrollTop - fil.clientHeight > 120; }); }
  const enBas = !E.filLibre;
  const avatars = Object.fromEntries(p.joueurs.map(j => [j.id, j]));
  let liste = msgs.filter(m => m.canal === E.onglet);
  // Les visions privées (voyante, sorcière…) s'intercalent dans le chat du village, visibles par toi seul
  if (E.onglet === 'village' && !masque()) liste = [...liste, ...p.secrets.map(s => ({ ...s, secret: true }))].sort((a, b) => a.t - b.t);
  // On ne redessine que si le contenu a changé, et seuls les nouveaux messages s'animent
  const cleFil = E.onglet + '|' + liste.length + '|' + (liste.at(-1)?.id ?? liste.at(-1)?.t ?? 0) + '|' + masque();
  if (E.cleFil !== cleFil) {
    const vus = E.vusFil?.[E.onglet] || new Set();
    fil.innerHTML = liste.map(m => { const k = m.id ?? 's' + m.t; const html = ligneMessage(m, avatars); return vus.has(k) ? html : html.replace('class="msg ', 'class="msg neuf '); }).join('') || `<div class="vide">${E.onglet === 'village' ? 'Personne n\'a encore parlé.' : 'Rien pour le moment.'}</div>`;
    E.vusFil = { ...(E.vusFil || {}), [E.onglet]: new Set(liste.map(m => m.id ?? 's' + m.t)) };
    E.cleFil = cleFil;
  }
  if (enBas) fil.scrollTop = fil.scrollHeight;
  const canal = moi.canalEcriture;
  if (canal && canal !== E.dernierCanal && canaux.includes(canal)) { E.dernierCanal = canal; if (E.onglet !== canal && !(Date.now() - (E.ongletChoisi || 0) < 4000)) { E.onglet = canal; E.filLibre = false; return majCote(); } }
  E.dernierCanal = canal;
  const input = $('#msg');
  input.disabled = !canal; input.placeholder = canal ? `Écrire ${{ village: 'au village', loups: 'à la meute', morts: 'aux morts' }[canal]}…` : (moi.statut === 'spectateur' ? 'Les spectateurs ne peuvent pas écrire' : 'Silence, la nuit est tombée');
  if (masque() && canal === 'loups') input.placeholder = 'Écrire…';
}

// ----- Bas gauche : carte et vocal -----
function majBasGauche() {
  const el = $('#bas-gauche'); if (!el) return;
  const { partie: p, moi } = E.vue;
  const role = moi.role;
  let carte = '';
  if (role) carte = `<div class="ma-carte" id="ma-carte" title="${masque() ? 'Rôle masqué (mode streamer)' : h(E.roles[role].nom)}">${masque() ? art.dosCarte() : art.carteRole(role, E.roles[role].nom, E.roles[role].camp)}</div>`;
  const v = E.vocal;
  let voix = '';
  if (p.reglages.vocal && moi.statut !== 'attente') {
    if (!v?.actif) voix = `<div class="commandes-voix verre fonce"><button class="btn mini mousse" id="b-voix">${art.icone('casque')} Rejoindre le vocal</button></div>`;
    else {
      const c = v.canal;
      let etat = !c.ecouter.length ? 'Silence' : c.parler ? ({ village: 'Village', loups: 'Meute', morts: 'Morts' }[c.parler]) : 'Écoute seule';
      if (masque() && p.phase === 'nuit') etat = 'Nuit';
      const ouvert = v.transmet();
      voix = `<div class="commandes-voix verre fonce">
        <button class="btn-ico ${v.sansMicro ? 'off' : v.r.micOuvert ? (ouvert ? 'on' : '') : 'off'}" id="b-micro" title="${v.sansMicro ? 'Activer mon micro' : v.r.micOuvert ? 'Couper mon micro' : 'Activer mon micro'}">${art.icone(!v.sansMicro && v.r.micOuvert ? 'micro' : 'microOff')}</button>
        <span class="etat-voix">${h(etat)}${v.r.ptt ? '<br>appuyer pour parler' : ''}</span>
        <button class="btn-ico" id="b-quitter-voix" title="Quitter le vocal">${art.icone('porte')}</button></div>`;
    }
  }
  // Pas de vocal automatique : on le rejoint avec le bouton « Rejoindre le vocal »
  majReactions();
  const pret = p.phase === 'lobby' && moi.statut === 'joueur' && !moi.estHote
    ? `<button class="btn ${p.joueurs.find(j => j.id === moi.id)?.pret ? 'mousse' : 'clair'} bouton-pret" id="b-pret">${art.icone('ok')} ${p.joueurs.find(j => j.id === moi.id)?.pret ? 'Prêt !' : 'Je suis prêt'}</button>` : '';
  const sig = carte + voix + pret;
  if (el.dataset.v === sig) return; el.dataset.v = sig;
  el.innerHTML = sig;
  $('#ma-carte')?.addEventListener('click', () => masque() ? modaleTelephone() : montrerRevelation(true));
  $('#b-voix')?.addEventListener('click', rejoindreVocal);
  $('#b-pret')?.addEventListener('click', () => faire('pret', {}));
  $('#b-micro')?.addEventListener('click', async () => {
    if (E.vocal.sansMicro) { try { await E.vocal.micro(); E.vocal.sansMicro = false; } catch { return toast("Autorise l'accès au micro dans ton navigateur pour parler.", true); } }
    else E.vocal.basculerMicro();
    majBasGauche();
  });
  $('#b-quitter-voix')?.addEventListener('click', () => { E.vocal.quitter(); E.parlent.clear(); majBasGauche(); majTable(); });
}

function majReactions() {
  const z = $('#reactions'); if (!z || !E.vue) return;
  const moi = E.vue.moi;
  const actif = moi.canalEcriture === 'village' && moi.statut === 'joueur';
  if (z.dataset.v === String(actif)) return; z.dataset.v = String(actif);
  z.innerHTML = actif ? Object.entries(REACTIONS).map(([k, t]) => `<button data-r="${k}" title="${t}"><span class="perso exp-${k}">${tete(E.moi.id, E.moi.apparence)}</span></button>`).join('') : '';
  z.hidden = !actif;
}

async function rejoindreVocal() {
  if (!E.vocal) E.vocal = new Vocal(E.socket, E.moi.id, {
    onParle: (id, actif) => { actif ? E.parlent.add(id) : E.parlent.delete(id); majParole(id); },
    onChange: () => { clearTimeout(E._vb); E._vb = setTimeout(majBasGauche, 30); },
  });
  try {
    await E.vocal.rejoindre();
    if (E.vocal.sansMicro) toast(E.vocal.erreurMicro?.name === 'NotAllowedError' ? "Tu écoutes le vocal. Autorise le micro dans ton navigateur pour parler." : 'Tu écoutes le vocal (aucun micro détecté).');
  }
  catch (e) { toast('Impossible de rejoindre le vocal : ' + e.message, true); }
  majBasGauche();
}

// ----- Infobulle des rôles : au survol d'un rôle, son nom, son camp et à quoi il sert -----
function brancherInfobulleRoles() {
  if (window.__infobulleRoles) return; window.__infobulleRoles = true;
  const b = document.createElement('div'); b.className = 'infobulle-role verre'; b.hidden = true; document.body.append(b);
  let cible = null;
  const placer = (el) => {
    const r = el.getBoundingClientRect(), w = b.offsetWidth, hb = b.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.top - hb - 10;
    if (y < 8) y = r.bottom + 10;
    b.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px'; b.style.top = y + 'px';
  };
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest?.('[data-role-info]');
    if (el === cible) return; cible = el;
    if (!el) { b.hidden = true; return; }
    const x = el.dataset.roleInfo, d = E.roles?.[x]; if (!d) { b.hidden = true; return; }
    const qui = el.classList.contains('joueur') || el.closest('.joueur') ? el.closest('.joueur').querySelector('.etiquette-nom span')?.textContent : '';
    b.innerHTML = `${qui ? `<div class="qui-info">${h(qui)}</div>` : ''}<div class="tete-info"><span class="carte-info">${art.carteRole(x, '', null, true)}</span><div><b>${h(d.nom)}</b><small class="camp-${d.camp}">${d.camp === 'loups' ? 'Camp des loups' : d.camp === 'solo' ? 'Joue seul' : 'Camp du village'}</small></div></div>
      <p>${h(d.pouvoir)}</p>${d.victoire && d.victoire !== 'Gagne avec le village.' ? `<p class="victoire">${h(d.victoire)}</p>` : ''}`;
    b.hidden = false; placer(el);
  });
  addEventListener('scroll', () => { if (cible) placer(cible); }, true);
}

// ----- Panneau du rassemblement (avant la partie) -----
// Liste des joueurs du salon : qui est prêt, et un clic ouvre le menu du joueur (profil, volume ; exclure, couper le micro pour le chef)
function listeJoueursSalon(p) {
  const tri = [...p.joueurs].sort((a, b) => (b.id === p.hoteId) - (a.id === p.hoteId) || (b.pret - a.pret));
  return `<div class="liste-salon">${tri.map(j => {
    const chef = j.id === p.hoteId;
    return `<button type="button" class="ligne-joueur ${chef ? 'chef' : j.pret ? 'pret' : 'attend'}" data-jl="${h(j.id)}">
      <span class="tete-l">${tete(j.id, j.apparence)}</span><span class="nom-l">${chef ? art.icone('couronne') : ''}${h(j.nom)}</span>
      <span class="etat-l">${chef ? 'Chef' : j.pret ? `${art.icone('ok')} Prêt` : 'Pas prêt'}</span></button>`;
  }).join('')}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-jl]'); if (!b) return;
  e.stopPropagation(); const r = b.getBoundingClientRect(); popoverJoueur(b.dataset.jl, r.right + 6, r.top);
}, true);

function majRassemblement() {
  brancherInfobulleRoles();
  const el = $('#rassemblement'); if (!el) return;
  const { partie: p, moi } = E.vue;
  if (p.phase !== 'lobby') { el.innerHTML = ''; el.className = ''; return; }
  const hote = moi.estHote;
  const r = { ...p.reglages, ...(E.reglagesLocaux || {}) };
  const focus = document.activeElement;
  if (focus?.id === 'mdp' || focus?.classList?.contains('saisie-duree')) return; // ne pas interrompre une saisie
  if (E.maintien) return; // un bouton + / − est maintenu : on ne redessine pas
  const lien = `${location.origin}/join/${p.lien || ''}`;
  // Ordre d'affichage : les loups, puis les rôles classiques du jeu, puis les rôles plus poussés, et les villageois en dernier
  const GROUPES_ROLES = [['Loups', ['loup', 'loupnoir', 'loupblanc', 'gml']], ['Rôles classiques', ['voyante', 'sorciere', 'chasseur', 'cupidon', 'petitefille', 'voleur']], ['Rôles avancés', ['salvateur', 'ancien', 'idiot', 'corbeau', 'flute', 'renard', 'ours', 'bouc', 'chevalier', 'enfant']]];
  const roles = GROUPES_ROLES.flatMap(([, l]) => l);
  const nbRoles = roles.reduce((s, x) => s + (r.composition[x] || 0), 0);
  const places = Math.max(5, p.joueurs.length);
  const nbVillageois = Math.max(0, places - nbRoles);
  const tropDeRoles = nbRoles > places;
  const prets = p.joueurs.filter(j => j.pret && j.id !== p.hoteId).length;
  const aPreparer = p.joueurs.filter(j => j.id !== p.hoteId).length; // le chef ne se met pas prêt
  const code = masque() ? '••••••' : h(p.code);

  // ----- Joueur (pas chef) : petit encadré qui résume la partie
  if (!hote) {
    el.className = 'resume-zone';
    const puces = [...roles.filter(x => r.composition[x]).map(x => [x, r.composition[x]]), ['villageois', nbVillageois]]
      .filter(([, n]) => n > 0).map(([x, n]) => `<span class="puce-role" data-role-info="${x}"><span class="mini-carte">${art.carteRole(x, '', null, true)}</span><span class="n">${h(E.roles[x].nom)}</span><b>×${n}</b></span>`).join('');
    const total = p.joueurs.length;
    el.innerHTML = `<div class="resume-partie verre">
      <div class="resume-tete"><span class="titre">${h(p.reglages.nom || 'Partie')}</span><span class="code-partie">${code}</span></div>
      <div class="resume-prets"><div class="ligne"><span>${art.icone('ok')} Joueurs prêts</span><b>${prets} / ${aPreparer}</b></div>
        <div class="jauge-prets"><i style="width:${aPreparer ? Math.round(prets / aPreparer * 100) : 0}%"></i></div></div>
      ${listeJoueursSalon(p)}
      <div class="resume-bloc"><small>Rôles en jeu</small><div class="puces-roles">${puces}</div></div>
      <div class="resume-bloc"><small>Durées</small><div class="resume-regles"><span>${art.icone('soleil')} Débat <b>${r.dureeDebat} s</b></span><span>${art.icone('vote')} Vote <b>${r.dureeVote} s</b></span><span>${art.icone('lune')} Nuit <b>${r.dureeEtapeNuit} s</b></span></div></div>
      ${r.vocal || r.mortsVoientRoles ? `<div class="resume-pied">${r.vocal ? `<span>${art.icone('micro')} Vocal</span>` : ''}${r.mortsVoientRoles ? `<span>${art.icone('crane')} Les morts voient les rôles</span>` : ''}</div>` : ''}
    </div>`;
    return;
  }

  // ----- Chef de la partie : panneau à onglets
  el.className = '';
  const onglet = E.ongletSalon || 'joueurs';
  const garderScroll = $('.contenu', el)?.scrollTop || 0;
  const inter = (nom, label, val, detail = '') => `<label class="interrupteur"><span>${label}${detail ? `<small>${detail}</small>` : ''}</span><input type="checkbox" data-r="${nom}" ${val ? 'checked' : ''}></label>`;
  const stepper = (nom, val, unite = '') => `<span class="stepper" data-c="${nom}"><button type="button" data-d="-1" aria-label="Moins">−</button>`
    + `<input class="saisie-duree" data-v="${nom}" type="text" inputmode="numeric" value="${val}" aria-label="${nom}"><i>${unite}</i>`
    + `<button type="button" data-d="1" aria-label="Plus">+</button></span>`;
  const tuile = (x, n, fixe = false) => `<div class="tuile-role ${n ? 'active' : ''}" data-role-info="${x}">
      <span class="mini-carte">${art.carteRole(x, '', null, true)}</span><span class="nom-role">${h(E.roles[x].nom)}</span>
      ${fixe ? `<b class="compte-role">${n}</b>` : `<span class="mini-stepper" data-c="${x}"><button type="button" data-d="-1">−</button><b>${n}</b><button type="button" data-d="1">+</button></span>`}</div>`;

  const pageRoles = `
    ${inter('compoAuto', 'Composition automatique', r.compoAuto, 'Se coupe dès que tu modifies un rôle')}
    <div class="grille-roles">${GROUPES_ROLES.map(([titre, l]) => `<div class="titre-groupe-roles">${titre}</div>${l.map(x => tuile(x, r.composition[x] || 0)).join('')}`).join('')}<div class="titre-groupe-roles">Villageois</div>${tuile('villageois', nbVillageois, true)}</div>
    ${tropDeRoles ? `<p class="alerte-compo">${nbRoles} rôles pour ${places} joueurs : retire un rôle ou attends d'autres joueurs.</p>` : ''}
    <div class="ligne-reglage"><span>Joueurs maximum</span>${stepper('maxJoueurs', r.maxJoueurs)}</div>`;
  const pageRegles = `
    <div class="ligne-reglage"><span>${art.icone('soleil')} Débat</span>${stepper('dureeDebat', r.dureeDebat, 's')}</div>
    <div class="ligne-reglage"><span>${art.icone('vote')} Vote</span>${stepper('dureeVote', r.dureeVote, 's')}</div>
    <div class="ligne-reglage"><span>${art.icone('lune')} Action de nuit</span>${stepper('dureeEtapeNuit', r.dureeEtapeNuit, 's')}</div>
    <div class="ligne-reglage"><span>En cas d'égalité</span><span class="segment"><button data-eg="personne" class="${r.egalite === 'personne' ? 'actif' : ''}">Personne</button><button data-eg="aleatoire" class="${r.egalite === 'aleatoire' ? 'actif' : ''}">Au hasard</button></span></div>
    ${inter('vocal', 'Vocal intégré', r.vocal)}
    ${inter('mortsVoientRoles', 'Les morts voient les rôles', r.mortsVoientRoles)}
    ${inter('maire', 'Élection du maire', r.maire !== false, 'Le premier jour, le village élit un maire : sa voix compte double')}`;
  const pageAcces = `
    <div class="ligne-reglage"><span>Admission</span><span class="segment"><button data-adm="auto" class="${r.admission === 'auto' ? 'actif' : ''}">Automatique</button><button data-adm="manuelle" class="${r.admission === 'manuelle' ? 'actif' : ''}">Sur validation</button></span></div>
    <label class="interrupteur"><span>Inscriptions ouvertes</span><input type="checkbox" data-h="ouvert" ${p.verrouillee ? '' : 'checked'}></label>
    ${inter('spectateurs', 'Spectateurs autorisés', r.spectateurs)}
    ${p.attente?.length ? `<ul class="liste-attente">${p.attente.map(a => `<li>${avatarHTML(a)}<span class="n">${h(a.nom)}${marqueDiscord(a)}</span>
        <button class="btn-ico on" style="width:32px;height:32px" data-acc="${a.id}" title="Accepter">${art.icone('ok')}</button>
        <button class="btn-ico off" style="width:32px;height:32px" data-ref="${a.id}" title="Refuser">${art.icone('croix')}</button></li>`).join('')}</ul>
        <div style="display:flex;gap:6px;margin-top:8px;align-items:center"><button class="btn mini" data-h="tirer">${art.icone('des')} Tirer au sort</button>
        <span class="mini-stepper" data-c="tirage"><button type="button" data-d="-1">−</button><b>${E.tirage || 1}</b><button type="button" data-d="1">+</button></span></div>`
      : `<p class="petit">${r.admission === 'manuelle' ? 'Les demandes apparaîtront ici.' : "Personne dans la file d'attente."}</p>`}
    <label class="champ" style="margin-top:6px"><span>Mot de passe (facultatif)</span><input type="password" id="mdp" value="${h(r.motDePasse || '')}" placeholder="Aucun"></label>
    <div class="boutons-acces"><button class="btn mini clair" data-h="regenerer">${art.icone('recharger')} Nouveau lien</button>
      ${p.lienActif ? `<button class="btn mini clair" data-h="revoquer">${art.icone('ban')} Désactiver le lien</button>` : ''}</div>
    <h4 class="sous-titre-panneau">${art.icone('ecran')} Mode Streamer</h4>
    <p class="explication-streamer">Sur ton stream, les viewers voient le village, les annonces et le chat du jour, mais jamais ton rôle, tes cartes ni la meute. La nuit, tout ce qui pourrait te trahir disparaît de l'écran OBS.</p>
    <div class="boutons-acces"><button class="btn mini braise" data-h="obs-perso" title="Un seul lien à mettre dans OBS : il suit automatiquement ta partie">${art.icone('lien')} Mon lien OBS permanent</button><button class="btn mini" data-h="obs">${art.icone('lien')} Lien OBS 16:9</button>
      <button class="btn mini clair" data-h="obs-transp">Lien OBS transparent</button>
      <button class="btn mini clair" data-h="tel">${art.icone('tel')} Écran privé</button></div>`;

  el.innerHTML = `<div class="rassemblement verre">
    <div class="entete-salon">
      <div class="invitation"><span class="code-partie" title="Code de la partie">${code}</span>
        <button class="btn mini braise" data-h="copier" ${p.lienActif ? '' : 'disabled'}>${art.icone('lien')} Copier le lien d'invitation</button></div>
      <div class="onglets-salon">${[['joueurs', `Joueurs <i class="pastille-n neutre">${p.joueurs.length}</i>`], ['roles', 'Rôles'], ['regles', 'Règles'], ['acces', `Accès${p.attente?.length ? ` <i class="pastille-n">${p.attente.length}</i>` : ''}`]].map(([k, t]) => `<button data-onglet="${k}" class="${onglet === k ? 'actif' : ''}">${t}</button>`).join('')}</div>
    </div>
    <div class="contenu">${onglet === 'joueurs' ? listeJoueursSalon(p) : onglet === 'roles' ? pageRoles : onglet === 'regles' ? pageRegles : pageAcces}</div>
    <div class="pied"><button class="btn braise grand plein" data-h="lancer" ${p.joueurs.length < 5 || prets < aPreparer ? 'disabled' : ''}>Lancer la partie</button>
      <span class="petit" style="text-align:center">${p.joueurs.length < 5 ? `Encore ${5 - p.joueurs.length} joueur${5 - p.joueurs.length > 1 ? 's' : ''} pour commencer` : prets < aPreparer ? `En attente : ${prets}/${aPreparer} joueurs prêts` : 'Tout le monde est prêt !'}</span></div></div>`;
  $('.contenu', el).scrollTop = garderScroll;

  const BORNES = { dureeDebat: [10, 600, 5], dureeVote: [10, 180, 5], dureeEtapeNuit: [5, 120, 5], maxJoueurs: [5, 16, 1] };
  const maj = (reglages) => faire('hote', { action: 'reglages', reglages });
  // Envoi groupé des durées (pendant qu'on maintient le bouton, la valeur monte progressivement à l'écran)
  const envoyerLocal = () => { const l = E.reglagesLocaux; E.reglagesLocaux = null; if (l) maj(l); };
  const changer = (c, d) => {
    const [mn, mx, pas] = BORNES[c];
    const v = Math.min(mx, Math.max(mn, (r[c] = (E.reglagesLocaux?.[c] ?? p.reglages[c]) + d * pas)));
    E.reglagesLocaux = { ...(E.reglagesLocaux || {}), [c]: v };
    const inp = $(`[data-v="${c}"]`, el); if (inp) inp.value = v;
  };
  el.onpointerdown = (e) => {
    const b = e.target.closest('.stepper [data-d]'); if (!b) return;
    e.preventDefault();
    const c = b.closest('[data-c]').dataset.c, d = +b.dataset.d;
    changer(c, d); E.maintien = true;
    let delai = 420;
    const repeter = () => { changer(c, d); delai = Math.max(45, delai * .8); E._rep = setTimeout(repeter, delai); };
    E._rep = setTimeout(repeter, delai);
    const fin = () => { clearTimeout(E._rep); E.maintien = false; envoyerLocal(); removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); };
    addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
  };
  el.onclick = async (e) => {
    const b = e.target.closest('button, [data-h]'); if (!b) return;
    const act = b.dataset.h;
    if (b.dataset.onglet) { E.ongletSalon = b.dataset.onglet; return majRassemblement(); }
    if (b.closest('.stepper')) return; // géré au pointerdown
    if (b.dataset.d) {
      const c = b.closest('[data-c]').dataset.c, d = +b.dataset.d;
      if (c === 'tirage') { E.tirage = Math.max(1, Math.min(16, (E.tirage || 1) + d)); return majRassemblement(); }
      if (roles.includes(c)) return maj({ compoAuto: false, composition: { ...p.reglages.composition, [c]: (p.reglages.composition[c] || 0) + d } });
      return;
    }
    if (b.dataset.adm) return maj({ admission: b.dataset.adm });
    if (b.dataset.eg) return maj({ egalite: b.dataset.eg });
    if (b.dataset.acc) return faire('hote', { action: 'accepter', id: b.dataset.acc });
    if (b.dataset.ref) return faire('hote', { action: 'refuser', id: b.dataset.ref });
    if (act === 'copier') { await navigator.clipboard.writeText(lien).catch(() => {}); return toast("Lien d'invitation copié !"); }
    if (act === 'regenerer') { await faire('hote', { action: 'regenerer' }); return toast('Nouveau lien créé. L\'ancien ne fonctionne plus.'); }
    if (act === 'revoquer') return faire('hote', { action: 'revoquer' });
    if (act === 'tirer') { const x = await faire('hote', { action: 'tirer', n: E.tirage || 1 }); if (x.ok) toast(`${x.tires} joueur(s) tiré(s) au sort !`); return; }
    if (act === 'obs-perso') { const r = await api('/api/obs-perso').catch(e => { toast(e.message, true); return null; }); if (!r) return; await navigator.clipboard.writeText(r.url).catch(() => {}); return toast('Lien OBS permanent copié. Mets-le une seule fois dans OBS (Source navigateur 1920×1080) : il suivra toutes tes parties.'); }
    if (act === 'obs' || act === 'obs-transp') { await navigator.clipboard.writeText(`${location.origin}/obs/${p.code}?cle=${p.cleObs}${act === 'obs-transp' ? '&fond=transparent' : ''}`).catch(() => {}); return toast('Lien OBS copié. Ajoute-le comme « Source navigateur » en 1920×1080.'); }
    if (act === 'tel') return modaleTelephone();
    if (act === 'lancer') return faire('hote', { action: 'lancer' });
  };
  // Saisie directe d'une durée : on clique sur le chiffre et on tape
  el.onkeydown = (e) => { if (e.target.classList.contains('saisie-duree') && e.key === 'Enter') e.target.blur(); };
  // (focusin / focusout n'existent pas en propriété « on… » : on les branche une seule fois)
  E.surSaisieDuree = (e) => {
    const t = e.target; if (!t.classList.contains('saisie-duree')) return;
    const c = t.dataset.v, [mn, mx] = BORNES[c];
    const n = parseInt(t.value, 10);
    if (Number.isFinite(n)) maj({ [c]: Math.min(mx, Math.max(mn, n)) }); else t.value = p.reglages[c];
    setTimeout(majRassemblement, 0);
  };
  if (!el._saisie) {
    el._saisie = true;
    el.addEventListener('focusin', (e) => { if (e.target.classList.contains('saisie-duree')) e.target.select(); });
    el.addEventListener('focusout', (e) => E.surSaisieDuree?.(e));
  }
  el.onchange = (e) => {
    const t = e.target;
    if (t.dataset.r) maj({ [t.dataset.r]: t.checked });
    if (t.dataset.h === 'ouvert') faire('hote', { action: 'verrouiller', valeur: !t.checked });
    if (t.id === 'mdp') maj({ motDePasse: t.value });
  };
}

// ----- Popover d'un joueur (volume, modération) -----
function fermerPopover() { $('.popover')?.remove(); }
function popoverJoueur(id, cx, cy) {
  fermerPopover();
  const { partie: p, moi } = E.vue;
  const j = p.joueurs.find(x => x.id === id); if (!j) return;
  const el = $(`.joueur[data-id="${CSS.escape(id)}"] .perso`);
  const r = el.getBoundingClientRect();
  const d = document.createElement('div'); d.className = 'popover verre';
  const vol = E.vocal?.r.volumes[id] ?? 1;
  const role = roleAffiche(j);
  d.innerHTML = `<h3>${avatarHTML(j)} <span>${h(j.nom)}${marqueDiscord(j)}${p.hoteId === id ? `<small class="chef">${art.icone('couronne')} Chef de la partie</small>` : ''}<small class="niv-pop">${badgeNiveau(j.niveau)} Niveau ${j.niveau || 1}</small></span></h3>
    ${role ? `<p class="petit role-carte-ligne" style="margin:0 0 6px"><span class="mini-carte">${art.carteRole(role, '', null, true)}</span> ${h(E.roles[role].nom)}</p>` : ''}
    ${!j.connecte ? '<p class="petit">Déconnecté</p>' : ''}${j.muet ? '<p class="petit">Micro coupé par le chef</p>' : ''}
    ${id === moi.id ? `<button class="btn mini clair" data-p="garderobe">Modifier mon personnage</button>` : ''}
    <button class="btn mini clair voir-profil" data-p="profil">${art.icone('oeil')} Voir son profil</button>
    ${id !== moi.id && E.vocal?.actif ? `<label class="champ"><span>Volume de sa voix</span><input type="range" min="0" max="1" step="0.05" value="${vol}" data-vol></label>` : ''}
    ${moi.estHote && id !== moi.id ? `<div class="actions-chef">
      <button class="btn mini clair" data-p="muet">${art.icone(j.muet ? 'micro' : 'microOff')} ${j.muet ? 'Réactiver son micro' : 'Couper son micro'}</button>
      <button class="btn mini clair" data-p="transferer">${art.icone('couronne')} Nommer chef de la partie</button>
      <button class="btn mini sang" data-p="expulser">${art.icone('porte')} Exclure de la partie</button>
      <button class="btn mini sang" data-p="bannir">${art.icone('ban')} Bannir définitivement</button></div>` : ''}`;
  document.body.append(d);
  const w = 260;
  const x = cx != null ? Math.min(innerWidth - w - 10, cx + 4) : Math.min(innerWidth - w - 10, Math.max(10, r.left + r.width / 2 - w / 2));
  const y = cy != null ? cy + 4 : r.bottom + 6;
  d.style.left = x + 'px'; d.style.top = Math.max(10, Math.min(innerHeight - d.offsetHeight - 10, y)) + 'px';
  $('[data-vol]', d)?.addEventListener('input', (e) => E.vocal.volume(id, +e.target.value));
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-p]')?.dataset.p; if (!a) return;
    if (a === 'garderobe') { fermerPopover(); return ouvrirGarderobe(); }
    if (a === 'profil') { fermerPopover(); return modaleProfil(id); }
    if ((a === 'bannir' || a === 'expulser') && !confirm(`${a === 'bannir' ? 'Bannir définitivement' : 'Exclure de la partie'} ${j.nom} ?`)) return;
    await faire('hote', { action: a, id, valeur: a === 'muet' ? !j.muet : undefined }); fermerPopover();
  });
  setTimeout(() => document.addEventListener('pointerdown', function f(e) { if (!d.contains(e.target)) { fermerPopover(); document.removeEventListener('pointerdown', f); } }), 0);
}

// ================= Annonces et animations =================
function surAnnonce({ cle, texte, audio }) {
  if (E.mode === 'obs' && !E.sonObs) { sousTitre(texte, cle); return; }
  if (E.mode !== 'prive') sons.narrer(audio || cle, texte);
  sousTitre(texte, cle);
  if (cle === 'loups') setTimeout(() => sons.effets.hurlement(), 600);
}
const CARTES_ANNONCE = { voyante: 'voyante', loups: 'loup', sorciere: 'sorciere', chasseur: 'chasseur', cupidon: 'cupidon', salvateur: 'salvateur', corbeau: 'corbeau', voleur: 'voleur', loupnoir: 'loupnoir', flute: 'flute', enfant: 'enfant', renard: 'renard', loupblanc: 'loupblanc', gml: 'gml', distribution: 'dos' };
const ICONES_ANNONCE = { nuit: 'lune', jour: 'soleil', debat: 'soleil', vote: 'vote', verdict: 'vote' };
let minuteurAnnonce = null;
function sousTitre(t, cle = '') {
  const s = $('#sous-titre') || $('.obs-annonce'); if (!s) return;
  const carte = CARTES_ANNONCE[cle];
  const ico = ICONES_ANNONCE[cle] || (cle.startsWith('fin') ? 'trophee2' : null);
  // Rôle qui se réveille : bandeau horizontal centré sous la phase, avec la carte, le nom du rôle et le temps qui reste
  const tour = carte && cle !== 'distribution';
  const nomRole = tour ? (E.roles?.[carte]?.nom || '') : '';
  s.innerHTML = `<div class="annonce-haut verre ${carte ? 'avec-carte' : ''} ${tour ? 'tour-role' : ''}">
    ${carte ? `<div class="carte-annonce">${art.carteRole(carte, '', '', true)}</div>` : ico ? `<div class="ico-annonce">${art.icone(ico)}</div>` : ''}
    <div class="texte-annonce">${nomRole ? `<div class="role-annonce">${h(nomRole)}</div>` : ''}${h(t)}</div>
    ${tour ? '<div class="chrono"><svg viewBox="0 0 50 50"><circle class="fond-anneau" cx="25" cy="25" r="21"/><circle class="reste" cx="25" cy="25" r="21" stroke-dasharray="131.95" stroke-dashoffset="0"/></svg><span class="temps"></span></div>' : ''}</div>`;
  s.classList.remove('sortie'); void s.offsetWidth; s.classList.add('visible');
  clearTimeout(minuteurAnnonce);
  // La carte du rôle réveillé reste affichée pendant son tour ; les autres annonces disparaissent après quelques secondes
  if (!carte || cle === 'distribution') minuteurAnnonce = setTimeout(() => s.classList.add('sortie'), 7000);
}
let fileMorts = Promise.resolve();
function surAnimation(a) {
  if (E.mode === 'prive') return;
  const p = E.vue?.partie || E.publique;
  switch (a.type) {
    case 'distribution': ouverturePartie(); setTimeout(() => { sons.effets.carte(); montrerRevelation(false); }, 3400); break;
    case 'coucher': titrePhase(`Nuit ${(p?.tour || 0) + 1}`, 'Le village s\'endort', 'nuit'); break;
    case 'lever': setTimeout(() => sons.effets.aube(), 400); titrePhase(`Jour ${p?.tour || 1}`, 'Le soleil se lève'); break;
    case 'vote': sons.effets.vote(); break;
    case 'voteVu': sons.effets.clic(); break;
    case 'arrivee': if (a.id !== E.moi?.id) sons.effets.arrivee(); break;
    case 'maire': fileMorts = fileMorts.then(() => annonceMaire(a.id)); break;
    case 'mort': fileMorts = fileMorts.then(() => annonceMort(a)); break;
    case 'fin': fileMorts = fileMorts.then(() => attendre(600)).then(() => { sons.effets.victoire(); }); break;
  }
}
// Ouverture de la partie : l'écran s'assombrit, des yeux s'allument dans la nuit, le titre apparaît au centre
function ouverturePartie() {
  if ($('.ouverture')) return;
  const d = document.createElement('div'); d.className = 'ouverture';
  const yeux = Array.from({ length: 7 }, (_, i) => `<i class="yeux" style="left:${8 + Math.random() * 84}%;top:${12 + Math.random() * 70}%;animation-delay:${0.5 + i * 0.22 + Math.random() * 0.3}s;--t:${0.7 + Math.random() * 0.6}"></i>`).join('');
  const braises = Array.from({ length: 18 }, () => `<b class="braise-o" style="left:${30 + Math.random() * 40}%;animation-delay:${Math.random() * 2.5}s;animation-duration:${2.4 + Math.random() * 1.6}s"></b>`).join('');
  d.innerHTML = `<div class="brume-o"></div>${yeux}${braises}
    <div class="centre-o"><div class="lune-o"></div><div class="titre-o">La nuit tombe sur le village</div><div class="sous-o">Que la chasse commence…</div></div>`;
  document.body.append(d);
  setTimeout(() => sons.effets.hurlement?.(), 900);
  setTimeout(() => d.classList.add('fin'), 2800);
  setTimeout(() => d.remove(), 3600);
}
function titrePhase(t, sous, mode = 'jour') {
  const d = document.createElement('div'); d.className = 'titre-phase ' + mode;
  d.innerHTML = `<div class="boite"><div class="astre">${art.icone(mode === 'nuit' ? 'lune' : 'soleil')}</div><div class="grand">${h(t)}</div><div class="petit-titre">${h(sous)}</div></div>`;
  document.body.append(d); setTimeout(() => d.remove(), 2900);
}
// Le village a un nouveau maire : son perso, une écharpe dorée et son nom
async function annonceMaire(id) {
  const p = E.vue?.partie || E.publique; const j = p?.joueurs.find(x => x.id === id); if (!j) return;
  sons.effets.cloche?.();
  const d = document.createElement('div'); d.className = 'annonce-mort annonce-maire';
  d.innerHTML = `<div class="perso">${perso(j.id, j.apparence)}</div><div class="echarpe">Maire</div><div class="txt">${h(j.nom)}</div><div class="role nom-role" style="--delai:.4s">Sa voix compte double</div>`;
  document.body.append(d); await attendre(3200); d.classList.add('sortie'); await attendre(350); d.remove();
}
// Carte qui arrive de dos puis se retourne pour révéler le rôle
const carteRetournee = (role, delai = 0.9) => `<div class="carte-flip" style="--delai:${delai}s"><div class="interieur"><div class="dos">${art.dosCarte(true)}</div><div class="face">${art.carteRole(role, E.roles[role]?.nom || '', null, true)}</div></div></div>`;
async function annonceMort({ id, role, cause, par, parRole }) {
  await attendre(500);
  while ($('.titre-phase')) await attendre(150); // on laisse d'abord passer le titre « Jour N »
  const p = E.vue?.partie || E.publique;
  const j = p?.joueurs.find(x => x.id === id); if (!j) return;
  const nomRole = E.roles[role]?.nom || '';
  const tireur = cause === 'chasseur' && par ? p.joueurs.find(x => x.id === par) : null;
  $(`.joueur[data-id="${CSS.escape(id)}"]`)?.classList.add('frappe');
  const d = document.createElement('div');
  if (tireur) {
    // Le chasseur tire : sa carte à gauche, le coup de feu, la victime à droite dont la carte se retourne
    d.className = 'happening chasseur';
    d.innerHTML = `<div class="bandeau-happening">Le chasseur tire !</div>
      <div class="scene-happening">
        <div class="cote-h gauche"><div class="carte-h">${art.carteRole('chasseur', 'Chasseur', null, true)}</div><div class="perso">${perso(tireur.id, tireur.apparence)}</div><b>${h(tireur.nom)}</b></div>
        <div class="tir"><i class="balle"></i><i class="eclat"></i></div>
        <div class="cote-h droite"><div class="perso mort">${perso(j.id, j.apparence)}</div><b>${h(j.nom)}</b>${carteRetournee(role, 2.2)}<em class="nom-role" style="--delai:3s">${h(nomRole)}</em></div>
      </div>`;
    document.body.append(d);
    setTimeout(() => { sons.effets.mort(); const e = document.createElement('div'); e.className = 'eclair-blanc'; document.body.append(e); setTimeout(() => e.remove(), 700); }, 1300);
    await attendre(6500);
  } else {
    sons.effets.mort();
    const e = document.createElement('div'); e.className = 'eclair-rouge'; document.body.append(e); setTimeout(() => e.remove(), 1300);
    d.className = 'annonce-mort';
    d.innerHTML = `<div class="perso mort">${perso(j.id, j.apparence)}</div><div class="txt">${h(j.nom)} est mort</div>${carteRetournee(role)}<div class="role nom-role" style="--delai:1.9s">${h(nomRole)}</div>`;
    document.body.append(d);
    await attendre(5200);
  }
  d.classList.add('sortie'); await attendre(350); d.remove();
  $(`.joueur[data-id="${CSS.escape(id)}"]`)?.classList.remove('frappe');
}

function montrerRevelation(manuel) {
  const role = E.vue?.moi.role; if (!role || $('.revelation')) return;
  const def = E.roles[role];
  const cache = masque();
  const d = document.createElement('div'); d.className = 'ecran-noir';
  d.innerHTML = `<div class="revelation ${cache ? 'masquee' : ''}">
    <div class="carte-3d"><div class="interieur" ${manuel && !cache ? 'style="animation:none;transform:rotateY(180deg)"' : ''}><div class="dos">${art.dosCarte()}</div><div class="face">${cache ? '' : art.carteRole(role, def.nom, def.camp)}</div></div></div>
    ${cache ? `<h2 style="animation:none">Rôle masqué</h2><p style="animation:none">Mode streamer : ton rôle s'affiche sur ton écran privé.</p><button class="btn" data-a="tel">${art.icone('tel')} Ouvrir l'écran privé</button>`
    : `<h2 ${manuel ? 'style="animation:none"' : ''}>${h(def.nom)}</h2><p ${manuel ? 'style="animation:none"' : ''}>${h(def.pouvoir)}</p><p class="petit" style="color:var(--verre-3)">${h(def.victoire)}</p>
       ${estLoup(role) ? `<p class="italique" style="color:var(--braise-2)">${h(E.vue.partie.joueurs.filter(j => estLoup(j.role) && j.id !== E.moi.id).map(j => j.nom).join(', ') || 'Tu chasses seul.')}${E.vue.partie.joueurs.filter(j => estLoup(j.role)).length > 1 ? ' — ta meute' : ''}</p>` : ''}`}
  </div>`;
  document.body.append(d);
  const fermer = () => d.remove();
  d.addEventListener('click', (e) => { if (e.target.closest('[data-a=tel]')) { fermer(); modaleTelephone(); } else fermer(); });
  if (!manuel) setTimeout(fermer, 8500);
}

function montrerFin() {
  const v = E.vue || { partie: E.publique, moi: null };
  const p = v.partie, moi = v.moi;
  if (!p || p.phase !== 'fin' || $('.fin-ecran')) return;
  const camp = moi?.role ? E.roles[moi.role]?.camp : null;
  const gagnants = new Set(p.gagnants || p.joueurs.filter(j => E.roles[j.role]?.camp === p.vainqueur).map(j => j.id));
  const gagne = camp && gagnants.has(moi.id);
  const amour = p.vainqueur === 'amoureux', flute = p.vainqueur === 'flute', blanc = p.vainqueur === 'loupblanc';
  const d = document.createElement('div'); d.className = 'ecran-noir fin-ecran';
  d.innerHTML = `<div class="fin">
    <div class="emblème-fin">${art.carteRole(blanc ? 'loupblanc' : flute ? 'flute' : amour ? 'cupidon' : p.vainqueur === 'loups' ? 'loup' : 'villageois', '')}</div>
    ${camp ? `<div class="resultat ${gagne ? 'victoire' : 'defaite'}">${gagne ? 'Victoire' : 'Défaite'}</div>` : `<div class="resultat victoire">${blanc ? 'Le loup blanc triomphe' : flute ? 'Le joueur de flûte triomphe' : amour ? 'Les amoureux triomphent' : p.vainqueur === 'loups' ? 'La meute triomphe' : 'Le village est sauvé'}</div>`}
    <div class="sous">${blanc ? 'Il a dévoré tout le monde, loups compris.' : flute ? 'Tout le village est envoûté par sa mélodie.' : amour ? 'Les deux amoureux sont les derniers survivants.' : p.vainqueur === 'loups' ? 'Les loups-garous ont dévoré le village.' : 'Tous les loups ont été démasqués.'}</div>
    ${p.recap && E.mode !== 'obs' ? `<button class="btn grand b-recap" data-f="recap">${art.icone('parchemin')} Voir le récap de la partie</button>` : ''}
    <div class="equipe">${p.joueurs.map((j, i) => `<div class="qui ${gagnants.has(j.id) ? 'gagnant' : ''} ${j.vivant ? '' : 'mort'}" style="animation-delay:${i * 0.08}s"><span class="perso ${j.vivant ? (gagnants.has(j.id) ? 'exp-rire' : 'exp-triste') : 'mort'}">${perso(j.id, j.apparence)}</span><span class="carte-fin" style="animation-delay:${0.4 + i * 0.08}s">${j.role ? art.carteRole(j.role, E.roles[j.role]?.nom || '', null, true) : art.dosCarte(true)}</span><span class="nom-fin">${h(j.nom)}${p.amoureux?.includes(j.id) ? ` <b class="coeur-fin">${art.icone('coeur')}</b>` : ''}</span><em>${h(E.roles[j.role]?.nom || '')}</em></div>`).join('')}</div>
    ${p.finPhase ? `<div class="retour-salon">Retour au salon dans <b data-retour>${Math.max(0, Math.ceil((p.finPhase - Date.now() - (E.decalage || 0)) / 1000))}</b> s</div>` : ''}
    ${E.mode === 'obs' ? '' : `<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
      ${moi?.estHote ? '<button class="btn braise" data-f="rejouer">Rejouer avec les mêmes</button><button class="btn" data-f="renouveler">Nouveaux joueurs</button>' : ''}
      <button class="btn clair" data-f="fermer">Voir la place</button></div>`}
  </div>`;
  document.body.append(d);
  if (gagne || !camp) confettis();
  // Compte à rebours du retour au salon
  const tic = setInterval(() => { const b = $('[data-retour]', d); if (!b || !d.isConnected) return clearInterval(tic); b.textContent = Math.max(0, Math.ceil((p.finPhase - Date.now() - (E.decalage || 0)) / 1000)); }, 500);
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-f]')?.dataset.f; if (!a) return;
    if (a === 'fermer') { E.finFermee = true; d.remove(); return; }
    if (a === 'recap') return ouvrirRecap(p.recap);
    const r = await faire('hote', { action: a }); if (r.ok) d.remove();
  });
}

// ================= Récap de fin de partie =================
// Le serveur n'envoie le récap (actions secrètes comprises) qu'en phase « fin ». La fenêtre garde sa propre copie :
// si le retour automatique au salon arrive pendant la lecture, elle reste ouverte jusqu'à ce qu'on la ferme.
const CAUSES_RECAP = { loups: 'dévoré par les loups', gml: 'dévoré par le grand méchant loup', loupblanc: 'dévoré par le loup blanc', tetanos: 'mort du tétanos', poison: 'empoisonné par la sorcière', vote: 'éliminé par le village', abandon: 'a quitté la partie', expulsion: 'expulsé de la partie', nuit: 'mort pendant la nuit' };
const VAINQUEURS_RECAP = { village: ['villageois', 'Le village'], loups: ['loup', 'La meute'], amoureux: ['cupidon', 'Les amoureux'], flute: ['flute', 'Le joueur de flûte'], loupblanc: ['loupblanc', 'Le loup blanc'] };

function recapHTML(r) {
  const J = new Map(r.joueurs.map(j => [j.id, j]));
  const nomRole = (role) => E.roles[role]?.nom || '';
  const nom = (id) => h(J.get(id)?.nom || 'Un joueur');
  const n = (id) => `<b class="rc-nom">${nom(id)}</b>`;
  const liste = (ids = []) => { const t = ids.map(n); return t.length > 1 ? t.slice(0, -1).join(', ') + ' et ' + t.at(-1) : t.join(''); };
  const tag = (role) => role ? `<span class="rc-role">${h(nomRole(role))}</span>` : '';
  const carte = (role, crane = false) => `<span class="rc-carte">${role ? art.carteRole(role, nomRole(role), null, true) : art.dosCarte(true)}${crane ? `<span class="rc-crane">${art.icone('crane')}</span>` : ''}</span>`;
  const ico = (nomIco, cls = '') => `<span class="rc-ico ${cls}">${art.icone(nomIco)}</span>`;
  const ligne = (vis, texte, cls = '') => `<li class="rc-ligne ${cls}">${vis}<div class="rc-txt">${texte}</div></li>`;
  const decompte = (f) => {
    const t = new Map();
    const ajouter = (id, poids, qui) => { const x = t.get(id) || { n: 0, qui: [] }; x.n += poids; x.qui.push(qui); t.set(id, x); };
    for (const v of f.votes || []) ajouter(v.pour, v.poids, nom(v.de) + (v.poids > 1 ? ' <i>(maire, ×2)</i>' : ''));
    if (f.corbeau) ajouter(f.corbeau, 2, '<i>corbeau +2</i>');
    const rangs = [...t].sort((a, b) => b[1].n - a[1].n);
    if (!rangs.length) return '<div class="rc-detail">Personne n\'a voté.</div>';
    return `<ul class="rc-decompte">${rangs.map(([id, x]) => `<li><span class="rc-voix">${x.n}</span><span>${n(id)} <span class="rc-qui">← ${x.qui.join(', ')}</span></span></li>`).join('')}</ul>`
      + (f.absents?.length ? `<div class="rc-detail">Sans vote : ${f.absents.map(nom).join(', ')}</div>` : '');
  };
  const fait = (f) => {
    switch (f.k) {
      case 'aube': return '<li class="rc-sep">À l\'aube</li>';
      case 'voleur': return ligne(carte('voleur'), `${n(f.qui)} vole la carte de ${n(f.cible)} et devient ${tag(f.role)}`);
      case 'voleur-passe': return ligne(carte('voleur'), `${n(f.qui)} ne vole aucune carte`);
      case 'cupidon': return ligne(carte('cupidon'), `${n(f.qui)} unit ${liste(f.cibles)} <span class="rc-coeur">${art.icone('coeur')}</span>`);
      case 'modele': return ligne(carte('enfant'), `${n(f.qui)} choisit ${n(f.cible)} comme modèle`);
      case 'protege': return ligne(carte('salvateur'), `${n(f.qui)} protège ${n(f.cible)}`);
      case 'voyante': return ligne(carte('voyante'), `${n(f.qui)} sonde ${n(f.cible)} : ${tag(f.role)}`);
      case 'renard': return ligne(carte('renard'), `${n(f.qui)} flaire ${liste(f.cibles)} : ${f.ok ? 'un loup s\'y cache' : 'aucun loup, il perd son flair'}`);
      case 'loups': {
        const pl = (f.cibles?.length || 0) > 1;
        return ligne(carte('loup'), `${pl ? `Les loups (${liste(f.cibles)})` : `Le loup ${liste(f.cibles)}`} ${f.cible ? `${pl ? 'choisissent' : 'choisit'} ${n(f.cible)}` : `${pl ? 'ne choisissent' : 'ne choisit'} aucune victime`}`);
      }
      case 'gml': return ligne(carte('gml'), `${n(f.qui)} dévore aussi ${n(f.cible)}`);
      case 'loupblanc': return ligne(carte('loupblanc'), `${n(f.qui)} s'attaque à ${n(f.cible)}, un loup de la meute`);
      case 'infection': return ligne(carte('loupnoir'), `${n(f.qui)} infecte ${n(f.cible)}, qui rejoint la meute`);
      case 'corbeau': return ligne(carte('corbeau'), `${n(f.qui)} désigne ${n(f.cible)} (+2 voix au vote)`);
      case 'sauve': return ligne(carte('sorciere'), `${n(f.qui)} sauve ${n(f.cible)} avec sa potion de vie`);
      case 'poison': return ligne(carte('sorciere'), `${n(f.qui)} empoisonne ${n(f.cible)}`);
      case 'flute': return ligne(carte('flute'), `${n(f.qui)} envoûte ${liste(f.cibles)}`);
      case 'protection': return ligne(ico('ok', 'bon'), `${n(f.cible)} était protégé : l'attaque échoue`);
      case 'ancien': return ligne(carte('ancien'), `${n(f.cible)} résiste à l'attaque des loups`);
      case 'tetanos': return ligne(carte('chevalier'), `L'épée rouillée de ${n(f.qui)} blesse ${n(f.cible)}, qui mourra du tétanos`);
      case 'personne': return ligne(ico('soleil', 'bon'), 'Personne n\'est mort cette nuit');
      case 'mort': {
        const cause = f.cause === 'chasseur' ? `abattu par ${n(f.qui)}` : f.cause === 'chagrin' ? `mort de chagrin après ${n(f.qui)}` : (CAUSES_RECAP[f.cause] || 'mort');
        return ligne(carte(f.role, true), `${n(f.cible)} ${tag(f.role)} <span class="rc-cause">${cause}</span>`, 'mort');
      }
      case 'enfant-loup': return ligne(carte('enfant'), `Son modèle ${n(f.cible)} est mort : ${n(f.qui)} rejoint la meute`);
      case 'pouvoirs': return ligne(carte('ancien'), 'Le village a tué l\'Ancien : les villageois perdent leurs pouvoirs');
      case 'ours': return ligne(carte('ours'), `L'ours de ${n(f.qui)} ${f.ok ? 'grogne : un loup est tout proche' : 'reste calme'}`);
      case 'election': return ligne(ico('couronne', 'ambre'), `<div>${f.cible ? `${n(f.cible)} ${f.ok ? 'est désigné maire par le sort' : 'est élu maire'}` : 'Aucun maire élu'}</div>${f.votes?.length ? decompte(f) : ''}`, 'bloc');
      case 'succession': return ligne(ico('couronne', 'ambre'), f.ok ? `Le sort désigne ${n(f.cible)} comme nouveau maire` : `${n(f.qui)} transmet l'écharpe de maire à ${n(f.cible)}`);
      case 'vote': return ligne(ico('vote', 'ambre'), `<div class="rc-titre-vote">Vote du village${f.egalite ? ' <span class="rc-badge">Égalité</span>' : ''}</div>${decompte(f)}${f.ok ? '<div class="rc-detail">Égalité départagée par le sort.</div>' : ''}`, 'bloc');
      case 'bouc': return ligne(carte('bouc'), `Égalité : ${n(f.cible)}, le bouc émissaire, est sacrifié`);
      case 'idiot': return ligne(carte('idiot'), `${n(f.cible)} est l'Idiot du village : épargné, il ne vote plus`);
      case 'epargne': return ligne(ico('main'), 'Personne n\'est éliminé');
      case 'tir-rate': return ligne(carte('chasseur'), `${n(f.qui)} ne tire sur personne`);
      default: return '';
    }
  };
  const [embleme, titre] = VAINQUEURS_RECAP[r.vainqueur] || VAINQUEURS_RECAP.village;
  const joueurs = [...r.joueurs].sort((a, b) => b.gagnant - a.gagnant);
  return `<header class="rc-haut">
      <div class="rc-vainqueur"><span class="rc-embleme">${art.carteRole(embleme, '', null, true)}</span>
        <div><div class="rc-sur">Victoire</div><div class="rc-gagnant">${titre}</div><div class="rc-sous">${r.nuits} nuit${r.nuits > 1 ? 's' : ''} · ${r.joueurs.length} joueurs</div></div></div>
      <button class="btn-ico rc-fermer" data-f="fermer" title="Fermer" aria-label="Fermer">${art.icone('croix')}</button>
    </header>
    <div class="rc-corps">
      <h3 class="rc-h">Composition</h3>
      <ul class="rc-compo">${joueurs.map(j => `<li class="rc-joueur ${j.gagnant ? 'gagnant' : ''} ${j.vivant ? '' : 'mort'}">${carte(j.role)}
        <div><div class="rc-jn">${h(j.nom)}</div><div class="rc-jr">${j.roleDepart && j.roleDepart !== j.role ? `${h(nomRole(j.roleDepart))} → ` : ''}${h(nomRole(j.role))}</div></div>
        <span class="rc-marques">${r.maire === j.id ? `<span title="Maire">${art.icone('couronne')}</span>` : ''}${r.amoureux?.includes(j.id) ? `<span class="rc-coeur" title="Amoureux">${art.icone('coeur')}</span>` : ''}${j.gagnant ? `<span class="rc-trophee" title="Gagnant">${art.icone('trophee2')}</span>` : ''}${j.vivant ? '' : `<span class="rc-mort" title="Mort">${art.icone('crane')}</span>`}</span></li>`).join('')}</ul>
      <h3 class="rc-h">Déroulé</h3>
      <ol class="rc-chrono">${r.tours.map(t => `<li class="rc-tour ${t.moment}"><div class="rc-tour-tete">${art.icone(t.moment === 'nuit' ? 'lune' : 'soleil')}<span>${t.moment === 'nuit' ? 'Nuit' : 'Jour'} ${t.n}</span></div>
        <ul class="rc-lignes">${t.faits.map(fait).join('')}</ul></li>`).join('')}
        <li class="rc-tour fin"><div class="rc-tour-tete">${art.icone('trophee2')}<span>${titre} l'emporte</span></div></li></ol>
    </div>`;
}

function ouvrirRecap(r) {
  if (!r || $('.recap-fond')) return;
  const f = document.createElement('div'); f.className = 'modale-fond recap-fond';
  f.innerHTML = `<div class="modale recap" role="dialog" aria-modal="true" aria-label="Récap de la partie">${recapHTML(r)}</div>`;
  const touche = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); } };
  const fermer = () => { f.remove(); removeEventListener('keydown', touche, true); };
  addEventListener('keydown', touche, true);
  f.addEventListener('click', (e) => { if (e.target === f || e.target.closest('[data-f=fermer]')) fermer(); });
  document.body.append(f);
  $('.rc-fermer', f)?.focus({ preventScroll: true });
}

function confettis() {
  const couleurs = ['#ffb547', '#ff7a3d', '#8b6cff', '#35d48f', '#4da3ff', '#ff4d5e', '#fff3c4'];
  for (let i = 0; i < 90; i++) {
    const c = document.createElement('i'); c.className = 'confetti';
    c.style.left = Math.random() * 100 + 'vw'; c.style.background = couleurs[i % couleurs.length];
    c.style.setProperty('--dx', (Math.random() * 200 - 100) + 'px'); c.style.setProperty('--r', (Math.random() * 900 - 450) + 'deg');
    c.style.animationDuration = (2.4 + Math.random() * 2.2) + 's'; c.style.animationDelay = Math.random() * .8 + 's';
    document.body.append(c); setTimeout(() => c.remove(), 6000);
  }
}

// ================= Modales =================
async function modaleTelephone() {
  if (!E.code) return;
  const r = await api('/api/lien-telephone', { code: E.code }).catch(e => { toast(e.message, true); return null; });
  if (!r) return;
  const f = document.createElement('div'); f.className = 'modale-fond';
  f.innerHTML = `<div class="modale verre" style="text-align:center"><h2>Écran privé</h2>
    <p>Scanne ce code avec ton téléphone. Ton rôle et tes actions secrètes s'y afficheront, hors de la capture de ton stream.</p>
    <div class="qr">${r.qr}</div><p class="petit">Le code est valable 5 minutes et ne sert qu'une fois. Ne le montre pas en live.</p>
    <div class="actions" style="justify-content:center"><button class="btn clair" data-a="copier">Copier le lien</button><button class="btn" data-a="ok">Fermer</button></div></div>`;
  document.body.append(f);
  f.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'copier') { navigator.clipboard.writeText(r.url).catch(() => {}); toast('Lien copié.'); }
    if (a === 'ok' || e.target === f) f.remove();
  });
}

async function modaleReglages() {
  const v = E.vocal; const vr = v?.r || memo('voix', { micOuvert: true, ptt: false, touche: 'KeyV', bruit: true, echo: true, general: 1, entree: '', sortie: '' });
  const { entrees, sorties } = await peripheriques();
  const f = document.createElement('div'); f.className = 'modale-fond';
  const nomTouche = (c) => c.replace(/^Key|^Digit/, '');
  f.innerHTML = `<div class="modale verre"><h2>Réglages</h2>
    <div class="section"><h3>${art.icone('micro')} Vocal</h3>
      <div class="champ"><span>Test du micro</span><div class="niveau"><i id="niveau"></i></div><button class="btn mini clair" data-a="test" style="margin-top:6px;justify-self:start">${art.icone('micro')} Tester (tu t'entends en retour)</button></div>
      <label class="champ"><span>Volume général</span><input type="range" min="0" max="1" step=".05" value="${vr.general}" data-v="general"></label>
      <label class="interrupteur"><span>Suppression du bruit</span><input type="checkbox" data-v="bruit" ${vr.bruit ? 'checked' : ''}></label>
      <label class="interrupteur"><span>Annulation de l'écho</span><input type="checkbox" data-v="echo" ${vr.echo ? 'checked' : ''}></label>
      <label class="interrupteur"><span>Appuyer pour parler</span><input type="checkbox" data-v="ptt" ${vr.ptt ? 'checked' : ''}></label>
      <div class="compo ligne" ${vr.ptt ? '' : 'hidden'} id="ligne-touche"><span>Touche</span><button class="btn mini clair" data-a="touche">${h(nomTouche(vr.touche))}</button></div>
    </div>
    <div class="section"><h3>${art.icone('volume')} Sons</h3>
      <label class="champ"><span>Narrateur</span><input type="range" min="0" max="1" step=".05" value="${E.prefs.narrateur}" data-p="narrateur"></label>
      <div class="ligne-reglage"><span>Voix du conteur</span><span class="segment">${[['homme', 'Homme'], ['femme', 'Femme']].map(([k, t]) => `<button type="button" data-conteur="${k}" class="${(E.prefs.voixConteur || 'homme') === k ? 'actif' : ''}">${t}</button>`).join('')}</span></div>
      <label class="champ"><span>Effets et ambiance</span><input type="range" min="0" max="1" step=".05" value="${E.prefs.effets}" data-p="effets"></label></div>
    <div class="section"><h3>${art.icone('ecran')} Diffusion</h3>
      <label class="interrupteur"><span>Mode Streamer (masque rôle, secrets et liens)</span><input type="checkbox" data-p="streamer" ${E.prefs.streamer ? 'checked' : ''}></label>
      ${E.code ? `<button class="btn mini clair" data-a="tel">${art.icone('tel')} Écran privé sur téléphone</button>` : ''}</div>
    ${E.moi ? `<div class="section"><h3>Compte</h3>
      <p class="petit compte-ligne">${{ discord: `${logoDiscord()} Connecté avec Discord${E.moi.discord ? ` (@${h(E.moi.discord)})` : ''}`, google: `${logoGoogle()} Compte Google${E.moi.email ? ` (${h(masquerEmail(E.moi.email))})` : ''}`,
        email: `${ICONE_EMAIL} Compte e-mail (${h(masquerEmail(E.moi.email || ''))})`, invite: 'Compte invité : ta progression reste sur cet appareil.' }[E.moi.fournisseur] || ''}
        ${E.moi.fournisseur !== 'discord' && E.moi.discord ? `<br>${logoDiscord()} Discord lié (@${h(E.moi.discord)})` : ''}</p>
      <div class="boutons-compte">
        ${E.moi.fournisseur === 'invite' ? `<button class="btn mini braise" data-a="compte">${ICONE_EMAIL} Créer un compte</button>` : ''}
        ${!E.moi.discord && E.discordDispo ? `<button class="btn mini discord" data-a="lier">${logoDiscord('', true)} Lier Discord</button>` : ''}
        ${E.moi.fournisseur === 'invite' && E.googleDispo ? `<button class="btn mini google" data-a="google">${logoGoogle()} Continuer avec Google</button>` : ''}
        ${E.moi.fournisseur !== 'discord' ? '<button class="btn mini clair" data-a="pseudo">Changer de pseudo</button>' : ''}
        ${E.moi.discord ? '<button class="btn mini clair" data-a="dissocier">Dissocier Discord</button>' : ''}
        <button class="btn mini sang" data-a="deco">${art.icone('porte')} Se déconnecter</button></div></div>` : ''}
    <div class="actions"><button class="btn" data-a="ok">Fermer</button></div><p class="credits">${h(art.CREDITS)}</p></div>`;
  document.body.append(f);
  let test = null, boucle = null;
  const majNiveau = () => { const n = E.vocal?.actif ? E.vocal.niveau : test?.niveau || 0; const i = $('#niveau', f); if (i) i.style.width = Math.round(n * 100) + '%'; };
  boucle = setInterval(majNiveau, 60);
  const appliquerVoix = async (o) => {
    if (E.vocal) { if ('entree' in o) await E.vocal.entree(o.entree); else if ('sortie' in o) await E.vocal.sortie(o.sortie); else if ('general' in o) E.vocal.general(o.general); else await E.vocal.options(o); }
    else garder('voix', { ...vr, ...o });
    Object.assign(vr, o);
  };
  f.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.v === 'general') { appliquerVoix({ general: +t.value }); sons.volumes({ general: +t.value }); }
    if (t.dataset.p === 'narrateur' || t.dataset.p === 'effets') { E.prefs[t.dataset.p] = +t.value; sauverPrefs(); }
  });
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.v === 'entree' || t.dataset.v === 'sortie') appliquerVoix({ [t.dataset.v]: t.value });
    if (['bruit', 'echo', 'ptt'].includes(t.dataset.v)) { appliquerVoix({ [t.dataset.v]: t.checked }); if (t.dataset.v === 'ptt') $('#ligne-touche', f).hidden = !t.checked; }
    if (t.dataset.p === 'streamer') { E.prefs.streamer = t.checked; sauverPrefs(); if (E.vue) majPartie(); }
  });
  f.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const conteur = e.target.closest('[data-conteur]')?.dataset.conteur;
    if (conteur) {
      E.prefs.voixConteur = conteur; sauverPrefs();
      for (const b of f.querySelectorAll('[data-conteur]')) b.classList.toggle('actif', b.dataset.conteur === conteur);
      sons.narrer('nuit', 'La nuit tombe sur le village. Tout le monde ferme les yeux.'); // aperçu de la voix
      return;
    }
    if (e.target === f || a === 'ok') { clearInterval(boucle); test?.stop(); f.remove(); return; }
    if (a === 'test') {
      const bouton = e.target.closest('[data-a]');
      if (test) { test.stop(); test = null; bouton.innerHTML = `${art.icone('micro')} Tester (tu t'entends en retour)`; return; }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: vr.entree ? { exact: vr.entree } : undefined, noiseSuppression: true, echoCancellation: true, autoGainControl: false } });
        const c = new AudioContext(), an = c.createAnalyser(); const b = new Float32Array(512);
        // Même traitement que dans le vocal (amplification + compresseur) : tu t'entends comme les autres t'entendent
        const src = c.createMediaStreamSource(new MediaStream([Vocal.prototype.traiter.call({}, s)]));
        src.connect(an);
        // Retour : tu entends ta propre voix (léger décalage pour éviter l'effet Larsen)
        const retard = c.createDelay(1); retard.delayTime.value = 0.18; const g = c.createGain(); g.gain.value = 0.9;
        src.connect(retard); retard.connect(g);
        const sortie = c.createMediaStreamDestination(); g.connect(sortie);
        const lecteur = new Audio(); lecteur.srcObject = sortie.stream;
        if (vr.sortie && lecteur.setSinkId) await lecteur.setSinkId(vr.sortie).catch(() => {});
        lecteur.play().catch(() => {});
        test = { niveau: 0, stop: () => { lecteur.pause(); lecteur.srcObject = null; s.getTracks().forEach(t => t.stop()); c.close(); } };
        bouton.innerHTML = `${art.icone('croix')} Arrêter le test`;
        const lire = () => { if (!test) return; an.getFloatTimeDomainData(b); let x = 0; for (const v of b) x += v * v; test.niveau = Math.min(1, Math.sqrt(x / b.length) * 6); requestAnimationFrame(lire); }; lire();
      } catch { toast("Autorise l'accès au micro pour le tester.", true); }
    }
    if (a === 'touche') { e.target.textContent = 'Appuie sur une touche…'; addEventListener('keydown', function k(ev) { ev.preventDefault(); appliquerVoix({ touche: ev.code }); e.target.textContent = nomTouche(ev.code); removeEventListener('keydown', k); }); }
    if (a === 'tel') { f.remove(); clearInterval(boucle); modaleTelephone(); }
    if (a === 'dissocier') { if (!confirm(E.moi.fournisseur === 'discord' ? 'Dissocier ton compte Discord ? Tu garderas tes statistiques en compte invité.' : 'Dissocier ton compte Discord ?')) return; const r = await api('/api/discord/dissocier', {}); E.moi = r.utilisateur; toast('Compte Discord dissocié.'); f.remove(); route(); }
    if (a === 'lier') location.href = '/auth/discord?suite=' + encodeURIComponent(location.pathname);
    if (a === 'google') location.href = '/auth/google?suite=' + encodeURIComponent(location.pathname);
    if (a === 'compte') { clearInterval(boucle); test?.stop(); f.remove(); modaleCompte(); }
    if (a === 'pseudo') { clearInterval(boucle); test?.stop(); f.remove(); changerPseudo(); }
    if (a === 'deco') { await api('/api/deconnexion', {}); quitterPartieLocale(true); E.socket?.disconnect(); E.socket = null; E.moi = null; f.remove(); aller('/'); }
  });
}

// ================= Overlay OBS =================
function pageObs(code, params, jetonPerso = null) {
  E.mode = 'obs'; E.code = code; E.sonObs = params.get('son') === '1';
  const transparent = params.get('fond') === 'transparent';
  document.body.className = 'obs jour' + (transparent ? ' transparent' : '');
  if (!transparent) $('#fond').innerHTML = art.scene();
  app.innerHTML = `<div class="obs-racine"><div class="table" id="table" style="${transparent ? 'top:auto;height:380px;bottom:70px' : ''}">${transparent ? '' : `<div class="feu-centre">${art.feu()}</div>`}</div>
    <div id="enseigne"></div><div class="obs-annonce sous-titre"></div><div class="obs-chat verre" id="obs-chat" hidden><div class="fil" id="obs-fil"></div></div></div>`;
  const ajuster = () => { $('.obs-racine').style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 1080)})`; };
  addEventListener('resize', ajuster); ajuster();
  E.place?.detruire(); E.place = transparent ? null : new Place($('#table'));
  const s = connecterSocket();
  const erreurObs = (r) => { if (!r?.ok) app.innerHTML = `<p style="color:#fff;padding:20px">${h(r?.erreur || 'Lien OBS invalide')}</p>`; };
  if (jetonPerso) {
    // Lien permanent : le serveur indique la partie du streamer, et la change quand il en rejoint une autre
    s.off('obs-code'); s.on('obs-code', ({ code: c }) => {
      if (c === E.code) return;
      E.code = c; E.publique = null; E.hudCle = null; E.debutPhase = { cle: null, t: 0 }; E.finFermee = false;
      $('.fin-ecran')?.remove(); $$('#table .joueur').forEach(el => el.remove()); $('#enseigne').innerHTML = '';
    });
    s.on('connect', () => s.emit('obs-perso', { jeton: jetonPerso }, erreurObs));
  } else s.on('connect', () => s.emit('obs', { code, cle: params.get('cle') }, erreurObs));
  boucleTemps();
  api('/api/moi').then(r => { E.roles = r.roles; });
}
function majObs() {
  const p = E.publique; if (!p || !$('.obs-racine')) return;
  const cle = p.phase + (p.etape || '') + p.tour;
  if (E.debutPhase.cle !== cle) { E.debutPhase = { cle, t: Date.now() + E.decalage }; E.parlent.clear(); }
  const transparent = document.body.classList.contains('transparent');
  document.body.className = 'obs en-jeu ' + (p.phase === 'nuit' ? 'nuit' : 'jour') + (transparent ? ' transparent' : '');
  E.vue = null;
  // L'overlay réutilise l'enseigne et la table avec la vue publique uniquement.
  const vueObs = { partie: { ...p, action: null, reglages: { maxJoueurs: p.joueurs.length } }, moi: null };
  const cleHud = [p.phase, p.etape, p.tour, p.joueurs.length, !!p.finPhase].join('|');
  if (E.hudCle !== cleHud) { E.hudCle = cleHud; $('#enseigne').innerHTML = hudHTML(vueObs.partie, true); }
  if (transparent) {
    const t = $('#table'); const n = p.joueurs.length;
    majTable(t, vueObs);
    $$('.joueur', t).forEach((el, i) => { el.style.left = `${((i + 0.5) / n) * 100}%`; el.style.top = '96%'; });
  } else majTable($('#table'), vueObs);
  // Chat public : visible le jour, masqué la nuit
  const chat = $('#obs-chat'); const msgs = p.messages || [];
  chat.hidden = p.phase === 'nuit' || !msgs.length;
  if (!transparent) $('.obs-racine').classList.toggle('avec-chat', !chat.hidden);
  const derniers = msgs.at(-1)?.id || 0;
  if (!chat.hidden && E.obsDernierMsg !== derniers) {
    E.obsDernierMsg = derniers;
    const avatars = Object.fromEntries(p.joueurs.map(j => [j.id, j]));
    const fil = $('#obs-fil'); fil.innerHTML = msgs.slice(-14).map(m => ligneMessage(m, avatars)).join(''); fil.scrollTop = fil.scrollHeight;
  }
  if (p.phase === 'fin' && !$('.fin-ecran')) setTimeout(montrerFin, 3000);
  if (p.phase !== 'fin') $('.fin-ecran')?.remove();
}

// ================= Vue privée (téléphone) =================
async function pagePrive(code, t) {
  E.mode = 'prive'; E.code = code;
  document.body.className = 'nuit';
  $('#fond').innerHTML = art.scene();
  try {
    if (t) { await api('/api/telephone', { t }); history.replaceState({}, '', '/prive/' + code); }
    await chargerMoi();
    if (!E.moi) throw new Error('Scanne à nouveau le QR code depuis ton ordinateur.');
  } catch (e) { app.innerHTML = `<section class="prive"><div class="verre panneau"><h2>Écran privé</h2><p>${h(e.message)}</p></div></section>`; return; }
  connecterSocket();
  app.innerHTML = `<section class="prive" id="prive"><div class="entete-p">${art.logo()}<span class="petit" style="color:var(--verre-3)">Écran privé</span></div><div id="prive-contenu"></div></section>`;
  const entrer = async () => { const r = await emettre('rejoindre', { code, prive: true }); if (!r.ok) $('#prive-contenu').innerHTML = `<div class="verre panneau">${h(r.erreur)}</div>`; };
  E.socket.on('connect', entrer);
  boucleTemps();
}
function majPrive() {
  const c = $('#prive-contenu'); if (!c || !E.vue) return;
  const { partie: p, moi } = E.vue;
  const cle = p.phase + (p.etape || '') + p.tour;
  if (E.debutPhase.cle !== cle) { E.debutPhase = { cle, t: Date.now() + E.decalage }; E.selection = null; }
  document.body.className = p.phase === 'nuit' ? 'nuit' : 'jour';
  const a = p.action;
  const nom = (id) => p.joueurs.find(j => j.id === id)?.nom || '?';
  let titre = NOMS_PHASES[p.phase]?.[0] || ''; if (p.phase === 'nuit') titre = `Nuit ${p.tour} — ${ETAPES[p.etape] || 'Le village dort'}`;
  let action = '';
  if (a) {
    const libelles = { voter: 'Vote contre…', voir: 'Découvre le rôle de…', mordre: 'Dévore…', tirer: 'Tire sur…', unir: 'Unis deux amoureux…', proteger: 'Protège…', marquer: 'Désigne un suspect…', voler: 'Vole la carte de…', infecter: 'Infecte…', charmer: 'Envoûte…' };
    const type = E.selection === 'poison' ? 'poison' : a.type;
    const liste = a.type !== 'sorciere' || E.selection === 'poison';
    action = `<div class="verre panneau"><h3>${a.type === 'sorciere' ? (a.victime ? `Les loups ont attaqué ${h(nom(a.victime))}` : "Personne n'a été attaqué") : libelles[a.type]}</h3>
      ${a.type === 'sorciere' ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${a.potions.vie ? '<button class="btn mini mousse" data-s="soigner">Potion de vie</button>' : ''}${a.potions.mort ? `<button class="btn mini sang" data-s="poison">${E.selection === 'poison' ? 'Annuler' : 'Potion de mort'}</button>` : ''}<button class="btn mini clair" data-s="passer">Ne rien faire</button></div>` : ''}
      ${liste ? `<div class="cibles" style="margin-top:10px">${a.cibles.map(id => { const j = p.joueurs.find(x => x.id === id); return `<button class="cible ${a.choix === id || a.choixMultiples?.includes(id) ? 'choisi' : ''}" data-cible="${id}" style="--couleur-cible:${COULEURS_ACTION[type]}">${avatarHTML(j)}${h(j.nom)}</button>`; }).join('')}</div>` : ''}</div>`;
  }
  const role = moi.role ? E.roles[moi.role] : null;
  const allies = estLoup(moi.role) ? p.joueurs.filter(j => estLoup(j.role) && j.id !== moi.id).map(j => j.nom) : [];
  c.innerHTML = `${hudHTML(p, false)}
    ${action}
    ${role ? `<div class="carte-grande">${art.carteRole(moi.role, role.nom, role.camp)}</div>
      <div class="verre panneau"><p style="margin:0">${h(role.pouvoir)}</p>${allies.length ? `<p class="italique" style="margin:8px 0 0">Ta meute : ${h(allies.join(', '))}</p>` : ''}
      ${p.potions && moi.role === 'sorciere' ? `<p class="petit">Potion de vie : ${p.potions.vie ? 'disponible' : 'utilisée'} · Potion de mort : ${p.potions.mort ? 'disponible' : 'utilisée'}</p>` : ''}
      ${!moi.vivant ? '<p class="italique">Tu es mort.</p>' : ''}</div>` : `<div class="verre panneau"><p style="margin:0">${p.phase === 'lobby' ? 'La partie n\'a pas encore commencé. Ton rôle apparaîtra ici.' : 'Tu ne joues pas cette partie.'}</p></div>`}
    ${p.secrets.length ? `<div class="verre panneau"><h3>Tes visions</h3>${p.secrets.map(s => `<p class="msg secret">${h(s.texte)}</p>`).join('')}</div>` : ''}`;
  c.onclick = (e) => {
    const cb = e.target.closest('[data-cible]'); const s = e.target.closest('[data-s]')?.dataset.s;
    if (cb) {
      const id = cb.dataset.cible;
      if (E.selection === 'poison') { E.selection = null; return faire('agir', { type: 'empoisonner', cible: id }); }
      if (a.type === 'voter' && a.choix === id) return faire('agir', { type: 'voter' });
      return faire('agir', { type: a.type, cible: id });
    }
    if (s === 'soigner') faire('agir', { type: 'soigner' });
    if (s === 'passer') { E.selection = null; faire('agir', { type: 'passer' }); }
    if (s === 'poison') { E.selection = E.selection === 'poison' ? null : 'poison'; majPrive(); }
  };
}

route();
