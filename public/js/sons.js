// Effets sonores (enregistrements libres CC0) et narrateur.
// Le narrateur joue /audio/narrateur/<cle>.mp3 s'il existe, sinon la synthèse vocale du navigateur.

let ctx = null;
// Téléphone : le son du jeu ne doit jamais couper le son des autres applis (live Twitch regardé en même temps)
export const TELEPHONE = matchMedia('(pointer: coarse)').matches && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
// iPhone / Safari : session audio « ambiance » = le son du jeu se mélange aux autres applis au lieu de les mettre en pause
try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch {}
const reglages = { effets: 0.6, narrateur: 0.9, general: 1, voixConteur: 'homme' };
const NIVEAU = 0.45; // les enregistrements sont normalisés fort : on les baisse globalement
let maitre = null;
export function volumes(v) {
  const avant = muet(); Object.assign(reglages, v); majMaitre();
  if (avant && !muet() && ambianceVoulue) { const m = ambianceVoulue; ambianceActuelle = undefined; ambiance(m); } // son remis : l'ambiance repart
}
const muet = () => reglages.effets * reglages.general <= 0;
function majMaitre() { if (maitre) maitre.gain.setTargetAtTime(reglages.effets * reglages.general * NIVEAU, ctx.currentTime, 0.03); }
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (!maitre) { maitre = ctx.createGain(); maitre.gain.value = reglages.effets * reglages.general * NIVEAU; maitre.connect(ctx.destination); }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function debloquer() { try { ac(); } catch {} }

// Sons d'interface : Kenney UI Pack (CC0)
const FICHIERS = { clic: '/audio/click1.mp3', survol: '/audio/rollover2.mp3', bascule: '/audio/switch2.mp3' };
const tampons = {};
export async function sonInterface(nom) {
  if (reglages.effets <= 0) return;
  try {
    const c = ac();
    if (!tampons[nom]) tampons[nom] = fetch(FICHIERS[nom]).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b));
    const buf = await tampons[nom]; const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; g.gain.value = 0.8; s.connect(g); g.connect(maitre); s.start();
  } catch {}
}

// Vrais enregistrements libres (CC0) : voir CREDITS.md
const SONS = {
  feu: '/audio/feu.mp3', nuit: '/audio/nuit.mp3', hurlement: '/audio/hurlement.mp3', hibou: '/audio/hibou.mp3',
  cloche: '/audio/cloche.mp3', oiseaux: '/audio/oiseaux.mp3', coeur: '/audio/coeur.mp3', tic: '/audio/tic.mp3',
  gong: '/audio/gong.mp3', carte: '/audio/carte.mp3', victoire: '/audio/victoire.mp3', pas: '/audio/pas.mp3', tir: '/audio/tir.mp3',
};
const buffers = {};
function charger(nom) {
  const c = ac();
  if (!buffers[nom]) buffers[nom] = fetch(SONS[nom]).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b)).catch(() => { delete buffers[nom]; return null; });
  return buffers[nom];
}
// Un seul son marquant à la fois : on retient jusqu'à quand le dernier son marquant (ou le conteur) occupe l'oreille.
let occupeJusqua = 0, narrationJusqua = 0;
const maintenant = () => (ctx ? ctx.currentTime : 0);
const conteurParle = () => maintenant() < narrationJusqua || ('speechSynthesis' in window && speechSynthesis.speaking);
// Atténuation d'un nouveau son marquant : plus bas si un autre son marquant ou le conteur est déjà en cours.
function attenuation() { const t = maintenant(); return (t < occupeJusqua - 0.3 ? 0.55 : 1) * (conteurParle() ? 0.7 : 1) * (TELEPHONE ? 0.7 : 1); }
// Moment calme : rien de marquant depuis un peu de temps et le conteur se tait (pour les petits sons d'ambiance).
const calme = () => !muet() && maintenant() > occupeJusqua + 1.5 && maintenant() > narrationJusqua + 1 && !conteurParle();

// o : filtre (passe-bas en Hz : son lointain, étouffé), vitesse, attaque / sortie (fondus en s), duree (coupé en fondu), discret (ne compte pas comme son marquant)
export async function jouer(nom, volume = 1, delai = 0, o = {}) {
  if (muet()) return;
  try {
    const c = ac(); const buf = await charger(nom); if (!buf || muet()) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; s.playbackRate.value = o.vitesse || 1;
    const t0 = c.currentTime + delai, longueur = Math.min(buf.duration / (o.vitesse || 1), o.duree || Infinity);
    const attaque = o.attaque ?? 0.015, sortie = Math.min(o.sortie ?? 0.25, longueur / 2);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(volume, t0 + attaque);
    g.gain.setValueAtTime(volume, t0 + Math.max(attaque, longueur - sortie));
    g.gain.linearRampToValueAtTime(0.0001, t0 + longueur);
    let sortieNoeud = g;
    if (o.filtre) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.filtre; f.Q.value = 0.5; g.connect(f); sortieNoeud = f; }
    s.connect(g); sortieNoeud.connect(maitre);
    s.start(t0); s.stop(t0 + longueur + 0.05);
    if (!o.discret) occupeJusqua = Math.max(occupeJusqua, t0 + Math.min(longueur, o.marque ?? longueur));
  } catch {}
}

// Volumes bas (avant le réglage « Effets et ambiance ») : les sons accompagnent sans couvrir les voix.
export const effets = {
  // Loups qui se réveillent / ouverture de la partie : hurlement un peu étouffé
  hurlement() { jouer('hurlement', 0.5 * attenuation(), 0, { filtre: 2600, attaque: 0.3, sortie: 2.5, marque: 6 }); },
  // Nouveau maire : cloche douce
  cloche() { jouer('cloche', 0.36 * attenuation(), 0, { attaque: 0.04, duree: 5, sortie: 2.5, marque: 3 }); },
  // Le soleil se lève : oiseaux tout près, puis d'autres un peu plus loin
  aube() {
    const a = attenuation();
    jouer('oiseaux', 0.26 * a, 0, { attaque: 0.8, sortie: 1.2, marque: 2 });
    jouer('oiseaux', 0.12 * a, 3.2, { filtre: 3200, vitesse: 1.07, attaque: 1, sortie: 1.5, discret: true });
  },
  // Début du vote : une cloche douce, comme au loin sur la place
  vote() { jouer('cloche', 0.26 * attenuation(), 0, { filtre: 2400, attaque: 0.06, duree: 4.5, sortie: 2.5, marque: 2.5 }); },
  tambour() { effets.vote(); },
  // Quelqu'un meurt : un coup sourd puis le cœur qui bat, étouffés
  mort() {
    const a = attenuation();
    jouer('gong', 0.45 * a, 0, { vitesse: 0.42, filtre: 380, attaque: 0.01, sortie: 1.2 });
    jouer('coeur', 0.5 * a, 0.25, { filtre: 900, attaque: 0.05, sortie: 0.8 });
  },
  carte() { jouer('carte', 0.7); },
  clic() { jouer('tic', 0.4, 0, { discret: true }); },
  victoire() { jouer('victoire', 0.6 * attenuation(), 0, { attaque: 0.1, sortie: 1 }); },
  arrivee() { jouer('pas', 0.5, 0, { discret: true }); },
  tir() { jouer('tir', 0.7 * attenuation()); },
};

// Ambiance en boucle : feu de camp le jour, grillons la nuit (fondu entre les deux)
const pistes = {};
let ambianceActuelle = null, minuteurAmbiance = null;
async function piste(nom) {
  if (pistes[nom]) return pistes[nom];
  const c = ac(); const buf = await charger(nom); if (!buf) return null;
  const s = c.createBufferSource(), g = c.createGain();
  s.buffer = buf; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(maitre);
  s.start(0, Math.random() * buf.duration);
  return (pistes[nom] = { s, g, neuve: true });
}
async function fondu(nom, cible) {
  const p = await piste(nom); if (!p) return;
  const c = ac(), t = c.currentTime;
  p.g.gain.cancelScheduledValues(t);
  // Première fois (arrivée dans une partie, page actualisée) : le son démarre tout de suite au bon niveau.
  // Ensuite seulement, fondu doux entre le jour et la nuit.
  if (p.neuve) { p.neuve = false; p.g.gain.setValueAtTime(cible, t); return; }
  p.g.gain.setValueAtTime(p.g.gain.value, t);
  p.g.gain.linearRampToValueAtTime(cible, t + 2.5);
}
// Petits sons d'ambiance de temps en temps, très bas et lointains, seulement dans un moment calme :
// la nuit un hibou ou un loup au loin, le jour quelques oiseaux. Sur téléphone : juste un hibou de temps en temps.
const hasard = (a, b) => a + Math.random() * (b - a);
let dernierLoup = -Infinity;
function sonDeFond(mode) {
  if (mode === 'nuit') {
    if (!TELEPHONE && maintenant() - dernierLoup > 80 && Math.random() < 0.35) {
      dernierLoup = maintenant();
      return jouer('hurlement', 0.14, 0, { filtre: 750, vitesse: hasard(0.94, 1.02), attaque: 1.2, sortie: 3, duree: 9, discret: true });
    }
    return jouer('hibou', hasard(0.2, 0.26), 0, { filtre: 2200, attaque: 0.2, sortie: 0.6, discret: true });
  }
  if (!TELEPHONE) jouer('oiseaux', hasard(0.07, 0.11), 0, { filtre: 2800, vitesse: hasard(0.92, 1.08), attaque: 1, sortie: 1.4, discret: true });
}
function planifierFond(mode, premier) {
  clearTimeout(minuteurAmbiance);
  if (mode === 'jour' && TELEPHONE) return;
  const attente = premier ? (mode === 'nuit' ? hasard(9, 16) : hasard(35, 60)) : (mode === 'nuit' ? hasard(22, 45) : hasard(40, 80)) * (TELEPHONE ? 1.6 : 1);
  minuteurAmbiance = setTimeout(() => {
    if (ambianceActuelle !== mode) return;
    sonDeFondQuandCalme(mode);
  }, attente * 1000);
}
// Pas de petit son par-dessus une annonce, une mort ou le conteur : on attend quelques secondes de calme
function sonDeFondQuandCalme(mode, essais = 0) {
  if (ambianceActuelle !== mode) return;
  if (!calme() && essais < 6) { minuteurAmbiance = setTimeout(() => sonDeFondQuandCalme(mode, essais + 1), hasard(6, 10) * 1000); return; }
  if (calme()) sonDeFond(mode);
  planifierFond(mode, false);
}
let ambianceVoulue = null;
export function ambiance(mode) {
  ambianceVoulue = mode;
  if (muet() && !ctx) return; // son coupé : on ne touche pas du tout au son du téléphone
  if (mode === ambianceActuelle) return;
  ambianceActuelle = mode;
  clearTimeout(minuteurAmbiance);
  try {
    if (!mode) { fondu('feu', 0); fondu('nuit', 0); return; }
    if (mode === 'nuit') { fondu('feu', 0.08); fondu('nuit', 0.4); }
    else { fondu('feu', 0.22); fondu('nuit', 0); }
    planifierFond(mode, true);
  } catch {}
}
export function ambianceFeu(on) { ambiance(on ? 'jour' : null); }

let voixFr = null;
function choisirVoix() {
  const v = speechSynthesis.getVoices().filter(v => v.lang?.startsWith('fr'));
  voixFr = v.find(x => /Thomas|Daniel|Paul|male|Homme|Google français/i.test(x.name)) || v[0] || null;
}
if ('speechSynthesis' in window) { choisirVoix(); speechSynthesis.onvoiceschanged = choisirVoix; }

const fichiersManquants = new Set();
let E_actuel = null;
export function narrer(cle, texte) {
  E_actuel?.pause(); // une seule annonce à la fois
  if (reglages.narrateur <= 0) return;
  const parler = () => {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR'; if (voixFr) u.voice = voixFr; u.rate = 0.95; u.pitch = 0.8; u.volume = reglages.narrateur * reglages.general;
    speechSynthesis.speak(u);
  };
  const cleVoix = (reglages.voixConteur === 'femme' ? 'femme/' : 'homme/') + cle;
  if (fichiersManquants.has(cleVoix)) return TELEPHONE ? null : parler();
  // Lu par le même circuit que les bruitages (pas de lecteur audio) : sur téléphone, ça ne met pas le live en pause
  const jeton = {}; E_actuel = { pause: () => { jeton.stop?.(); } };
  (async () => {
    try {
      const c = ac();
      const r = await fetch(`/audio/narrateur/${cleVoix}.mp3`); if (!r.ok) throw new Error();
      const buf = await c.decodeAudioData(await r.arrayBuffer());
      if (E_actuel?.pause && jeton.annule) return;
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; g.gain.value = Math.min(1, reglages.narrateur * reglages.general);
      s.connect(g); g.connect(c.destination); s.start();
      narrationJusqua = c.currentTime + buf.duration;
      jeton.stop = () => { try { s.stop(); } catch {} narrationJusqua = 0; };
    } catch { fichiersManquants.add(cleVoix); if (!TELEPHONE) parler(); }
  })();
  E_actuel.pause = () => { jeton.annule = true; jeton.stop?.(); };
}
