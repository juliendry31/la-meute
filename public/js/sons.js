// Effets sonores synthétisés (aucun fichier à télécharger) et narrateur.
// Le narrateur joue /audio/narrateur/<cle>.mp3 s'il existe, sinon la synthèse vocale du navigateur.

let ctx = null;
const reglages = { effets: 0.6, narrateur: 0.9 };
export function volumes(v) { Object.assign(reglages, v); }
function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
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
    s.buffer = buf; g.gain.value = reglages.effets * 0.6; s.connect(g); g.connect(c.destination); s.start();
  } catch {}
}

function env(g, t, a, d, v) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function sortie() { const c = ac(); const g = c.createGain(); g.gain.value = reglages.effets; g.connect(c.destination); return g; }

export const effets = {
  hurlement() {
    const c = ac(), t = c.currentTime, out = sortie();
    for (const [f0, dec] of [[330, 0], [495, 0.15]]) {
      const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sawtooth'; lfo.frequency.value = 5.5; lg.gain.value = 9;
      lfo.connect(lg); lg.connect(o.frequency);
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
      o.frequency.setValueAtTime(f0 * 0.7, t + dec); o.frequency.linearRampToValueAtTime(f0, t + dec + 0.6); o.frequency.linearRampToValueAtTime(f0 * 1.06, t + dec + 1.6); o.frequency.linearRampToValueAtTime(f0 * 0.6, t + dec + 2.6);
      env(g, t + dec, 0.5, 2.3, 0.12);
      o.connect(f); f.connect(g); g.connect(out); o.start(t + dec); lfo.start(t + dec); o.stop(t + dec + 3); lfo.stop(t + dec + 3);
    }
  },
  cloche() {
    const c = ac(), t = c.currentTime, out = sortie();
    for (const [f, v] of [[523, .25], [1046, .12], [1568, .08], [2093, .05]]) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; env(g, t, 0.005, 2.8, v); o.connect(g); g.connect(out); o.start(t); o.stop(t + 3);
    }
  },
  tambour() {
    const c = ac(), t = c.currentTime, out = sortie();
    for (const d of [0, 0.32, 0.64]) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(120, t + d); o.frequency.exponentialRampToValueAtTime(45, t + d + 0.3);
      env(g, t + d, 0.005, 0.35, 0.5); o.connect(g); g.connect(out); o.start(t + d); o.stop(t + d + 0.4);
    }
  },
  mort() {
    const c = ac(), t = c.currentTime, out = sortie();
    const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 1.2); env(g, t, 0.01, 1.3, 0.6);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 1.4);
    effets.bruit(0.4, 400, 0.25);
  },
  bruit(duree, freq, v) {
    const c = ac(), t = c.currentTime, out = sortie();
    const b = c.createBuffer(1, c.sampleRate * duree, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = v;
    s.connect(f); f.connect(g); g.connect(out); s.start(t);
  },
  carte() { effets.bruit(0.18, 3000, 0.18); },
  clic() { sonInterface('clic'); },
  victoire() {
    const c = ac(), t = c.currentTime, out = sortie();
    [392, 523, 659, 784].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; env(g, t + i * 0.16, 0.01, 1.4, 0.18); o.connect(g); g.connect(out); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 1.6); });
  },
  arrivee() {
    const c = ac(), t = c.currentTime, out = sortie(); const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(440, t); o.frequency.linearRampToValueAtTime(660, t + 0.12); env(g, t, 0.01, 0.3, 0.12); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4);
  },
};

// Crépitement du feu en continu (très discret)
let feuActif = null;
export function ambianceFeu(on) {
  if (!on) { feuActif?.stop(); feuActif = null; return; }
  if (feuActif) return;
  let arret = false;
  const boucle = () => { if (arret) return; if (reglages.effets > 0) effets.bruit(0.03 + Math.random() * 0.05, 1800 + Math.random() * 2500, 0.05 * reglages.effets); setTimeout(boucle, 80 + Math.random() * 420); };
  boucle();
  feuActif = { stop: () => { arret = true; } };
}

let voixFr = null;
function choisirVoix() {
  const v = speechSynthesis.getVoices().filter(v => v.lang?.startsWith('fr'));
  voixFr = v.find(x => /Thomas|Daniel|Paul|male|Homme|Google français/i.test(x.name)) || v[0] || null;
}
if ('speechSynthesis' in window) { choisirVoix(); speechSynthesis.onvoiceschanged = choisirVoix; }

const fichiersManquants = new Set();
export function narrer(cle, texte) {
  if (reglages.narrateur <= 0) return;
  const parler = () => {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    u.lang = 'fr-FR'; if (voixFr) u.voice = voixFr; u.rate = 0.95; u.pitch = 0.8; u.volume = reglages.narrateur;
    speechSynthesis.speak(u);
  };
  if (fichiersManquants.has(cle)) return parler();
  const a = new Audio(`/audio/narrateur/${cle}.mp3`);
  a.volume = reglages.narrateur;
  a.onerror = () => { fichiersManquants.add(cle); parler(); };
  a.play().catch(() => { fichiersManquants.add(cle); parler(); });
}
