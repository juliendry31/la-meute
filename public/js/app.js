import * as art from './art.js';
import * as sons from './sons.js';
import { Vocal, peripheriques } from './voix.js';
import { perso, tete } from './perso.js';
import { ouvrirGarderobe, apparenceLocale, oublierApparenceLocale } from './editeur-perso.js';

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
  moi: null, discordDispo: false, roles: {}, socket: null, vue: null, publique: null,
  vocal: null, parlent: new Set(), code: null, decalage: 0, debutPhase: { cle: '', t: 0 },
  prefs: memo('prefs', { streamer: false, effets: 0.6, narrateur: 0.9, voixConteur: 'homme' }),
  onglet: 'village', lus: {}, finFermee: false, selection: null, mode: 'jeu',
};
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
  E.moi = r.utilisateur; E.discordDispo = r.discordDispo; E.roles = r.roles; E.stats = r.stats;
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

async function route() {
  fermerPopover();
  const p = location.pathname;
  const params = new URLSearchParams(location.search);
  if (params.get('erreur')) {
    toast(params.get('erreur') === 'discord-non-configure' ? "La connexion Discord n'est pas encore configurée sur ce serveur." : 'La connexion avec Discord a échoué. Réessaie.', true);
    history.replaceState({}, '', p);
  }
  let m;
  if ((m = p.match(/^\/obs\/([A-Z0-9]+)/i))) return pageObs(m[1].toUpperCase(), params);
  if ((m = p.match(/^\/prive\/([A-Z0-9]+)/i))) return pagePrive(m[1].toUpperCase(), params.get('t'));
  if (!document.querySelector('#fond .decor')) $('#fond').innerHTML = art.scene();
  if (!E.moi) await chargerMoi().catch(() => {});
  if (E.moi && !E.socket) connecterSocket();
  if ((m = p.match(/^\/join\/([A-Z0-9]+)/i))) return E.moi ? rejoindreParLien(m[1].toUpperCase()) : pageAccueil({ lien: m[1].toUpperCase() });
  if ((m = p.match(/^\/partie\/([A-Z0-9]+)/i))) return E.moi ? entrerPartie(m[1].toUpperCase()) : pageAccueil({ code: m[1].toUpperCase() });
  if (E.code && !p.startsWith('/partie')) quitterPartieLocale(true);
  if (p === '/classement') return pageClassement();
  return E.moi ? pageLobby() : pageAccueil({});
}

// ================= Accueil / connexion =================
async function pageAccueil({ lien, code }) {
  document.body.className = 'nuit';
  let resume = null;
  try {
    if (lien) resume = (await api('/api/invitation/' + lien)).resume;
    else if (code) resume = (await api('/api/partie/' + code)).resume;
  } catch (e) { if (lien || code) toast(e.message, true); }
  app.innerHTML = `<div class="voile"></div><section class="ecran accueil"><div class="accueil-colonne">
    ${art.logo('geant')}
    <p class="accroche">Une nuit de plus. Un loup de plus parmi vous.</p>
    <div class="defile-persos">${['Ambre', 'Basile', 'Céleste', 'Dorian', 'Elise'].map((n, i) => `<div class="perso ${i === 2 ? 'exp-coucou centre' : ''}">${i === 2 && apparenceLocale() ? perso('moi', apparenceLocale()) : perso('accueil-' + n)}</div>`).join('')}</div>
    ${resume ? `<div class="invitation-bandeau verre">${avatarHTML({ nom: resume.hote, avatar: resume.avatarHote, id: resume.hote })}
      <div><div class="petit">Tu es invité à rejoindre</div><div class="titre" style="font-size:22px">${h(resume.nom)}</div>
      <div class="petit">${resume.joueurs}/${resume.max} joueurs${resume.vocal ? ' · vocal' : ''}</div></div></div>` : ''}
    <div class="carte-connexion verre">
      <h2 style="text-align:center">Entrer au village</h2>
      ${E.discordDispo ? `<div style="margin-top:16px"><button class="btn discord plein grand" id="b-discord">${art.icone('discord')} Continuer avec Discord</button></div>
        <div class="ou">ou</div>` : '<div style="height:16px"></div>'}
      <form id="f-invite">
        <label class="champ"><span>Jouer en invité</span><input type="text" id="pseudo" maxlength="20" placeholder="Ton pseudo" autocomplete="nickname" required></label>
        <button class="btn braise plein grand" type="submit">${resume ? 'Rejoindre la partie' : 'Entrer'}</button>
      </form>
      <button class="btn clair plein b-mon-perso" type="button" id="b-mon-perso" style="margin-top:10px">Mon personnage</button>
    </div>
  </div></section>`;
  $('#pseudo').value = memo('dernier', { pseudo: '' }).pseudo || '';
  $('#b-discord')?.addEventListener('click', () => { location.href = '/auth/discord?suite=' + encodeURIComponent(location.pathname); });
  $('#b-mon-perso').addEventListener('click', () => ouvrirGarderobe());
  $('#f-invite').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pseudo = $('#pseudo').value.trim();
    try {
      const r = await api('/api/invite', { pseudo, apparence: apparenceLocale() || undefined });
      garder('dernier', { pseudo }); oublierApparenceLocale();
      E.moi = r.utilisateur; connecterSocket(); route();
    } catch (err) { toast(err.message, true); }
  });
}

function entete() {
  const u = E.moi;
  return `<header class="entete">${art.logo()}
    <div style="display:flex;gap:10px;align-items:center">
      <a href="/classement" data-lien class="btn mini clair">Classement</a>
      <button class="btn mini clair b-mon-perso" id="b-mon-perso" type="button">Mon personnage</button>
      <button class="profil-chip verre fonce" id="b-profil">${avatarHTML(u, 'avatar-moi')}<span><span class="nom">${h(u.nom)}</span><br>
        ${u.type === 'discord' ? `<span class="badge-discord">${art.icone('discord')} Discord</span>` : '<span class="badge-invite">Invité</span>'}</span></button>
    </div></header>`;
}
function brancherEntete() { $('#b-profil')?.addEventListener('click', () => modaleReglages()); $('#b-mon-perso')?.addEventListener('click', () => ouvrirGarderobe()); }

// ================= Lobby =================
let minuterieLobby = null;
async function pageLobby() {
  document.body.className = 'nuit';
  clearInterval(minuterieLobby);
  const filtre = memo('filtre', { v: 'toutes' }).v;
  app.innerHTML = `<div class="voile"></div><section class="ecran">${entete()}
  <div class="lobby">
    <div style="display:grid;gap:22px;align-content:start">
      <form class="panneau verre" id="f-creer">
        <h2>Créer une partie</h2>
        <div class="choix-type">
          <label><input type="radio" name="type" value="publique" checked><span><b>Partie publique</b><small>Tout le monde peut la rejoindre</small></span></label>
          <label><input type="radio" name="type" value="privee"><span><b>Partie privée</b><small>Seulement avec ton lien</small></span></label>
        </div>
        <button class="btn braise plein grand" type="submit">Allumer le feu</button>
      </form>
      <form class="panneau verre" id="f-code">
        <h3>Rejoindre avec un code</h3>
        <div class="ligne-code" style="margin-top:10px"><input type="text" id="code" maxlength="8" placeholder="CODE" autocomplete="off"><button class="btn">${art.icone('fleche', 'droite')}</button></div>
      </form>
    </div>
    <div class="panneau verre">
      <h2>Le village</h2>
      <div class="stats-village"><span class="stat"><b id="n-ligne">–</b> en ligne</span><span class="stat"><b id="n-cours">–</b> parties en cours</span>
        ${E.stats?.parties ? `<span class="stat"><b>${E.stats.victoires}</b> victoires sur ${E.stats.parties}</span>` : ''}</div>
      <div class="filtres segment" id="filtres">${[['toutes', 'Toutes'], ['vocal', 'Vocales'], ['texte', 'Textuelles'], ['ouvertes', 'Places libres']].map(([k, t]) => `<button type="button" data-f="${k}" class="${filtre === k ? 'actif' : ''}">${t}</button>`).join('')}</div>
      <ul class="registre" id="registre"><li class="vide" style="display:block">Chargement…</li></ul>
    </div>
  </div></section>`;
  brancherEntete();
  $('#f-creer').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const reglages = { nom: 'Partie de ' + E.moi.nom, vocal: true, publique: f.get('type') === 'publique', modeStreamer: !!E.prefs.streamer, admission: 'auto', maxJoueurs: 12 };
    const r = await faire('creer', { reglages });
    if (r.ok) aller('/partie/' + r.code);
  });
  $('#f-code').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#code').value.trim().toUpperCase(); if (c) aller('/partie/' + c); });
  $('#filtres').addEventListener('click', (e) => { const f = e.target.dataset.f; if (!f) return; garder('filtre', { v: f }); $$('#filtres button').forEach(b => b.classList.toggle('actif', b.dataset.f === f)); rafraichir(); });
  const rafraichir = async () => {
    if (!$('#registre')) return clearInterval(minuterieLobby);
    try {
      const r = await api('/api/parties');
      $('#n-ligne').textContent = r.enLigne; $('#n-cours').textContent = r.enCours;
      const f = memo('filtre', { v: 'toutes' }).v;
      const liste = r.parties.filter(p => f === 'vocal' ? p.vocal : f === 'texte' ? !p.vocal : f === 'ouvertes' ? p.phase === 'lobby' && p.joueurs < p.max : true);
      $('#registre').innerHTML = liste.length ? liste.map(p => `<li>${avatarHTML({ nom: p.hote, avatar: p.avatarHote, id: p.hote, apparence: p.apparenceHote })}
        <div><div class="nom-partie">${h(p.nom)}</div><div class="etiquettes">
          <span class="etiquette">${art.icone('gens')} ${p.joueurs}/${p.max}</span>
          <span class="etiquette">${art.icone(p.vocal ? 'micro' : 'bulle')} ${p.vocal ? 'Vocal' : 'Texte'}</span>
          ${p.phase !== 'lobby' ? '<span class="etiquette">En cours</span>' : ''}
          ${p.protegee ? `<span class="etiquette">${art.icone('cadenas')} Mot de passe</span>` : ''}
          ${p.streamer ? `<span class="etiquette">${art.icone('ecran')} Stream</span>` : ''}
          ${p.admission === 'manuelle' ? '<span class="etiquette">Sur validation</span>' : ''}
        </div></div>
        <a class="btn mini" href="/partie/${p.code}" data-lien>${p.phase === 'lobby' ? 'Rejoindre' : 'Regarder'}</a></li>`).join('')
        : `<li class="vide" style="display:block">Aucune partie publique pour l'instant.<br>Allume le premier feu de la soirée.</li>`;
    } catch {}
  };
  rafraichir(); minuterieLobby = setInterval(rafraichir, 5000);
}

async function pageClassement() {
  document.body.className = 'nuit';
  const r = await api('/api/classement').catch(() => ({ classement: [] }));
  app.innerHTML = `<div class="voile"></div><section class="ecran">${entete()}<div class="panneau verre" style="max-width:640px;margin:0 auto">
    <h2>Classement du village</h2><p class="petit">Les victoires de toutes les parties terminées.</p>
    <ul class="registre">${r.classement.map((u, i) => `<li>${avatarHTML({ nom: u.nom_affiche, avatar: u.avatar, id: u.id, apparence: u.apparence })}
      <div><div class="nom-partie">${i + 1}. ${h(u.nom_affiche)}</div><div class="petit">${u.parties} parties</div></div>
      <b class="titre" style="font-size:26px;color:var(--sang)">${u.victoires}</b></li>`).join('') || '<li class="vide" style="display:block">Aucune partie terminée pour le moment.</li>'}</ul>
    <a class="btn clair" href="/" data-lien>Retour</a></div></section>`;
  brancherEntete();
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
  if (prevenir && E.code) E.socket?.emit('quitter', {});
  E.vocal?.detruire(); E.vocal = null; E.code = null; E.vue = null; E.parlent.clear();
  sons.ambianceFeu(false);
}

function demander(titre, label, type = 'text') {
  return new Promise((res) => {
    const f = document.createElement('div'); f.className = 'modale-fond';
    f.innerHTML = `<form class="modale verre"><h2>${h(titre)}</h2><label class="champ"><span>${h(label)}</span><input type="${type}" required></label>
      <div class="actions"><button type="button" class="btn clair" data-a="annuler">Annuler</button><button class="btn braise">Valider</button></div></form>`;
    document.body.append(f); $('input', f).focus();
    $('form', f).addEventListener('submit', (e) => { e.preventDefault(); const v = $('input', f).value; f.remove(); res(v); });
    $('[data-a=annuler]', f).addEventListener('click', () => { f.remove(); res(null); });
  });
}

// ================= Écran de jeu =================
const NOMS_PHASES = {
  lobby: ['Rassemblement', 'Le feu attend ses villageois'], distribution: ['Distribution', 'Chacun découvre son rôle'],
  aube: ['Aube', 'Le village découvre la nuit passée'], chasseur: ['Dernière balle', 'Le chasseur vise…'],
  debat: ['Jour', 'Débattez : qui sont les loups ?'], vote: ['Jour', 'Le village vote'], verdict: ['Verdict', 'Le village a tranché'], fin: ['Fin de partie', ''],
};
const ETAPES = { cupidon: 'Cupidon décoche ses flèches', salvateur: 'Le salvateur veille', voyante: 'La voyante sonde les âmes', loups: 'Les loups chassent', corbeau: 'Le corbeau survole le village', sorciere: 'La sorcière prépare ses potions' };
const masque = () => E.prefs.streamer;
const enJeu = () => E.vue && !['lobby', 'fin'].includes(E.vue.partie.phase);

function montrerJeu() {
  app.innerHTML = `<div class="jeu">
    <div class="table" id="table"><div class="feu-centre">${art.feu()}</div></div>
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
  if (p.phase === 'debat' || p.phase === 'vote') titre = `Jour ${p.tour}`;
  if (p.phase === 'fin') sous = p.vainqueur === 'loups' ? 'La meute a gagné' : 'Le village a gagné';
  if (p.phase === 'lobby') sous = `${p.joueurs.length}${p.reglages?.maxJoueurs ? '/' + p.reglages.maxJoueurs : ''} joueurs autour du feu`;
  const mode = p.phase === 'nuit' ? 'nuit' : ['vote', 'verdict', 'chasseur'].includes(p.phase) ? 'vote' : 'jour';
  const ico = mode === 'nuit' ? 'lune' : mode === 'vote' ? 'vote' : p.phase === 'lobby' ? 'feu' : p.phase === 'fin' ? 'trophee2' : 'soleil';
  return `<div class="hud-phase verre ${mode}"><div class="icone-phase">${art.icone(ico)}</div>
    <div class="textes"><div class="phase">${h(titre)}</div><div class="sous">${h(sous)}</div></div>
    ${p.finPhase ? '<div class="chrono"><svg viewBox="0 0 50 50"><circle class="fond-anneau" cx="25" cy="25" r="21"/><circle class="reste" cx="25" cy="25" r="21" stroke-dasharray="131.95" stroke-dashoffset="0"/></svg><span class="temps"></span></div>' : ''}</div>`;
}
function majEnseigne() {
  const p = E.vue.partie;
  const cle = [p.phase, p.etape, p.tour, masque(), p.joueurs.length, !!p.finPhase].join('|');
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
    requestAnimationFrame(t);
  };
  requestAnimationFrame(t);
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
const COULEURS_ACTION = { voter: '#ff4d5e', mordre: '#ff3b3b', voir: '#8b6cff', tirer: '#ffb547', poison: '#35d48f', sorciere: '#35d48f', unir: '#ff6fa8', proteger: '#5db4ff', marquer: '#9fb0c8' };
const ICONES_ACTION = { voter: 'vote', mordre: 'crocs', voir: 'oeil', tirer: 'cible', poison: 'sorciere', unir: 'cupidon', proteger: 'salvateur', marquer: 'corbeau' };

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
  const taille = n <= 6 ? 156 : n <= 9 ? 138 : n <= 12 ? 120 : 104;
  const pos = positions(n);
  const action = moi && !(masque() && p.phase === 'nuit') ? p.action : null;
  const typeCible = E.selection === 'poison' ? 'poison' : action?.type;
  const cibles = new Set(action && (action.type !== 'sorciere' || E.selection === 'poison') ? action.cibles : []);
  const comptes = {}; for (const j of p.joueurs) if (j.vote) (comptes[j.vote] ||= []).push(j.nom);
  const loupsChoix = {}; for (const j of p.joueurs) if (j.choixLoup && !masque()) (loupsChoix[j.choixLoup] ||= []).push(j.nom);
  const nuit = p.phase === 'nuit';
  const voitLoups = moi && !masque() && (moi.role === 'loup' || (!moi.vivant && p.reglages?.mortsVoientRoles));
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
    const dort = nuit && j.vivant && !enAction && !(voitLoups && j.role === 'loup');
    const yeuxLoup = nuit && j.vivant && voitLoups && j.role === 'loup';
    el.classList.toggle('mort', !j.vivant); el.classList.toggle('absent', !j.connecte); el.classList.toggle('moi', estMoi);
    el.classList.toggle('ciblable', ciblable); el.classList.toggle('choisi', choisi);
    el.style.left = pos[i].x + '%'; el.style.top = pos[i].y + '%'; el.style.zIndex = String(Math.round(pos[i].y * 10));
    el.style.setProperty('--taille', taille + 'px'); el.style.setProperty('--couleur-cible', COULEURS_ACTION[typeCible] || '#ffb547');
    const pe = $('.perso', el);
    const cleApp = JSON.stringify(j.apparence || null);
    if (el.dataset.app === undefined) el.dataset.app = cleApp;
    else if (el.dataset.app !== cleApp) { el.dataset.app = cleApp; pe.innerHTML = perso(j.id, j.apparence); }
    const exp = [...pe.classList].filter(c => c.startsWith('exp-'));
    pe.className = 'perso' + (j.vivant ? '' : ' mort') + (dort ? ' dort' : '') + (yeuxLoup ? ' loup-nuit' : '') + (p.hoteId === j.id ? ' hote' : '') +
      (E.parlent.has(j.id) && j.vivant ? ' parle' : '') + (j.vote ? ' vise' : '') + (exp.length ? ' ' + exp.join(' ') : '');
    const votes = comptes[j.id] || [], loups = loupsChoix[j.id] || [];
    el.title = votes.length ? 'Votes : ' + votes.join(', ') : loups.length ? 'Choisi par : ' + loups.join(', ') : j.nom;
    const pastilles = `${role ? `<span class="pastille role-${role}" title="${h(E.roles[role]?.nom || '')}">${art.sigil(role)}</span>` : ''}${j.muet ? `<span class="pastille" title="Rendu muet par l'hôte">${art.icone('microOff')}</span>` : ''}${p.amoureux?.includes(j.id) && !masque() ? `<span class="pastille amoureux" title="Amoureux">${art.icone('coeur')}</span>` : ''}${p.idiots?.includes(j.id) ? `<span class="pastille" title="Ne vote plus">${art.icone('croix')}</span>` : ''}`;
    if ($('.pastilles', el).innerHTML !== pastilles) $('.pastilles', el).innerHTML = pastilles;
    const jetons = `${votes.length ? `<span class="compte">${votes.length}</span>` : ''}${loups.length ? `<span class="compte loup">${loups.length}</span>` : ''}`;
    if ($('.jetons', el).dataset.v !== jetons) { $('.jetons', el).innerHTML = jetons; $('.jetons', el).dataset.v = jetons; }
    const marque = choisi ? `<span class="cible-marque">${art.icone(ICONES_ACTION[typeCible] || 'cible')}</span>` : '';
    if ($('.marque', el).dataset.v !== marque) { $('.marque', el).innerHTML = marque; $('.marque', el).dataset.v = marque; }
    const nom = `${p.hoteId === j.id ? `<i class="couronne-nom" title="Chef de la partie">${art.icone('couronne')}</i>` : ''}${j.avatar ? avatarHTML(j) : ''}<span>${h(j.nom)}</span>${j.pret ? `<i class="pret-nom" title="Prêt">${art.icone('ok')}</i>` : ''}`;
    if ($('.etiquette-nom', el).dataset.v !== nom) { $('.etiquette-nom', el).innerHTML = nom; $('.etiquette-nom', el).dataset.v = nom; }
  });
  for (const el of racine.querySelectorAll('.joueur')) if (!presents.has(el.dataset.id)) { el.style.opacity = 0; setTimeout(() => el.remove(), 500); }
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
  pe.classList.forEach(c => c.startsWith('exp-') && pe.classList.remove(c));
  void pe.offsetWidth; pe.classList.add('exp-' + type);
  bulle(id, REACTIONS[type]); sons.sonInterface('survol');
  clearTimeout(pe._t); pe._t = setTimeout(() => pe.classList.remove('exp-' + type), 2600);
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
  else if (a?.type === 'unir') html = `<div><div class="texte">${a.choixMultiples?.length ? `Tu as choisi ${h(nom(a.choixMultiples[0]))}, choisis son amoureux` : 'Choisis deux joueurs qui tomberont amoureux'}</div><div class="detail">Tu peux te choisir toi-même. Clique à nouveau pour annuler.</div></div>`;
  else if (a?.type === 'proteger') html = `<div><div class="texte">Choisis le joueur à protéger cette nuit</div><div class="detail">Pas deux nuits de suite la même personne.</div></div>`;
  else if (a?.type === 'marquer') html = `<div><div class="texte">Désigne un suspect : il aura 2 voix contre lui demain</div></div><button class="btn mini clair" data-a="passer">Personne</button>`;
  else if (p.phase === 'nuit' && p.etape === 'loups' && moi.role === 'petitefille' && moi.vivant) html = `<div class="texte">${art.icone('petitefille')} Tu espionnes la meute : leur chat s'affiche dans l'onglet Meute</div>`;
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
  c.innerHTML = html ? `<div class="consigne verre" style="--couleur-consigne:${couleur}">${html}</div>` : '';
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
  const ico = m.genre === 'annonce' ? (['jour', 'debat', 'vote', 'verdict'].includes(m.cle) || m.cle?.startsWith('fin') ? 'soleil' : 'lune') : (ICONES_GENRE[m.genre] || 'feu');
  return `<div class="msg systeme ${m.genre || 'info'}">${art.icone(ico)}<span>${h(m.texte)}</span></div>`;
}
function ligneMessage(m, avatars) {
  if (m.systeme) return ligneSysteme(m);
  if (m.secret) return `<div class="msg secret">${art.icone('oeil')}<span>${h(m.texte)}</span></div>`;
  return `<div class="msg ${m.canal}">${avatarHTML(avatars[m.auteur] || { id: m.auteur, nom: m.nom })}<div class="bulle"><b>${h(m.nom)}</b>${h(m.texte)}</div></div>`;
}
function construireCote() {
  E.cleFil = null; E.filLibre = false;
  $('#cote').innerHTML = `<div class="onglets" id="onglets"></div><div class="carnet verre"><div class="fil" id="fil"></div><div class="reactions" id="reactions" hidden></div>
    <form class="saisie" id="f-chat"><input type="text" id="msg" maxlength="300" autocomplete="off"><button class="btn mini">${art.icone('fleche', 'droite')}</button></form>
    <div class="saisie canal" id="canal-ecriture" style="border:0;padding-top:0"></div></div>`;
  $('#f-chat').addEventListener('submit', async (e) => {
    e.preventDefault(); const t = $('#msg').value.trim(); if (!t) return;
    const r = await faire('chat', { texte: t }); if (r.ok) $('#msg').value = '';
  });
  $('#reactions').addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) faire('reaction', { type: b.dataset.r }); });
  $('#onglets').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; E.onglet = b.dataset.o; E.filLibre = false; majCote(); });
}
function majCote() {
  if (!$('#fil')) return;
  const { partie: p, moi } = E.vue;
  const msgs = p.messages;
  const canaux = ['village', ...['loups', 'morts'].filter(c => msgs.some(m => m.canal === c) || (c === 'loups' && moi.role === 'loup' && enJeu()) || (c === 'morts' && !moi.vivant && enJeu()))]
    .filter(c => !(masque() && c === 'loups' && moi.vivant));
  if (!canaux.includes(E.onglet)) E.onglet = 'village';
  const dernier = (c) => msgs.filter(m => m.canal === c).at(-1)?.id || 0;
  E.lus[E.onglet] = dernier(E.onglet);
  $('#onglets').innerHTML = canaux.map(c => `<button data-o="${c}" class="${E.onglet === c ? 'actif' : ''}">${NOMS_CANAUX[c]}${dernier(c) > (E.lus[c] || 0) ? '<i class="non-lu"></i>' : ''}</button>`).join('');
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
  if (canal && canal !== E.dernierCanal && canaux.includes(canal)) { E.dernierCanal = canal; if (E.onglet !== canal) { E.onglet = canal; E.filLibre = false; return majCote(); } }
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
  if (p.reglages.vocal && moi.statut === 'joueur' && !E.vocalAuto && !v?.actif) { E.vocalAuto = true; setTimeout(rejoindreVocal, 400); }
  majReactions();
  const pret = p.phase === 'lobby' && moi.statut === 'joueur'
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

// ----- Panneau du rassemblement (avant la partie) -----
function majRassemblement() {
  const el = $('#rassemblement'); if (!el) return;
  const { partie: p, moi } = E.vue;
  if (p.phase !== 'lobby') { el.innerHTML = ''; el.className = ''; return; }
  const hote = moi.estHote;
  const r = { ...p.reglages, ...(E.reglagesLocaux || {}) };
  const focus = document.activeElement;
  if (focus?.id === 'mdp' || focus?.classList?.contains('saisie-duree')) return; // ne pas interrompre une saisie
  if (E.maintien) return; // un bouton + / − est maintenu : on ne redessine pas
  const lien = `${location.origin}/join/${p.lien || ''}`;
  const roles = ['loup', 'voyante', 'sorciere', 'chasseur', 'salvateur', 'cupidon', 'petitefille', 'corbeau', 'ancien', 'idiot'];
  const nbRoles = roles.reduce((s, x) => s + (r.composition[x] || 0), 0);
  const places = Math.max(5, p.joueurs.length);
  const nbVillageois = Math.max(0, places - nbRoles);
  const tropDeRoles = nbRoles > places;
  const prets = p.joueurs.filter(j => j.pret).length;
  const code = masque() ? '••••••' : h(p.code);

  // ----- Joueur (pas chef) : petit encadré qui résume la partie
  if (!hote) {
    el.className = 'resume-zone';
    const puces = [...roles.filter(x => r.composition[x]).map(x => [x, r.composition[x]]), ['villageois', nbVillageois]]
      .filter(([, n]) => n > 0).map(([x, n]) => `<span class="puce-role" title="${h(E.roles[x].nom)}">${art.sigil(x)}<b>${n}</b></span>`).join('');
    el.innerHTML = `<div class="resume-partie verre">
      <div class="resume-tete"><span class="titre">${h(p.reglages.nom || 'Partie')}</span><span class="code-partie">${code}</span></div>
      <div class="puces-roles">${puces}</div>
      <div class="resume-regles"><span>${art.icone('soleil')} Débat <b>${r.dureeDebat} s</b></span><span>${art.icone('vote')} Vote <b>${r.dureeVote} s</b></span><span>${art.icone('lune')} Nuit <b>${r.dureeEtapeNuit} s</b></span></div>
      <div class="resume-pied">${r.vocal ? `<span>${art.icone('micro')} Vocal</span>` : ''}${r.mortsVoientRoles ? `<span>${art.icone('crane')} Les morts voient les rôles</span>` : ''}<span class="droite">${prets}/${p.joueurs.length} prêts</span></div>
    </div>`;
    return;
  }

  // ----- Chef de la partie : panneau à onglets
  el.className = '';
  const onglet = E.ongletSalon || 'roles';
  const garderScroll = $('.contenu', el)?.scrollTop || 0;
  const inter = (nom, label, val, detail = '') => `<label class="interrupteur"><span>${label}${detail ? `<small>${detail}</small>` : ''}</span><input type="checkbox" data-r="${nom}" ${val ? 'checked' : ''}></label>`;
  const stepper = (nom, val, unite = '') => `<span class="stepper" data-c="${nom}"><button type="button" data-d="-1" aria-label="Moins">−</button>`
    + `<input class="saisie-duree" data-v="${nom}" type="text" inputmode="numeric" value="${val}" aria-label="${nom}"><i>${unite}</i>`
    + `<button type="button" data-d="1" aria-label="Plus">+</button></span>`;
  const tuile = (x, n, fixe = false) => `<div class="tuile-role ${n ? 'active' : ''}">
      <span class="ico-role role-${x}">${art.sigil(x)}</span><span class="nom-role">${h(E.roles[x].nom)}</span>
      ${fixe ? `<b class="compte-role">${n}</b>` : `<span class="mini-stepper" data-c="${x}"><button type="button" data-d="-1">−</button><b>${n}</b><button type="button" data-d="1">+</button></span>`}</div>`;

  const pageRoles = `
    ${inter('compoAuto', 'Composition automatique', r.compoAuto, 'Se coupe dès que tu modifies un rôle')}
    <div class="grille-roles">${roles.map(x => tuile(x, r.composition[x] || 0)).join('')}${tuile('villageois', nbVillageois, true)}</div>
    ${tropDeRoles ? `<p class="alerte-compo">${nbRoles} rôles pour ${places} joueurs : retire un rôle ou attends d'autres joueurs.</p>` : ''}
    <div class="ligne-reglage"><span>Joueurs maximum</span>${stepper('maxJoueurs', r.maxJoueurs)}</div>`;
  const pageRegles = `
    <div class="ligne-reglage"><span>${art.icone('soleil')} Débat</span>${stepper('dureeDebat', r.dureeDebat, 's')}</div>
    <div class="ligne-reglage"><span>${art.icone('vote')} Vote</span>${stepper('dureeVote', r.dureeVote, 's')}</div>
    <div class="ligne-reglage"><span>${art.icone('lune')} Action de nuit</span>${stepper('dureeEtapeNuit', r.dureeEtapeNuit, 's')}</div>
    <div class="ligne-reglage"><span>En cas d'égalité</span><span class="segment"><button data-eg="personne" class="${r.egalite === 'personne' ? 'actif' : ''}">Personne</button><button data-eg="aleatoire" class="${r.egalite === 'aleatoire' ? 'actif' : ''}">Au hasard</button></span></div>
    ${inter('vocal', 'Vocal intégré', r.vocal)}
    ${inter('mortsVoientRoles', 'Les morts voient les rôles', r.mortsVoientRoles)}`;
  const pageAcces = `
    <div class="ligne-reglage"><span>Admission</span><span class="segment"><button data-adm="auto" class="${r.admission === 'auto' ? 'actif' : ''}">Automatique</button><button data-adm="manuelle" class="${r.admission === 'manuelle' ? 'actif' : ''}">Sur validation</button></span></div>
    <label class="interrupteur"><span>Inscriptions ouvertes</span><input type="checkbox" data-h="ouvert" ${p.verrouillee ? '' : 'checked'}></label>
    ${inter('spectateurs', 'Spectateurs autorisés', r.spectateurs)}
    ${p.attente?.length ? `<ul class="liste-attente">${p.attente.map(a => `<li>${avatarHTML(a)}<span class="n">${h(a.nom)}</span>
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
    <div class="boutons-acces"><button class="btn mini" data-h="obs">${art.icone('lien')} Lien OBS 16:9</button>
      <button class="btn mini clair" data-h="obs-transp">Lien OBS transparent</button>
      <button class="btn mini clair" data-h="tel">${art.icone('tel')} Écran privé</button></div>`;

  el.innerHTML = `<div class="rassemblement verre">
    <div class="entete-salon">
      <div class="invitation"><span class="code-partie" title="Code de la partie">${code}</span>
        <button class="btn mini braise" data-h="copier" ${p.lienActif ? '' : 'disabled'}>${art.icone('lien')} Copier le lien d'invitation</button></div>
      <div class="onglets-salon">${[['roles', 'Rôles'], ['regles', 'Règles'], ['acces', `Accès${p.attente?.length ? ` <i class="pastille-n">${p.attente.length}</i>` : ''}`]].map(([k, t]) => `<button data-onglet="${k}" class="${onglet === k ? 'actif' : ''}">${t}</button>`).join('')}</div>
    </div>
    <div class="contenu">${onglet === 'roles' ? pageRoles : onglet === 'regles' ? pageRegles : pageAcces}</div>
    <div class="pied"><button class="btn braise grand plein" data-h="lancer" ${p.joueurs.length < 5 ? 'disabled' : ''}>Lancer la partie</button>
      <span class="petit" style="text-align:center">${p.joueurs.length < 5 ? `Encore ${5 - p.joueurs.length} joueur(s) pour commencer` : `${p.joueurs.length} joueurs · ${prets} prêt${prets > 1 ? 's' : ''}`}</span></div></div>`;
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
  d.innerHTML = `<h3>${avatarHTML(j)} <span>${h(j.nom)}${p.hoteId === id ? `<small class="chef">${art.icone('couronne')} Chef de la partie</small>` : ''}</span></h3>
    ${role ? `<p class="petit" style="margin:0 0 6px">${art.sigil(role)} ${h(E.roles[role].nom)}</p>` : ''}
    ${!j.connecte ? '<p class="petit">Déconnecté</p>' : ''}${j.muet ? '<p class="petit">Micro coupé par le chef</p>' : ''}
    ${id === moi.id ? `<button class="btn mini clair" data-p="garderobe">Modifier mon personnage</button>` : ''}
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
const CARTES_ANNONCE = { voyante: 'voyante', loups: 'loup', sorciere: 'sorciere', chasseur: 'chasseur', cupidon: 'cupidon', salvateur: 'salvateur', corbeau: 'corbeau', distribution: 'dos' };
const ICONES_ANNONCE = { nuit: 'lune', jour: 'soleil', debat: 'soleil', vote: 'vote', verdict: 'vote' };
let minuteurAnnonce = null;
function sousTitre(t, cle = '') {
  const s = $('#sous-titre') || $('.obs-annonce'); if (!s) return;
  const carte = CARTES_ANNONCE[cle];
  const ico = ICONES_ANNONCE[cle] || (cle.startsWith('fin') ? 'trophee2' : null);
  s.innerHTML = `<div class="annonce-haut verre ${carte ? 'avec-carte' : ''}">
    ${carte ? `<div class="carte-annonce">${art.carteRole(carte, '', '', true)}</div>` : ico ? `<div class="ico-annonce">${art.icone(ico)}</div>` : ''}
    <div class="texte-annonce">${h(t)}</div></div>`;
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
    case 'distribution': sons.effets.carte(); setTimeout(() => montrerRevelation(false), 300); break;
    case 'coucher': titrePhase(`Nuit ${(p?.tour || 0) + 1}`, 'Le village s\'endort', 'nuit'); break;
    case 'lever': setTimeout(() => sons.effets.cloche(), 400); titrePhase(`Jour ${p?.tour || 1}`, 'Le soleil se lève'); break;
    case 'vote': sons.effets.tambour(); break;
    case 'voteVu': sons.effets.clic(); break;
    case 'arrivee': if (a.id !== E.moi?.id) sons.effets.arrivee(); break;
    case 'mort': fileMorts = fileMorts.then(() => annonceMort(a)); break;
    case 'fin': fileMorts = fileMorts.then(() => attendre(600)).then(() => { sons.effets.victoire(); }); break;
  }
}
function titrePhase(t, sous, mode = 'jour') {
  const d = document.createElement('div'); d.className = 'titre-phase ' + mode;
  d.innerHTML = `<div class="boite"><div class="astre">${art.icone(mode === 'nuit' ? 'lune' : 'soleil')}</div><div class="grand">${h(t)}</div><div class="petit-titre">${h(sous)}</div></div>`;
  document.body.append(d); setTimeout(() => d.remove(), 2900);
}
async function annonceMort({ id, role }) {
  await attendre(500);
  while ($('.titre-phase')) await attendre(150); // on laisse d'abord passer le titre « Jour N »
  const p = E.vue?.partie || E.publique;
  const j = p?.joueurs.find(x => x.id === id); if (!j) return;
  sons.effets.mort();
  $(`.joueur[data-id="${CSS.escape(id)}"]`)?.classList.add('frappe');
  const e = document.createElement('div'); e.className = 'eclair-rouge'; document.body.append(e); setTimeout(() => e.remove(), 1300);
  const d = document.createElement('div'); d.className = 'annonce-mort';
  d.innerHTML = `<div class="perso mort">${perso(j.id, j.apparence)}</div><div class="txt">${h(j.nom)} est mort</div><div class="role">${art.sigil(role)} ${h(E.roles[role]?.nom || '')}</div>`;
  document.body.append(d);
  await attendre(4500); d.remove();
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
       ${role === 'loup' ? `<p class="italique" style="color:var(--braise-2)">${h(E.vue.partie.joueurs.filter(j => j.role === 'loup' && j.id !== E.moi.id).map(j => j.nom).join(', ') || 'Tu chasses seul.')}${E.vue.partie.joueurs.filter(j => j.role === 'loup').length > 1 ? ' — ta meute' : ''}</p>` : ''}`}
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
  const amour = p.vainqueur === 'amoureux';
  const d = document.createElement('div'); d.className = 'ecran-noir fin-ecran';
  d.innerHTML = `<div class="fin">
    <div class="emblème-fin">${art.carteRole(amour ? 'cupidon' : p.vainqueur === 'loups' ? 'loup' : 'villageois', '')}</div>
    ${camp ? `<div class="resultat ${gagne ? 'victoire' : 'defaite'}">${gagne ? 'Victoire' : 'Défaite'}</div>` : `<div class="resultat victoire">${amour ? 'Les amoureux triomphent' : p.vainqueur === 'loups' ? 'La meute triomphe' : 'Le village est sauvé'}</div>`}
    <div class="sous">${amour ? 'Les deux amoureux sont les derniers survivants.' : p.vainqueur === 'loups' ? 'Les loups-garous ont dévoré le village.' : 'Tous les loups ont été démasqués.'}</div>
    <div class="equipe">${p.joueurs.map((j, i) => `<div class="qui ${gagnants.has(j.id) ? 'gagnant' : ''} ${j.vivant ? '' : 'mort'}" style="animation-delay:${i * 0.08}s"><span class="perso ${j.vivant ? (gagnants.has(j.id) ? 'exp-rire' : 'exp-triste') : 'mort'}">${perso(j.id, j.apparence)}</span><span>${h(j.nom)}${p.amoureux?.includes(j.id) ? ` <b class="coeur-fin">${art.icone('coeur')}</b>` : ''}</span><em>${h(E.roles[j.role]?.nom || '')}</em></div>`).join('')}</div>
    ${E.mode === 'obs' ? '' : `<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
      ${moi?.estHote ? '<button class="btn braise" data-f="rejouer">Rejouer avec les mêmes</button><button class="btn" data-f="renouveler">Nouveaux joueurs</button>' : ''}
      <button class="btn clair" data-f="fermer">Voir la place</button></div>`}
  </div>`;
  document.body.append(d);
  if (gagne || !camp) confettis();
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-f]')?.dataset.f; if (!a) return;
    if (a === 'fermer') { E.finFermee = true; d.remove(); return; }
    const r = await faire('hote', { action: a }); if (r.ok) d.remove();
  });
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
    ${E.moi ? `<div class="section"><h3>Compte</h3><p class="petit" style="margin:0 0 8px">${E.moi.type === 'discord' ? `Connecté avec Discord (${h(E.moi.pseudo)})` : 'Compte invité'}</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${E.moi.type === 'discord' ? '<button class="btn mini clair" data-a="dissocier">Dissocier Discord</button>' : E.discordDispo ? `<button class="btn mini discord" data-a="lier">${art.icone('discord')} Se connecter avec Discord</button>` : ''}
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
        const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: vr.entree ? { exact: vr.entree } : undefined, noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
        const c = new AudioContext(), an = c.createAnalyser(); const src = c.createMediaStreamSource(s); src.connect(an); const b = new Float32Array(512);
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
    if (a === 'dissocier') { if (!confirm('Dissocier ton compte Discord ? Tu garderas tes statistiques en compte invité.')) return; const r = await api('/api/discord/dissocier', {}); E.moi = r.utilisateur; toast('Compte Discord dissocié.'); f.remove(); route(); }
    if (a === 'lier') location.href = '/auth/discord?suite=' + encodeURIComponent(location.pathname);
    if (a === 'deco') { await api('/api/deconnexion', {}); quitterPartieLocale(true); E.socket?.disconnect(); E.socket = null; E.moi = null; f.remove(); aller('/'); }
  });
}

// ================= Overlay OBS =================
function pageObs(code, params) {
  E.mode = 'obs'; E.code = code; E.sonObs = params.get('son') === '1';
  const transparent = params.get('fond') === 'transparent';
  document.body.className = 'obs jour' + (transparent ? ' transparent' : '');
  if (!transparent) $('#fond').innerHTML = art.scene();
  app.innerHTML = `<div class="obs-racine"><div class="table" id="table" style="${transparent ? 'top:auto;height:380px;bottom:70px' : ''}">${transparent ? '' : `<div class="feu-centre">${art.feu()}</div>`}</div>
    <div id="enseigne"></div><div class="obs-annonce sous-titre"></div><div class="obs-chat verre" id="obs-chat" hidden><div class="fil" id="obs-fil"></div></div></div>`;
  const ajuster = () => { $('.obs-racine').style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 1080)})`; };
  addEventListener('resize', ajuster); ajuster();
  const s = connecterSocket();
  s.on('connect', () => s.emit('obs', { code, cle: params.get('cle') }, (r) => { if (!r?.ok) app.innerHTML = `<p style="color:#fff;padding:20px">${h(r?.erreur || 'Lien OBS invalide')}</p>`; }));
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
    const libelles = { voter: 'Vote contre…', voir: 'Découvre le rôle de…', mordre: 'Dévore…', tirer: 'Tire sur…', unir: 'Unis deux amoureux…', proteger: 'Protège…', marquer: 'Désigne un suspect…' };
    const type = E.selection === 'poison' ? 'poison' : a.type;
    const liste = a.type !== 'sorciere' || E.selection === 'poison';
    action = `<div class="verre panneau"><h3>${a.type === 'sorciere' ? (a.victime ? `Les loups ont attaqué ${h(nom(a.victime))}` : "Personne n'a été attaqué") : libelles[a.type]}</h3>
      ${a.type === 'sorciere' ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">${a.potions.vie ? '<button class="btn mini mousse" data-s="soigner">Potion de vie</button>' : ''}${a.potions.mort ? `<button class="btn mini sang" data-s="poison">${E.selection === 'poison' ? 'Annuler' : 'Potion de mort'}</button>` : ''}<button class="btn mini clair" data-s="passer">Ne rien faire</button></div>` : ''}
      ${liste ? `<div class="cibles" style="margin-top:10px">${a.cibles.map(id => { const j = p.joueurs.find(x => x.id === id); return `<button class="cible ${a.choix === id || a.choixMultiples?.includes(id) ? 'choisi' : ''}" data-cible="${id}" style="--couleur-cible:${COULEURS_ACTION[type]}">${avatarHTML(j)}${h(j.nom)}</button>`; }).join('')}</div>` : ''}</div>`;
  }
  const role = moi.role ? E.roles[moi.role] : null;
  const allies = moi.role === 'loup' ? p.joueurs.filter(j => j.role === 'loup' && j.id !== moi.id).map(j => j.nom) : [];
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
