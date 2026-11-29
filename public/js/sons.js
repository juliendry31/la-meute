// Effets sonores (enregistrements libres CC0) et narrateur.
// Le narrateur joue /audio/narrateur/<cle>.mp3 s'il existe, sinon la synthèse vocale du navigateur.

let ctx = null;
const reglages = { effets: 0.6, narrateur: 0.9, general: 1, voixConteur: 'homme' };
const NIVEAU = 0.45; // les enregistrements sont normalisés fort : on les baisse globalement
let maitre = null;
export function volumes(v) { Object.assign(reglages, v); majMaitre(); }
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
export async function jouer(nom, volume = 1, delai = 0) {
  if (reglages.effets <= 0) return;
  try {
    const c = ac(); const buf = await charger(nom); if (!buf) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; g.gain.value = volume;
    s.connect(g); g.connect(maitre); s.start(c.currentTime + delai);
  } catch {}
}

export const effets = {
  hurlement() { jouer('hurlement', 0.8); },
  cloche() { jouer('cloche', 0.7); jouer('oiseaux', 0.35, 1.2); },
  tambour() { jouer('gong', 0.6); },
  mort() { jouer('coeur', 0.9); },
  carte() { jouer('carte', 0.8); },
  clic() { jouer('tic', 0.5); },
  victoire() { jouer('victoire', 0.8); },
  arrivee() { jouer('pas', 0.6); },
  tir() { jouer('tir', 0.8); },
};

// Ambiance en boucle : feu de camp le jour, grillons et hibou la nuit (fondu entre les deux)
const pistes = {};
let ambianceActuelle = null, minuteurHibou = null;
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
export function ambiance(mode) {
  if (mode === ambianceActuelle) return;
  ambianceActuelle = mode;
  clearTimeout(minuteurHibou);
  try {
    if (!mode) { fondu('feu', 0); fondu('nuit', 0); return; }
    if (mode === 'nuit') {
      fondu('feu', 0.08); fondu('nuit', 0.4);
      const hibou = () => { if (ambianceActuelle !== 'nuit') return; jouer('hibou', 0.35); minuteurHibou = setTimeout(hibou, 18000 + Math.random() * 25000); };
      minuteurHibou = setTimeout(hibou, 6000 + Math.random() * 8000);
    } else { fondu('feu', 0.22); fondu('nuit', 0); }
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
  if (fichiersManquants.has(cleVoix)) return parler();
  const a = new Audio(`/audio/narrateur/${reglages.voixConteur === 'femme' ? 'femme' : 'homme'}/${cle}.mp3`);
  a.volume = Math.min(1, reglages.narrateur * reglages.general);
  a.onerror = () => { fichiersManquants.add(cleVoix); parler(); };
  E_actuel = a;
  a.play().catch(() => { fichiersManquants.add(cleVoix); parler(); });
}
