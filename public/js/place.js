// Place du village en 2,5D : le décor peint reste en fond ; une caméra virtuelle, calée sur le sol peint,
// place les personnages (éléments .joueur) en perspective : plus petits au fond, plus grands devant,
// ombre portée au sol, lumière chaude du feu la nuit. Le feu lui-même est une petite scène Three.js (feu3d.js),
// remplacée par le feu dessiné si WebGL n'est pas disponible.
// Coordonnées au sol : 1 = rayon du cercle des joueurs, feu en (0, 0), z vers le spectateur.

export const PLACE = { min: 0.3, max: 1.08 }; // mêmes bornes que le serveur (server/engine/game.ts)
// Placement en partie : tout le cercle sauf une trouée derrière le feu (demi-angle « trou », en radians)
// « double » : beaucoup de monde, un joueur sur deux se tient un pas plus près du feu (deux rangs en quinconce)
// Vue en perspective, les joueurs des côtés se retrouvent presque les uns derrière les autres :
// à partir de 10 joueurs, on les espace un peu plus sur les côtés (et un peu moins devant / au fond).
const etaler = (a, n) => n >= 10 ? a + (n >= 14 ? 0.08 : 0.17) * Math.sin(2 * a) : a;
export const placeJeu = (i, n, trou = 0, double = false) => {
  const r = double && i % 2 ? (typeof double === 'number' ? double : 0.74) : 1;
  let a;
  if (!trou) { const d = n % 2 ? 0.25 : 0.5; a = Math.PI / 2 + ((i + d) / Math.max(1, n)) * Math.PI * 2; }
  else a = Math.PI * 1.5 + trou + ((i + 0.5) / Math.max(1, n)) * (Math.PI * 2 - 2 * trou);
  a = etaler(a, n);
  return { x: Math.cos(a) * r, z: Math.sin(a) * r };
};
export const placeCercle = (i, n) => {
  // Décalage pour que personne ne se tienne pile derrière le feu (ni pile devant) : demi-cran si pair, quart de cran si impair
  const d = n % 2 ? 0.25 : 0.5;
  const a = Math.PI / 2 + ((i + d) / Math.max(1, n)) * Math.PI * 2;
  return { x: Math.cos(a), z: Math.sin(a) };
};

const IMG = { w: 2560, h: 1440, sol: 0.655, posY: 0.62 }; // peinture : début du sol (bas des maisons), object-position
const RATIO_PERSO = 166 / 120;   // hauteur / largeur du dessin (viewBox 0 -16 120 166)
const PIED = 160 / 120;          // pieds à 160 unités du haut du dessin, rapporté à la largeur
const VITESSE = 0.8;             // rayons de place par seconde
const BORDS = { g: 0.235, d: 0.765 }; // partie pavée entre les grands sapins du premier plan (fraction de la largeur peinte)
const TOUCHES = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const PROFONDEURS = [0, 0.42, 0.5, 0.6, 0.75, 0.9, 1.05]; // salon bondé : caméra un peu plus haute, pas à pas

export function webglDispo() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

// Ramène un point dans la zone où l'on peut marcher (autour du feu, pas dedans)
export function borner(x, z) {
  const r = Math.hypot(x, z);
  if (r < 1e-6) return { x: 0, z: PLACE.min };
  const k = clamp(r, PLACE.min, PLACE.max) / r;
  return { x: x * k, z: z * k };
}

export class Place {
  constructor(table, { surSol = null, moi = null, leger = false } = {}) {
    this.table = table; this.surSol = surSol; this.moi = moi; this.leger = leger;
    this.touches = new Set();
    this.etats = new Map(); this.n = 0; this.salon = false;
    this.nuit = 0; this.nuitCible = 0; this.L = null; this.sale = true; this.genNoms = 0;
    table.classList.add('p25');
    table.place = this;
    this.feuSvg = table.querySelector('.feu-centre');
    this.decor = document.querySelector('#fond .decor');
    this.lumiereDecor = this.decor?.querySelector('.lumiere-feu'); // remplacée par la lueur calée sur le feu
    if (this.lumiereDecor) this.lumiereDecor.style.display = 'none';
    // Pavés : texture vue de dessus, posée en perspective sur le sol (dessinée une fois par mise en place)
    this.sol = document.createElement('canvas'); this.sol.className = 'sol-paves';
    this.texPaves = new Image(); this.texPaves.onload = () => this.dessinerSol(); this.texPaves.src = '/img/paves.png';
    this.lueur = document.createElement('div'); this.lueur.className = 'lueur-sol';
    document.querySelector('#fond')?.append(this.sol, this.lueur);

    this.recadrer = this.recadrer.bind(this);
    this.ro = new ResizeObserver(this.recadrer); this.ro.observe(table);
    // polices chargées : étiquettes remesurées
    this.surPolices = () => { if (!this.detruit) this.recadrer(); };
    document.fonts?.ready.then(this.surPolices); document.fonts?.addEventListener?.('loadingdone', this.surPolices);
    addEventListener('resize', this.recadrer);
    this.surClic = (e) => this.clic(e);
    table.addEventListener('click', this.surClic);
    // Déplacement au clavier : flèches, ZQSD (AZERTY) ou WASD (QWERTY), même touches physiques
    this.surTouche = (e) => {
      const d = TOUCHES[e.code]; if (!d) return;
      const cible = e.target;
      if (cible?.closest?.('input, textarea, select, [contenteditable="true"]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.type === 'keydown') { if (!this.salon || !this.surSol) return; this.touches.add(e.code); e.preventDefault(); }
      else if (this.touches.delete(e.code) && !this.touches.size && this.salon && this.surSol) {
        // touches relâchées : on s'arrête là où l'on est
        const id = typeof this.moi === 'function' ? this.moi() : this.moi; const m = id && this.etats.get(id);
        if (m) this.surSol(this.borneMarche(m.x, m.z));
      }
    };
    this.surFlou = () => this.touches.clear();
    addEventListener('keydown', this.surTouche); addEventListener('keyup', this.surTouche); addEventListener('blur', this.surFlou);

    this.dernier = performance.now(); this.t = 0;
    this.boucle = this.boucle.bind(this);
    this.raf = requestAnimationFrame(this.boucle);
    this.chargerFeu();
  }

  async chargerFeu() {
    if (this.leger || !webglDispo()) return; // téléphone : le feu dessiné suffit, bien plus léger
    try {
      const { Feu3D } = await import('./feu3d.js');
      if (this.detruit) return;
      this.feu = new Feu3D();
      this.table.prepend(this.feu.canvas);
      if (this.feuSvg) this.feuSvg.style.display = 'none';
      this.sale = true;
    } catch (e) { console.warn('Feu 3D indisponible, feu dessiné à la place.', e); this.feu = null; }
  }

  // ---------- Caméra ----------
  recadrer() { this.sale = true; this.genNoms++; } // la mise en page change : les étiquettes sont remesurées

  calculer(echelle = 1, profond = 0) {
    const t = this.table, r = t.getBoundingClientRect();
    if (!r.width || !r.height || !t.offsetWidth) return null;
    const W = innerWidth, H = innerHeight;
    const k = r.width / t.offsetWidth;
    const n = Math.max(this.n, 5);
    const zl = r.left, zr = r.right, zt = r.top, zb = r.bottom, zw = r.width, zh = r.height;
    const fN = n <= 6 ? 1 : n <= 9 ? 0.92 : n <= 12 ? 0.84 : 0.78;
    const Tf0 = clamp(Math.min(zh * 0.3, zw * 0.19), 64 * k, 165 * k) * fN; // hauteur d'un perso au premier rang (taille normale)
    let Tf = Tf0 * echelle; // persos réduits si besoin, le cercle garde sa largeur
    const yf = zb - clamp(zh * 0.06, 22 * k, 42 * k);                      // pieds du premier rang (étiquette dessous)
    // Décor peint (couverture de l'écran)
    const S = Math.max(W / IMG.w, H / IMG.h);
    const haut = (H - IMG.h * S) * IMG.posY, bas = haut + IMG.h * S;
    const sol0 = haut + IMG.sol * IMG.h * S;
    const mobile = W <= 820;
    const rho = mobile ? 0.66 : 0.56; // taille au fond / taille devant
    let largeur = 0, yb = 0, yh = 0, decor = { dy: 0, s: 1 };
    for (let essai = 0; essai < 3; essai++) {
      largeur = Math.min(zw - Tf * 0.95 - 28 * k, Tf0 * (2.5 + 0.3 * n));
      // Sol peint assez haut : le cercle s'y pose. Sinon (téléphone), cercle plus rond et peinture remontée.
      let V = yf - (sol0 + 6) >= largeur * 0.2 ? clamp(yf - (sol0 + 6), largeur * 0.2, largeur * 0.34) : largeur * (mobile ? 0.44 : 0.3);
      // cercle plus profond (vue un peu plus du dessus) ; sur ordinateur sans jamais sortir du sol peint (la peinture n'est ni agrandie ni décalée)
      // sur ordinateur, le fond du cercle peut monter un peu au-dessus du début du sol peint (devant les maisons), sans toucher à la peinture
      if (profond) V = mobile ? Math.max(V, largeur * profond) : Math.max(V, Math.min(largeur * profond, yf - (H - 1.45 * (bas - sol0) + 6))); // la peinture couvre toujours tout l'écran (agrandie de 45 % au plus : l'image d'origine est assez grande pour rester nette)
      yb = yf - V;
      // le fond du cercle doit laisser voir les têtes sous le bandeau du haut
      if (yb - Tf * rho < zt + 6 * k) { Tf = (yb - zt - 6 * k) / rho; continue; }
      break;
    }
    // Sol peint trop bas pour la zone (téléphone) : on remonte (et agrandit) la peinture
    if (yb < sol0 - 4) {
      const G = yb - 6;
      const s = clamp((H - G) / Math.max(1, bas - sol0), 1, 1.45);
      decor = { dy: G - sol0 * s, s };
    }
    yh = (yb - rho * yf) / (1 - rho);
    const R = PLACE.max;
    const cx = (zl + zr) / 2;
    const cam = (lg) => {
      const a = yf - yh, b = yb - yh;
      const Zc = R * (a + b) / (a - b);
      const f = lg * Zc / (2 * R);
      return { W, H, cx, yh, Zc, f, Hc: a * (Zc - R) / f, hp: Tf * (Zc - R) / f };
    };
    let C = cam(largeur);
    // Le cercle doit tenir en largeur, personnages compris
    for (let i = 0; i < 2; i++) {
      let ext = 0;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) {
        const x = Math.cos(a) * R, z = Math.sin(a) * R, Z = C.Zc - z;
        ext = Math.max(ext, Math.abs(C.f * x / Z) + C.hp * C.f / Z / RATIO_PERSO * 0.62);
      }
      const dispo = zw / 2 - 10 * k;
      if (ext <= dispo) break;
      largeur *= dispo / ext; C = cam(largeur);
    }
    // Partie pavée visible entre les sapins, en coordonnées écran (même calage que la peinture, transformation mobile comprise)
    const ox0 = (W - IMG.w * S) / 2, ech = (x) => W / 2 + (x - W / 2) * decor.s;
    const pave = { g: ech(ox0 + BORDS.g * IMG.w * S), d: ech(ox0 + BORDS.d * IMG.w * S) };
    return { ...C, ox: r.left, oy: r.top, k, decor, mobile, pave, zone: { l: zl, r: zr, t: zt, b: zb }, echelle, profond };
  }

  // Cherche la mise en place où personne n'est caché : taille des persos, profondeur du cercle, trouée derrière le feu
  mettreEnPlace() {
    const n = this.etats.size;
    if (this.salon || n < 2) { const L = this.calculer(1, this.salon ? PROFONDEURS[this.profondSalon || 0] : 0); if (L) L.trou = 0; return L; }
    const t = this.table.getBoundingClientRect();
    const enHauteur = t.height > t.width * 0.85;
    const hauts = enHauteur ? [0.55, 0.75, 0.95, 0] : [0.5, 0.6, 0.42, 0]; // en partie on voit la place un peu plus du dessus
    const obstacles = ['#bas-gauche .ma-carte', '#bas-gauche .commandes-voix', '#cote', '.jeu .consigne', '#enseigne .hud-phase', '.jeu .sous-titre']
      .map(q => document.querySelector(q)).filter(el => el && el.offsetParent).map(el => el.getBoundingClientRect()).filter(b => b.width && b.height);
    const doubles = [0]; // toujours un seul cercle autour du feu
    const chercher = (min) => {
      let meilleur = null;
      for (let ech = 1; ech >= min; ech *= 0.92) {
        for (const haut of hauts) {
          const L = this.calculer(ech, haut); if (!L) return null;
          for (const double of doubles) for (const trou of [0, 0.3, 0.45, 0.6, 0.75, 0.9]) {
            const c = this.conflits(L, trou, obstacles, double);
            if (!meilleur || c < meilleur.c) meilleur = { L: { ...L, trou, double }, c };
            if (!c) return meilleur;
          }
        }
      }
      return meilleur;
    };
    // D'abord avec les pseudos entiers, sans trop rapetisser les persos ; sinon pseudos raccourcis (classe « foule ») ; sinon le moins pire
    if (this.foule) { this.foule = false; this.table.classList.remove('foule'); this.genNoms++; }
    let m = chercher(0.74); if (!m) return null;
    if (!m.c) return m.L;
    this.foule = true; this.table.classList.add('foule'); this.genNoms++;
    const m2 = chercher(0.58); if (!m2) return null;
    if (m2.c >= m.c && m.L.echelle >= m2.L.echelle) { this.foule = false; this.table.classList.remove('foule'); this.genNoms++; return m.L; }
    return m2.L;
  }

  // Boîtes à l'écran d'un perso posé en (x, z) : silhouette, points tête/corps, étiquette du pseudo
  boites(L, x, z, id) {
    const Z = L.Zc - z, s = L.f / L.Zc; // tous les persos ont la même taille (celle du centre de la place)
    const px = L.cx + L.f * x / Z, py = L.yh + L.f * L.Hc / Z;
    const h = L.hp * s, w = h / RATIO_PERSO, haut = py - w * PIED;
    const t = this.tailleNom(id);
    const lw = t.w * L.k, lh = t.h * L.k;
    // Petite carte de rôle à droite du perso (loups entre eux, morts) : elle compte comme le perso
    const carte = this.etats.get(id)?.el?.querySelector('.carte-j')?.firstElementChild;
    const cw = carte ? Math.min(Math.max(24 * L.k, w * 0.42), 46 * L.k) : 0;
    return {
      x: px, y: py,
      perso: { l: px - w * 0.48, r: carte ? px + w * 0.3 + cw * 1.1 : px + w * 0.48, t: haut - h * 0.06, b: py }, // chapeaux et cheveux dépassent un peu en haut
      tete: [px, haut + h * 0.22], corps: [px, haut + h * 0.55],
      nom: { l: px - lw / 2, r: px + lw / 2, t: py + 0.05 * w, b: py + 0.05 * w + lh },
    };
  }

  // En partie, s'il reste un pseudo caché ou collé à un autre, on décale juste son étiquette (le perso reste à sa place)
  decalerNoms(L) {
    const es = [...this.etats.values()];
    for (const e of es) e.ndx = e.ndy = 0;
    const n = es.length; if (n < 2) return;
    const obstacles = ['#bas-gauche .ma-carte', '#bas-gauche .commandes-voix', '#cote', '.jeu .consigne', '#enseigne .hud-phase', '.jeu .sous-titre']
      .map(q => document.querySelector(q)).filter(el => el && el.offsetParent).map(el => el.getBoundingClientRect()).filter(b => b.width && b.height);
    const ids = [...this.etats.keys()];
    const bs = ids.map((id, i) => { const c = placeJeu(i, n, L.trou || 0, L.double || 0); return this.boites(L, c.x, c.z, id); });
    let total = this.compter(L, bs, obstacles);
    if (!total) return;
    const bouger = (b, dx, dy) => { b.nom = { l: b.nom.l + dx, r: b.nom.r + dx, t: b.nom.t + dy, b: b.nom.b + dy }; };
    for (let passe = 0; passe < 3 && total; passe++) {
      for (let i = 0; i < n && total; i++) {
        const b = bs[i], w = b.nom.r - b.nom.l, h = b.nom.b - b.nom.t;
        let mieux = null;
        for (const [fx, fy] of [[0.3, 0], [-0.3, 0], [0, 0.7], [0.55, 0], [-0.55, 0], [0.3, 0.7], [-0.3, 0.7], [0.8, 0], [-0.8, 0], [0, 1.4], [0.55, 0.7], [-0.55, 0.7], [1.1, 0], [-1.1, 0], [0.8, 0.7], [-0.8, 0.7], [0, 2.1], [0.55, 1.4], [-0.55, 1.4], [0, -1.2], [0.6, -1.2], [-0.6, -1.2]]) {
          bouger(b, fx * w, fy * h);
          const c = this.compter(L, bs, obstacles);
          bouger(b, -fx * w, -fy * h);
          if (c < total && (!mieux || c < mieux.c)) mieux = { c, dx: fx * w, dy: fy * h };
          if (mieux && mieux.c === 0) break;
        }
        if (mieux) { bouger(b, mieux.dx, mieux.dy); es[i].ndx += mieux.dx; es[i].ndy += mieux.dy; total = mieux.c; }
      }
    }
  }

  conflits(L, trou, obstacles = [], double = false) {
    const ids = [...this.etats.keys()], n = ids.length;
    const bs = ids.map((id, i) => { const c = placeJeu(i, n, trou, double); return this.boites(L, c.x, c.z, id); });
    return this.compter(L, bs, obstacles);
  }

  compter(L, bs, obstacles = [], feu = true) {
    const dans = (p, r) => p[0] > r.l && p[0] < r.r && p[1] > r.t && p[1] < r.b;
    const croise = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2;
    const centre = (r) => [(r.l + r.r) / 2, (r.t + r.b) / 2];
    const croiseMarge = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > -3 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > -2; // deux pseudos jamais collés
    // Feu : boîte des flammes à l'écran
    let F = null;
    if (feu) {
      const e = clamp(L.hp / 0.3, 0.55, 1.35), P = (x, z, y) => { const Z = L.Zc - z; return [L.cx + L.f * x / Z, L.yh + L.f * (L.Hc - y) / Z]; };
      const b = P(0, 0, 0), hautF = P(0, 0, 1.25 * e), g = P(-0.36 * e, 0, 0), d = P(0.36 * e, 0, 0);
      F = { l: g[0], r: d[0], t: hautF[1], b: b[1] };
    }
    const Z = L.zone; let c = 0; const R = this.debug ? (this.raisons = []) : null;
    const k = (m) => { c++; if (R) R.push(m); };
    for (let i = 0; i < bs.length; i++) {
      const a = bs[i];
      for (const p of [a.tete, a.corps, centre(a.nom)]) if (p[0] < Z.l + 4 || p[0] > Z.r - 4 || p[1] < Z.t + 4 || p[1] > Z.b + 6) k(i + ' hors zone');
      if (a.nom.l < Z.l || a.nom.r > Z.r) k(i + ' nom hors bord');
      obstacles.forEach((o, n) => { if (dans(a.tete, o) || dans(a.corps, o) || croise(a.nom, o)) k(i + ' obstacle ' + n); });
      if (F && a.y < F.b && (dans(a.tete, F) || dans(a.corps, F))) k(i + ' feu');
      for (let j = 0; j < bs.length; j++) {
        if (j === i) continue;
        const b = bs[j];
        if (j > i && croiseMarge(a.nom, b.nom)) k(i + ' nom/nom ' + j);
        if (b.y > a.y) { // b est devant a
          const cn = centre(a.nom), q = (a.nom.r - a.nom.l) * 0.3;
          const m = (b.perso.l + b.perso.r) / 2, dw = (b.perso.r - b.perso.l) * 0.34, coeur = { l: m - dw, r: m + dw, t: b.perso.t, b: b.perso.b };
          if (dans(a.tete, b.perso) || dans(a.corps, b.perso) || dans(cn, b.perso) || dans([cn[0] - q, cn[1]], b.perso) || dans([cn[0] + q, cn[1]], b.perso) || croise(a.nom, coeur)) k(i + ' caché par ' + j);
          if (dans(a.tete, b.nom) || dans(a.corps, b.nom)) k(i + ' sous le nom de ' + j);
        }
      }
    }
    return c;
  }

  // Taille à l'écran de l'étiquette du pseudo : relue seulement quand son contenu ou la mise en page change
  // (relire le DOM des centaines de fois par calcul ferait ramer)
  tailleNom(id) {
    const st = this.etats.get(id);
    const el = st && (st.lab?.isConnected ? st.lab : (st.lab = st.el?.querySelector('.etiquette-nom')));
    let t = st?.tailleNom;
    if (!t || t.v !== el?.dataset.v || t.g !== this.genNoms) {
      t = { v: el?.dataset.v, g: this.genNoms, w: el?.offsetWidth || 100, h: el?.offsetHeight || 24 };
      if (el) st.tailleNom = t;
    }
    return t;
  }

  // Zone du feu à l'écran qui cache un perso placé derrière : flammes du modèle, et toute la largeur utile du canevas 3D (ou du feu dessiné)
  zoneFeu(L) {
    const e = clamp(L.hp / 0.3, 0.55, 1.35);
    const P = (x, z, y = 0) => { const Z = L.Zc - z; return [L.cx + L.f * x / Z, L.yh + L.f * (L.Hc - y) / Z]; };
    const b = P(0, 0), s0 = L.f / L.Zc;
    let l = P(-0.36 * e, 0)[0], r = P(0.36 * e, 0)[0], t = P(0, 0, 1.25 * e)[1];
    if (this.feu) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y, zz] of [[-0.6, 0, -0.4], [0.6, 0, -0.4], [-0.6, 0, 0.4], [0.6, 0, 0.4], [-0.6, 1.5, 0], [0.6, 1.5, 0]]) {
        const q = P(x * e, zz * e, y * e); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      }
      const m = (x0 + x1) / 2, d = 0.33 * (x1 - x0);
      l = Math.min(l, m - d); r = Math.max(r, m + d); t = Math.min(t, y0 + 0.08 * (y1 - y0));
    } else {
      const w = 0.62 * e * s0;
      l = Math.min(l, b[0] - 0.33 * w); r = Math.max(r, b[0] + 0.33 * w); t = Math.min(t, b[1] - 0.78 * w);
    }
    return { l, r, t, b: b[1] };
  }

  // Points du sol où l'on peut se tenir (sur les pavés), à l'écran sur des rangées espacées de « pas » pixels
  // (en commençant à yDevant, en remontant vers le fond), tous les dx pixels ; mémorisés tant que rien ne change
  pointsLibres(L, yDevant, pas, dx) {
    const cle = [L.cx, L.yh, L.Zc, L.f, L.Hc, L.hp, L.pave?.g, L.pave?.d, yDevant, pas, dx].map(v => (+v || 0).toFixed(2)).join();
    const memo = (this._points ||= new Map());
    if (memo.has(cle)) return memo.get(cle);
    if (memo.size > 8) memo.clear();
    const y0 = L.yh + L.f * L.Hc / (L.Zc + PLACE.max), y1 = Math.min(yDevant, L.yh + L.f * L.Hc / (L.Zc - PLACE.max));
    const g = L.pave?.g ?? L.zone.l, d = L.pave?.d ?? L.zone.r;
    const xs = [], zs = [], sxs = [], sys = [], rangs = [];
    for (let y = y1; y >= y0; y -= pas) {
      const Z = L.f * L.Hc / (y - L.yh), z = L.Zc - Z;
      rangs.push(xs.length);
      for (let sx = g; sx <= d; sx += dx) {
        const x = (sx - L.cx) * Z / L.f;
        const b = this.borneMarche(x, z, L);
        if (Math.abs(b.x - x) < 1e-6 && Math.abs(b.z - z) < 1e-6) { xs.push(x); zs.push(z); sxs.push(sx); sys.push(y); }
      }
    }
    rangs.push(xs.length);
    // ordre « serré » : rangée par rangée depuis le devant, de gauche à droite (ou de droite à gauche)
    const gd = [], dg = [];
    for (let i = 0; i + 1 < rangs.length; i++) for (let k = rangs[i]; k < rangs[i + 1]; k++) { gd.push(k); dg.push(rangs[i + 1] - 1 - (k - rangs[i])); }
    const r = { x: Float64Array.from(xs), z: Float64Array.from(zs), sx: Float64Array.from(sxs), sy: Float64Array.from(sys), gd, dg };
    memo.set(cle, r); return r;
  }

  // Salon : chacun garde sa place si personne ne le cache (ni lui ne cache quelqu'un) ; sinon il s'affiche au point libre le plus proche.
  // À l'affichage seulement (la position du serveur ne change pas) ; mon perso ne bouge jamais.
  // Calcul fait seulement quand les positions (ou la caméra, ou les étiquettes) changent, et au plus ~8 fois par seconde.
  ecarter(force = false) {
    const es = [...this.etats.entries()];
    const L = this.travelling?.vers || this.L;
    if (!this.salon || es.length < 2 || !L) { for (const [, e] of es) { e.gx = e.tx; e.gz = e.tz; } this.aEcarter = false; this._cleEcart = null; return; }
    const now = performance.now();
    if (!force && now - (this._ecarteA || 0) < 120) { this.aEcarter = true; return; }
    this.aEcarter = false;
    const moi = typeof this.moi === 'function' ? this.moi() : this.moi;
    const tailles = es.map(([id]) => this.tailleNom(id));
    const obstacles = ['#bas-gauche > *', '.jeu .bouton-pret'].flatMap(q => [...document.querySelectorAll(q)])
      .filter(el => el.offsetParent).map(el => el.getBoundingClientRect()).filter(b => b.width && b.height);
    const cle = [L.cx, L.yh, L.Zc, L.f, L.Hc, L.hp, moi, this.genNoms].join() + '|' + es.map(([id, e], i) => id + ':' + e.tx + ',' + e.tz + ',' + tailles[i].w + 'x' + tailles[i].h).join(';') +
      '|' + obstacles.map(o => [o.left, o.top, o.right, o.bottom].map(Math.round).join()).join(';');
    if (cle === this._cleEcart) return;
    this._cleEcart = cle; this._ecarteA = now;
    // Chacun à sa place, ou au plus près ; si la place manque, la caméra monte un peu (place vue plus du dessus,
    // persos de même taille), directement au premier niveau qui suffit ; en dernier recours, tout le monde se range en rangées serrées.
    // Dès que la foule le permet, la caméra redescend.
    const niv = this.profondSalon || 0, t0 = performance.now();
    let mieux = null, choix = niv, LM = L;
    // Déjà rangés en rangées serrées à cette hauteur de caméra : on essaie d'abord la même façon de ranger (calcul court)
    const memo = this._memoEcart;
    if (memo?.niv === niv && memo.variante) {
      const r = this.placement(L, es, tailles, moi, obstacles, { unSeul: true });
      if (!r.sansPlace.size) mieux = r;
      else { const r2 = this.placement(L, es, tailles, moi, obstacles, { serre: true, prefere: memo.variante }); if (!r2.sansPlace.size) mieux = r2; }
    }
    mieux ||= this.placement(L, es, tailles, moi, obstacles);
    if (mieux.sansPlace.size) {
      const taille = (C) => C.hp * C.f / C.Zc;
      const vues = [[niv, L]];
      for (let n = niv + 1, avant = L; n < PROFONDEURS.length; n++) {
        const Ln = this.calculer(1, PROFONDEURS[n]);
        if (!Ln || taille(Ln) < taille(L) - 0.5) break; // la place ne monte plus sans rapetisser les persos
        if (Math.abs(Ln.Zc - avant.Zc) < 1e-3 && Math.abs(Ln.yh - avant.yh) < 0.5) continue; // même vue
        avant = Ln; vues.push([n, Ln]);
      }
      essais: for (const serre of [false, true]) for (const [n, Ln] of vues) {
        if (!serre && n === niv) continue;
        const r = this.placement(Ln, es, tailles, moi, obstacles, { serre });
        if (r.sansPlace.size < mieux.sansPlace.size) { mieux = r; choix = n; LM = Ln; }
        if (!mieux.sansPlace.size) break essais;
      }
      if (mieux.sansPlace.size) mieux = this.placement(LM, es, tailles, moi, obstacles, { finir: mieux });
      if (choix !== niv) { this.profondSalon = choix; this.sale = true; }
      // Toujours pas assez de place : les étiquettes des pseudos se font plus courtes (classe « foule »), et on recommence
      if (mieux.sansPlace.size && !this.foule) { this.foule = true; this.table.classList.add('foule'); this.genNoms++; this._cleEcart = null; this.aEcarter = true; }
    } else if (niv > 0) {
      const L0 = this.calculer(1, PROFONDEURS[niv - 1]);
      if (L0) { const r = this.placement(L0, es, tailles, moi, obstacles, { rapide: true }); if (!r.sansPlace.size) { mieux = r; this.profondSalon = niv - 1; this.sale = true; } }
    }
    for (const [id, e] of es) { const p = mieux.res.get(id) || { x: e.tx, z: e.tz }; e.gx = p.x; e.gz = p.z; }
    this._memoEcart = { niv: this.profondSalon || 0, variante: mieux.variante };
    this.sansPlace = mieux.sansPlace.size; this.dureeEcart = performance.now() - t0; // pour les tests
  }

  // Place chacun (salon) : même règles que compter ; rend { res: id -> {x, z}, sansPlace: indices sans place libre, ecart }
  placement(L, es, tailles, moi, obstacles, opts = {}) {
    const s0 = L.f / L.Zc, h = L.hp * s0, w = h / RATIO_PERSO, Zo = L.zone, F = this.zoneFeu(L);
    const obs = obstacles.map(o => ({ l: o.left, r: o.right, t: o.top, b: o.bottom }));
    // Boîtes à l'écran (mêmes règles que compter, avec la boîte entière du dessin du perso) ; t = taille de l'étiquette
    const boite = (x, z, t) => { const Z = L.Zc - z; return boiteE(L.cx + L.f * x / Z, L.yh + L.f * L.Hc / Z, t); };
    const boiteE = (px, py, t) => {
      const haut = py - w * PIED, nt = py + 0.07 * w; // étiquette : marge de 2 % sous le dessin
      const lw = t.w * L.k, lh = t.h * L.k;
      return { x: px, y: py, pl: px - w * 0.5, pr: px + w * 0.5, pt: haut, pb: py + 0.05 * w, ty: haut + h * 0.22, cy: haut + h * 0.55, nl: px - lw / 2, nr: px + lw / 2, nt, nb: nt + lh };
    };
    const M = 1.5 * L.k; // marge de sécurité (arrondis du navigateur)
    const dans = (x, y, r) => x > r.l - M && x < r.r + M && y > r.t - M && y < r.b + M;
    const horsZone = (a) => { const nc = (a.nt + a.nb) / 2; return a.x < Zo.l + 4 || a.x > Zo.r - 4 || a.ty < Zo.t + 4 || nc > Zo.b + 6 || a.nl < Zo.l || a.nr > Zo.r; };
    const sousBouton = (a) => { for (const o of obs) if (dans(a.x, a.ty, o) || dans(a.x, a.cy, o) || (Math.min(a.nr, o.r) > Math.max(a.nl, o.l) && Math.min(a.nb, o.b) > Math.max(a.nt, o.t))) return true; return false; };
    const seul = (a) => horsZone(a) || (a.y < F.b && (dans(a.x, a.ty, F) || dans(a.x, a.cy, F))) || sousBouton(a); // hors zone, derrière le feu, sous un bouton
    const derriere = (a, f) => { // a (derrière) est-il caché par f (devant) ?
      if (f.y < a.y) return false;
      const yn = (a.nt + a.nb) / 2, q = (a.nr - a.nl) * 0.3;
      const P = (x, y) => x > f.pl - M && x < f.pr + M && y > f.pt - M && y < f.pb + M, N = (x, y) => x > f.nl - M && x < f.nr + M && y > f.nt - M && y < f.nb + M;
      return P(a.x, a.ty) || P(a.x, a.cy) || P(a.x, yn) || P(a.x - q, yn) || P(a.x + q, yn) || N(a.x, a.ty) || N(a.x, a.cy);
    };
    const gene = (a, b) => (Math.min(a.nr, b.nr) - Math.max(a.nl, b.nl) > -M && Math.min(a.nb, b.nb) - Math.max(a.nt, b.nt) > -M) || derriere(a, b) || derriere(b, a);
    const libre = (a, poses) => { for (const b of poses) if (gene(a, b)) return false; return true; };

    // Rangées : assez espacées pour qu'un perso ne cache jamais la tête ou le corps de celui de la rangée de derrière,
    // ni l'étiquette de celui de deux rangées derrière ; il ne reste qu'à se décaler sur le côté
    const lh = Math.max(...tailles.map(t => t.h)) * L.k;
    const pas = Math.max(0.77 * w + M, lh + M, (1.41 * w + lh / 2 + M) / 2) + 1;
    const yDevant = Zo.b + 5 - 0.05 * w - lh / 2;
    // Place dans l'ordre donné : chacun à sa place si elle est libre, sinon au point libre le plus proche.
    // Ceux qui ne trouvent aucun point libre restent sur le côté ; avec « fin », ils prennent ensuite le point le moins gênant.
    const placer = (ordre, pts, fin = false, serre = null) => {
      const N = pts.x.length, d2 = new Float64Array(N);
      const poses = [], res = new Map(), sansPlace = new Set(); let ecart = 0;
      const distances = (v) => { for (let k = 0; k < N; k++) { const dx = pts.x[k] - v.x, dz = pts.z[k] - v.z; d2[k] = dx * dx + dz * dz; } };
      for (const i of ordre) {
        const [id, e] = es[i], t = tailles[i];
        if (id === moi) { // moi : à ma place, sauf si un bouton de l'écran me cache (je m'affiche alors juste à côté)
          let b = boite(e.tx, e.tz, t), p = { x: e.tx, z: e.tz };
          if (sousBouton(b)) {
            distances(p); let m = Infinity, km = -1;
            for (let k = 0; k < N; k++) if (d2[k] < m) { const c = boiteE(pts.sx[k], pts.sy[k], t); if (!sousBouton(c) && !horsZone(c)) { m = d2[k]; km = k; } }
            if (km >= 0) { p = { x: pts.x[km], z: pts.z[km] }; b = boite(p.x, p.z, t); }
          }
          poses.push(b); res.set(id, p); continue;
        }
        const v = this.borneMarche(e.tx, e.tz, L);
        const b = boite(v.x, v.z, t);
        if (!serre && !seul(b) && libre(b, poses)) { poses.push(b); res.set(id, v); continue; }
        distances(v);
        let pris = -1;
        // serré : premier point libre en partant du devant de la place (rangées bien remplies) ; sinon les points les plus proches d'abord
        if (serre) for (const k of pts[serre]) { const c = boiteE(pts.sx[k], pts.sy[k], t); if (!seul(c) && libre(c, poses)) { pris = k; poses.push(c); break; } }
        else for (const r of [0.3, 0.6, 1.2, Infinity]) {
          const proches = []; for (let k = 0; k < N; k++) if (d2[k] < r * r) proches.push(k);
          proches.sort((a, c) => d2[a] - d2[c]);
          for (const k of proches) { const c = boiteE(pts.sx[k], pts.sy[k], t); if (!seul(c) && libre(c, poses)) { pris = k; poses.push(c); break; } }
          if (pris >= 0) break;
        }
        if (pris < 0) { sansPlace.add(i); res.set(id, v); continue; }
        res.set(id, { x: pts.x[pris], z: pts.z[pris] }); ecart += d2[pris];
      }
      if (fin) for (const i of sansPlace) { // aucun point libre : le moins gênant
        const [id, e] = es[i], t = tailles[i], v = this.borneMarche(e.tx, e.tz, L);
        distances(v);
        let pris = -1, mieux = Infinity;
        for (let k = 0; k < N; k++) {
          const c = boiteE(pts.sx[k], pts.sy[k], t); let n = seul(c) ? 3 : 0;
          for (const o of poses) if (gene(c, o)) n++;
          const sc = n * 100 + d2[k]; if (sc < mieux) { mieux = sc; pris = k; }
        }
        if (pris < 0) { poses.push(boite(v.x, v.z, t)); continue; }
        poses.push(boiteE(pts.sx[pris], pts.sy[pris], t)); res.set(id, { x: pts.x[pris], z: pts.z[pris] });
      }
      return { res, sansPlace, ecart, ordre, pts };
    };
    // Ordre : moi d'abord, puis l'ordre d'arrivée (stable : quand quelqu'un bouge, ceux arrivés avant lui ne bougent pas)
    const estMoi = (i) => es[i][0] === moi;
    const ordre0 = es.map((_, i) => i).sort((a, b) => (estMoi(a) ? -1 : estMoi(b) ? 1 : (es[a][1].i ?? a) - (es[b][1].i ?? b)));
    const dx = Math.max(2, w * 0.08);
    // Résultat déjà choisi : ceux restés sans place prennent le point le moins gênant
    if (opts.finir) return placer(opts.finir.ordre, opts.finir.pts, true, opts.finir.serre || null);
    let mieux = null;
    const garder = (r) => { if (!mieux || r.sansPlace.size < mieux.sansPlace.size || (r.sansPlace.size === mieux.sansPlace.size && r.ecart < mieux.ecart)) mieux = r; };
    if (!opts.serre) {
      // Essais : rangées calées sur le devant, puis décalées d'une demi-rangée ; à chaque fois, ceux restés sans place passent en premier
      for (const decal of opts.unSeul ? [0] : opts.rapide ? [0, 0.5] : [0, 0.5, 0.25, 0.75]) {
        const pts = this.pointsLibres(L, yDevant - decal * pas, pas, dx);
        let ordre = ordre0;
        for (let essai = 0; essai < (opts.unSeul ? 1 : opts.rapide ? 2 : 3); essai++) {
          const r = placer(ordre, pts); garder(r);
          if (!r.sansPlace.size) break;
          const sp = r.sansPlace;
          ordre = [...ordre.filter(estMoi), ...ordre.filter(i => sp.has(i)), ...ordre.filter(i => !estMoi(i) && !sp.has(i))];
        }
        if (!mieux.sansPlace.size) break;
      }
    } else {
      // Foule : tout le monde (sauf moi) se range en rangées serrées depuis le devant, les plus grandes étiquettes d'abord ou dans l'ordre d'arrivée,
      // rangées bien espacées ou rapprochées (alors on se glisse entre ceux de devant)
      const larges = [...ordre0.filter(estMoi), ...ordre0.filter(i => !estMoi(i)).sort((a, b) => tailles[b].w - tailles[a].w)];
      const variantes = [];
      for (const p of [0, 1]) for (const decal of [0, 0.5]) for (const o of [0, 1]) for (const sens of ['gd', 'dg']) variantes.push({ p, decal, o, sens });
      const pref = opts.prefere && variantes.find(v => ['p', 'decal', 'o', 'sens'].every(c => v[c] === opts.prefere[c]));
      for (const v of pref ? [pref, ...variantes.filter(x => x !== pref)] : variantes) {
        const p = v.p ? lh + M + 1 : pas;
        const r = placer(v.o ? ordre0 : larges, this.pointsLibres(L, yDevant - v.decal * p, p, dx), false, v.sens); r.serre = v.sens; r.variante = v; garder(r);
        if (!mieux.sansPlace.size) break;
      }
    }
    if (this.debug) this._dbg = { boite, gene, seul, tailles, es, mieux };
    return mieux;
  }

  projeter(x, z, y = 0) {
    const L = this.L, Z = L.Zc - z;
    return { x: L.cx + L.f * x / Z, y: L.yh + L.f * (L.Hc - y) / Z, s: L.f / Z };
  }

  // Écran -> sol (null au-dessus de l'horizon)
  solSous(px, py) {
    const L = this.L; if (!L || py <= L.yh + 2) return null;
    const Z = L.f * L.Hc / (py - L.yh);
    return { x: (px - L.cx) * Z / L.f, z: L.Zc - Z };
  }

  // Point où l'on peut marcher : autour du feu, sur les pavés, jamais sous les sapins du bord
  borneMarche(x, z, L = this.L) {
    let b = borner(x, z); if (!L?.pave) return b;
    for (let i = 0; i < 2; i++) {
      const Z = L.Zc - b.z, sx = L.cx + L.f * b.x / Z;
      const marge = 0.5 * L.hp * (L.f / L.Zc) / RATIO_PERSO; // demi-largeur d'un perso (même taille partout)
      const g = L.pave.g + marge, d = L.pave.d - marge;
      if (g >= d) break;
      if (sx < g) b = borner((g - L.cx) * Z / L.f, b.z); else if (sx > d) b = borner((d - L.cx) * Z / L.f, b.z); else break;
    }
    return b;
  }

  // ---------- Joueurs ----------
  maj(joueurs, { phase, nuit }) {
    this.salon = phase === 'lobby';
    this.nuitCible = nuit;
    if (joueurs.length !== this.n) {
      if (joueurs.length < this.n && this.foule) { this.foule = false; this.table.classList.remove('foule'); this.genNoms++; } // moins de monde : étiquettes normales
      this.n = joueurs.length; this.sale = true;
    }
    const vus = new Set();
    joueurs.forEach((j, i) => {
      vus.add(j.id);
      const c = this.salon && j.pos ? j.pos : placeJeu(i, joueurs.length, this.L?.trou || 0, this.L?.double || 0);
      let e = this.etats.get(j.id);
      const el = this.table.querySelector(`.joueur[data-id="${CSS.escape(j.id)}"]`);
      if (!e) { e = { x: c.x, z: c.z, tx: c.x, tz: c.z, gx: c.x, gz: c.z, gauche: false }; this.etats.set(j.id, e); }
      e.i = i;
      if (e.el !== el) {
        e.el = el; e.lab = null;
        if (el && !el.querySelector('.ombre-sol')) el.insertAdjacentHTML('afterbegin', '<div class="ombre-portee"></div><div class="ombre-sol"></div>');
      }
      if (!(e.local && performance.now() - e.local < 1500)) { e.tx = c.x; e.tz = c.z; }
      e.mort = !j.vivant;
    });
    for (const id of [...this.etats.keys()]) if (!vus.has(id)) this.etats.delete(id);
    if (this.salon !== this._salonAvant) {
      this._salonAvant = this.salon; this.sale = true; this.profondSalon = 0;
      if (this.foule) { this.foule = false; this.table.classList.remove('foule'); this.genNoms++; }
    }
    this.ecarter();
  }

  // Déplacement immédiat (optimiste) de mon personnage
  allerA(id, pos) {
    const e = this.etats.get(id); if (!e) return;
    e.tx = pos.x; e.tz = pos.z; e.local = performance.now();
    this.ecarter();
  }

  clic(e) {
    if (!this.salon || !this.surSol || !this.L || e.target.closest('.joueur')) return;
    const p = this.solSous(e.clientX, e.clientY); if (!p) return;
    const b = this.borneMarche(p.x, p.z);
    const s = this.projeter(b.x, b.z), L = this.L;
    const rond = document.createElement('div'); rond.className = 'clic-sol';
    rond.style.left = (s.x - L.ox) / L.k + 'px'; rond.style.top = (s.y - L.oy) / L.k + 'px';
    rond.style.setProperty('--l', (0.16 * s.s / L.k).toFixed(1) + 'px');
    rond.style.setProperty('--e', ((s.y - L.yh) / L.f).toFixed(3));
    rond.style.zIndex = '99';
    this.table.append(rond); setTimeout(() => rond.remove(), 700);
    this.surSol(b);
  }

  // Avance d'un pas ; contourne le feu au lieu de le traverser
  marcher(e, dt) {
    const gx = e.gx ?? e.tx, gz = e.gz ?? e.tz;
    const dx = gx - e.x, dz = gz - e.z, d = Math.hypot(dx, dz);
    if (d < 0.003) { e.x = gx; e.z = gz; return false; }
    const pas = Math.min(d, VITESSE * dt);
    let ux = dx / d, uz = dz / d;
    let nx = e.x + ux * pas, nz = e.z + uz * pas;
    const rmin = PLACE.min * 0.98;
    if (Math.hypot(nx, nz) < rmin && Math.hypot(gx, gz) >= rmin) {
      const r0 = Math.hypot(e.x, e.z) || 1e-3;
      let tx = -e.z / r0, tz = e.x / r0; // tangente
      if (tx * ux + tz * uz < 0) { tx = -tx; tz = -tz; }
      nx = e.x + tx * pas; nz = e.z + tz * pas;
      const r1 = Math.hypot(nx, nz); if (r1 < rmin) { nx *= rmin / r1; nz *= rmin / r1; }
      ux = tx; uz = tz;
    }
    // sens de marche à l'écran : on se retourne vers la gauche ou la droite
    const avant = this.projeter(e.x, e.z), apres = this.projeter(nx, nz);
    const ex = apres.x - avant.x, ey = apres.y - avant.y;
    if (Math.abs(ex) > Math.abs(ey) * 0.35 && Math.abs(ex) > 0.05) e.gauche = ex < 0;
    e.x = nx; e.z = nz;
    return true;
  }

  poser(e) {
    const el = e.el, L = this.L; if (!el || !L) return;
    const p = this.projeter(e.x, e.z);
    const h = L.hp * L.f / L.Zc, w = h / RATIO_PERSO; // même taille pour tout le monde, devant comme au fond
    el.style.left = ((p.x - L.ox) / L.k).toFixed(1) + 'px';
    el.style.top = ((p.y - L.oy) / L.k).toFixed(1) + 'px';
    el.style.zIndex = String(100 + Math.round(p.y - L.oy));
    el.style.setProperty('--taille', (w / L.k).toFixed(1) + 'px');
    const ecrase = (p.y - L.yh) / L.f;
    el.style.setProperty('--ecrase', ecrase.toFixed(3));
    el.style.setProperty('--nom-dx', ((e.ndx || 0) / L.k).toFixed(1) + 'px');
    el.style.setProperty('--nom-dy', ((e.ndy || 0) / L.k).toFixed(1) + 'px');
    // Ombre portée : vers l'avant-droite le jour (soleil peint à gauche), à l'opposé du feu la nuit
    const n = this.nuit, r = Math.hypot(e.x, e.z) || 1;
    const jx = 0.85, jz = 0.32, nx = e.x / r, nz = e.z / r;
    let dx = jx * (1 - n) + nx * n, dz = jz * (1 - n) + nz * n;
    const dn = Math.hypot(dx, dz) || 1; dx /= dn; dz /= dn;
    const long = L.hp * (0.42 * (1 - n) + (0.35 + 0.55 * r) * n);
    const bout = this.projeter(e.x + dx * long, e.z + dz * long);
    const lg = 0.3 * L.hp / RATIO_PERSO;
    const cote = this.projeter(e.x - dz * lg, e.z + dx * lg);
    const vx = bout.x - p.x, vy = bout.y - p.y;
    el.style.setProperty('--ombre-l', (Math.hypot(vx, vy) / L.k).toFixed(1) + 'px');
    el.style.setProperty('--ombre-e', (2 * Math.hypot(cote.x - p.x, cote.y - p.y) / L.k).toFixed(1) + 'px');
    el.style.setProperty('--ombre-a', Math.atan2(vy, vx).toFixed(3) + 'rad');
    el.style.setProperty('--ombre-o', (0.5 - n * 0.1).toFixed(2));
    // Lumière : chaude près du feu (surtout la nuit), un peu de brume sur les rangs du fond
    const ch = clamp(1.25 - r * 0.85, 0, 1);
    const fond = clamp((e.z + 1) / 2, 0, 1); // 0 au fond, 1 devant
    const lum = (1 - n) * (0.93 + 0.07 * fond) + n * (0.58 + 0.42 * ch);
    const sep = (1 - n) * 0.07 * ch + n * 0.32 * ch;
    const sat = (1 - n) * (0.9 + 0.1 * fond) + n * (0.95 + 0.2 * ch);
    el.style.setProperty('--eclairage', `brightness(${lum.toFixed(3)}) sepia(${sep.toFixed(3)}) saturate(${sat.toFixed(3)})`);
    el.classList.toggle('vers-gauche', !!e.gauche);
  }

  dessinerSol() {
    const L = this.L, c = this.sol, img = this.texPaves;
    if (!L || !c || !img.complete || !img.naturalWidth) return;
    const W = innerWidth, H = innerHeight, r = Math.min(devicePixelRatio || 1, 1.5);
    if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r)) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
    const motif = ctx.createPattern(img, 'repeat'); if (!motif) return;
    const K = img.naturalWidth / 1.1; // une texture (12 pavés) = 1,1 rayon de place
    const RAYON = 1.75; // pavés jusqu'à 1,75 rayon du feu
    const proj = (x, z) => { const Z = L.Zc - z; return { x: L.cx + L.f * x / Z, y: L.yh + L.f * L.Hc / Z, s: L.f / Z }; };
    const yHaut = Math.max(L.yh + 3, proj(0, -RAYON).y), yBas = Math.min(H, proj(0, RAYON).y);
    ctx.fillStyle = motif;
    for (let y = Math.floor(yHaut); y < yBas; y++) {
      const Z = L.f * L.Hc / (y + 0.5 - L.yh), z = L.Zc - Z, e = L.f / Z;
      motif.setTransform(new DOMMatrix([r * e / K, 0, 0, r, r * L.cx, r * (y - z * K)]));
      ctx.fillRect(0, y * r, c.width, r + 0.5);
    }
    // Fondu : un disque de pavés autour du feu, qui se perd doucement dans la peinture
    const o = proj(0, 0), haut = proj(0, -RAYON).y, bas = yBas, rx = RAYON * o.s, ry = Math.max(1, (bas - haut) / 2);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.setTransform(r, 0, 0, r * ry / rx, r * o.x, r * (haut + bas) / 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.62, 'rgba(0,0,0,.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over';
  }

  cadrerFeu() {
    const L = this.L;
    const p0 = this.projeter(0, 0);
    const e = clamp(L.hp / 0.3, 0.55, 1.35);
    this.echelleFeu = e;
    // Lueur sur le sol peint (dans #fond, mélangée au décor)
    const rx = 1.35 * p0.s, ry = rx * (p0.y - L.yh) / L.f;
    Object.assign(this.lueur.style, { left: p0.x + 'px', top: p0.y + 'px', width: 2 * rx + 'px', height: 2 * ry + 'px' });
    const z = String(100 + Math.round(p0.y - L.oy));
    if (this.feu) {
      // Boîte écran englobant foyer, flammes, braises et fumée
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, y, zz] of [[-0.6, 0, -0.4], [0.6, 0, -0.4], [-0.6, 0, 0.4], [0.6, 0, 0.4], [-0.6, 1.5, 0], [0.6, 1.5, 0]]) {
        const q = this.projeter(x * e, zz * e, y * e);
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
      const boite = { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1 - x0), h: Math.ceil(y1 - y0) };
      this.feu.cadrer(L, boite, Math.min(devicePixelRatio || 1, 1.25), e);
      Object.assign(this.feu.canvas.style, {
        left: (boite.x - L.ox) / L.k + 'px', top: (boite.y - L.oy) / L.k + 'px',
        width: boite.w / L.k + 'px', height: boite.h / L.k + 'px', zIndex: z,
      });
    } else if (this.feuSvg) {
      Object.assign(this.feuSvg.style, {
        left: (p0.x - L.ox) / L.k + 'px', top: (p0.y - L.oy) / L.k + 'px', width: (0.62 * e * p0.s / L.k) + 'px', zIndex: z,
      });
    }
  }

  boucle(now) {
    if (this.detruit) return;
    if (!this.table.isConnected) { this.detruire(); return; }
    this.raf = requestAnimationFrame(this.boucle);
    if (document.hidden) { this.dernier = now; return; }
    const dt = Math.min(0.25, Math.max(0, (now - this.dernier) / 1000)); this.dernier = now; this.t += dt;
    const avantNuit = this.nuit;
    this.nuit += (this.nuitCible - this.nuit) * Math.min(1, dt * 0.9);
    if (Math.abs(this.nuit - this.nuitCible) < 0.002) this.nuit = this.nuitCible;
    const lumiereChange = Math.abs(this.nuit - avantNuit) > 0.0005;
    if (this.sale) {
      const L = this.mettreEnPlace();
      if (L) {
        const trouAvant = this.L?.trou;
        // Passage du salon à la partie : la caméra se lève doucement au lieu de sauter
        if (this.L && this._modeCam !== undefined && this._modeCam !== this.salon) this.travelling = { de: this.L, vers: L, t0: now, d: 1800 };
        else if (this.salon && this.L && (this.L.profond || 0) !== (L.profond || 0)) this.travelling = { de: this.L, vers: L, t0: now, d: 900 }; // salon bondé : la caméra monte (ou redescend) doucement
        else if (this.travelling) this.travelling.vers = L; // la zone a encore bougé pendant le mouvement : on vise la nouvelle mise en place
        this._modeCam = this.salon;
        this.L = L; this.sale = false;
        if (!this.salon) {
          const n = this.etats.size;
          for (const e of this.etats.values()) { const c = placeJeu(e.i ?? 0, n, L.trou || 0, L.double || 0); e.tx = e.gx = c.x; e.tz = e.gz = c.z; if (trouAvant === undefined) { e.x = c.x; e.z = c.z; } }
          this.decalerNoms(L);
        } else { for (const e of this.etats.values()) e.ndx = e.ndy = 0; this.ecarter(true); }
        if (this.decor?.isConnected) {
          const decale = L.decor.s !== 1 || !!L.decor.dy;
          this.decor.style.transform = decale ? `translateY(${L.decor.dy.toFixed(1)}px) scale(${L.decor.s.toFixed(4)})` : '';
          this.decor.classList.toggle('decale', decale);
        }
        this.cadrerFeu();
        this.dessinerSol();
        for (const e of this.etats.values()) this.poser(e);
      }
    }
    if (!this.L) return;
    if (this.travelling) this.avancerTravelling(now);
    if (this.aEcarter) this.ecarter();
    this.clavier(dt);
    for (const e of this.etats.values()) {
      const bouge = this.marcher(e, dt);
      if (bouge || lumiereChange) this.poser(e);
      if (e.el) {
        e.el.classList.toggle('marche', bouge);
        if (!bouge && !this.salon && e.gauche) { e.gauche = false; this.poser(e); } // en partie, tout le monde regarde le feu
      }
    }
    this.lueur.style.opacity = (0.28 + this.nuit * 0.72).toFixed(3);
    // Feu 3D rendu à 30 images/s au plus (deux fois moins de travail, à l'œil c'est pareil)
    if (this.feu && now - (this._dernierFeu || 0) >= 32) { const dtF = Math.min(0.25, (now - (this._dernierFeu || now - 16)) / 1000); this._dernierFeu = now; this.feu.rendre(this.t, dtF, this.nuit); }
  }

  // Caméra intermédiaire entre deux mises en place (mouvement doux)
  avancerTravelling(now) {
    const T = this.travelling, k = Math.min(1, (now - T.t0) / T.d), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const m = (a, b) => a + (b - a) * e;
    const A = T.de, B = T.vers;
    this.L = { ...B, cx: m(A.cx, B.cx), yh: m(A.yh, B.yh), Zc: m(A.Zc, B.Zc), f: m(A.f, B.f), Hc: m(A.Hc, B.Hc), hp: m(A.hp, B.hp), decor: { dy: m(A.decor.dy, B.decor.dy), s: m(A.decor.s, B.decor.s) } };
    if (this.decor?.isConnected) this.decor.style.transform = `translateY(${this.L.decor.dy.toFixed(1)}px) scale(${this.L.decor.s.toFixed(4)})`;
    this.cadrerFeu();
    if ((this._solT = (this._solT || 0) + 1) % 3 === 0 || k >= 1) this.dessinerSol();
    for (const st of this.etats.values()) this.poser(st);
    if (k >= 1) { this.L = B; this.travelling = null; }
  }

  // Avance mon personnage tant qu'une touche de direction est enfoncée (haut = vers le fond de la place)
  clavier(dt) {
    if (!this.touches.size || !this.salon || !this.surSol) return;
    const id = typeof this.moi === 'function' ? this.moi() : this.moi;
    const e = id && this.etats.get(id); if (!e) return;
    let dx = 0, dz = 0;
    for (const c of this.touches) { dx += TOUCHES[c][0]; dz += TOUCHES[c][1]; }
    const n = Math.hypot(dx, dz); if (!n) return;
    const pas = VITESSE * 0.32; // un peu d'avance sur la position actuelle : la marche reste continue
    const b = this.borneMarche(e.x + dx / n * pas, e.z + dz / n * pas);
    this.surSol(b);
  }

  detruire() {
    if (this.detruit) return;
    this.detruit = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    document.fonts?.removeEventListener?.('loadingdone', this.surPolices);
    removeEventListener('resize', this.recadrer);
    this.table.removeEventListener('click', this.surClic);
    removeEventListener('keydown', this.surTouche); removeEventListener('keyup', this.surTouche); removeEventListener('blur', this.surFlou);
    this.feu?.detruire();
    this.lueur.remove(); this.sol?.remove();
    if (this.decor) { this.decor.style.transform = ''; this.decor.classList.remove('decale'); }
    if (this.lumiereDecor) this.lumiereDecor.style.display = '';
    this.table.classList.remove('foule');
    if (this.table.place === this) delete this.table.place;
  }
}
