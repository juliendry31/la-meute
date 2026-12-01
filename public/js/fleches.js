// Flèches de vote sur la place 2,5D : un fin trait au sol, du votant vers le joueur qu'il vise.
// Calque SVG posé dans la table (mêmes coordonnées que les persos). Les positions sont relues
// à chaque image, mais seulement tant qu'il y a des flèches (rien ne tourne en dehors des votes).
const NS = 'http://www.w3.org/2000/svg';
export const COULEURS_FLECHES = { vote: '#ff4d5e', maire: '#ffc940', loups: '#b45cff' };

export class Fleches {
  constructor(table) {
    this.table = table;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'fleches-vote');
    this.svg.setAttribute('aria-hidden', 'true');
    table.append(this.svg);
    this.liste = new Map(); // clé (votant + type) -> { de, vers, type, mienne, g, d }
    this.boucle = this.boucle.bind(this);
    this.raf = 0;
    this.els = new Map(); // persos déjà trouvés (pas de recherche dans la page à chaque image)
  }

  // voulues : [{ de, vers, type: 'vote' | 'maire' | 'loups', mienne }]
  maj(voulues) {
    if (!this.svg.isConnected) this.table.append(this.svg); // la table a pu être vidée
    const gardees = new Set();
    for (const f of voulues) {
      const cle = f.type + ':' + f.de;
      gardees.add(cle);
      const a = this.liste.get(cle);
      if (a && a.vers === f.vers) {
        if (a.mienne !== f.mienne) { a.mienne = f.mienne; a.g.classList.toggle('mienne', f.mienne); a.d = ''; }
        continue;
      }
      if (a) this.retirer(cle);
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'fleche ' + f.type + (f.mienne ? ' mienne' : ''));
      g.innerHTML = '<path class="halo" pathLength="1"/><path class="trait" pathLength="1"/><path class="pointe"/><circle class="depart"/>';
      // ma flèche passe devant les autres
      if (f.mienne) this.svg.append(g); else this.svg.prepend(g);
      this.liste.set(cle, { ...f, g, d: '' });
    }
    for (const cle of [...this.liste.keys()]) if (!gardees.has(cle)) this.retirer(cle);
    if (this.liste.size && !this.raf) this.raf = requestAnimationFrame(this.boucle);
    if (this.liste.size) this.dessiner();
  }

  retirer(cle) {
    const a = this.liste.get(cle); if (!a) return;
    this.liste.delete(cle);
    a.g.classList.add('sort');
    setTimeout(() => a.g.remove(), 260);
  }

  boucle() {
    this.raf = 0;
    if (!this.liste.size || !this.table.isConnected) return;
    if (!document.hidden) this.dessiner();
    this.raf = requestAnimationFrame(this.boucle);
  }

  // Position des pieds d'un perso, lue dans son style (posé par la place) : aucun calcul de mise en page forcé
  point(id) {
    let el = this.els.get(id);
    if (!el?.isConnected) { el = this.table.querySelector(`.joueur[data-id="${CSS.escape(id)}"]`); if (el) this.els.set(id, el); else this.els.delete(id); }
    if (!el || el.style.opacity === '0') return null;
    const x = parseFloat(el.style.left), y = parseFloat(el.style.top), t = parseFloat(el.style.getPropertyValue('--taille'));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(t)) return null;
    return { x, y, t };
  }

  // Une flèche fine posée au sol, des pieds du votant aux pieds de la cible (elle passe sous les persos)
  dessiner() {
    const cache = new Map();
    const pt = (id) => { if (!cache.has(id)) cache.set(id, this.point(id)); return cache.get(id); };
    for (const a of this.liste.values()) {
      const A = pt(a.de), B = pt(a.vers);
      if (!A || !B) { if (a.d) { a.d = ''; a.g.style.display = 'none'; } continue; }
      const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy);
      if (L < 4) continue;
      const ux = dx / L, uy = dy / L;
      // on s'arrête au bord de l'ombre au sol de chacun (ellipse aplatie)
      const bord = (t) => { const rx = t * 0.42, ry = t * 0.15; return 1 / Math.sqrt((ux * ux) / (rx * rx) + (uy * uy) / (ry * ry)); };
      const r0 = bord(A.t), r1 = bord(B.t);
      if (L < r0 + r1 + 6) continue;
      const x0 = A.x + ux * r0, y0 = A.y + uy * r0, x1 = B.x - ux * r1, y1 = B.y - uy * r1;
      const t = (A.t + B.t) / 2;
      const ep = Math.min(2.2, Math.max(1.2, t * 0.022)) * (a.mienne ? 1.5 : 1);
      const lp = Math.min(11, Math.max(6, t * 0.12)), wp = lp * 0.9;
      const xb = x1 - ux * lp * 0.6, yb = y1 - uy * lp * 0.6;
      const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}L${xb.toFixed(1)} ${yb.toFixed(1)}`;
      const cle = d + ep;
      if (cle === a.d) continue;
      a.d = cle; a.g.style.display = '';
      const [halo, trait, pointe, dep] = a.g.children;
      halo.setAttribute('d', d); trait.setAttribute('d', d);
      halo.setAttribute('stroke-width', (ep + 2).toFixed(2)); trait.setAttribute('stroke-width', ep.toFixed(2));
      const bx = x1 - ux * lp, by = y1 - uy * lp, nx = -uy * wp / 2, ny = ux * wp / 2;
      pointe.setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)}L${(bx + nx).toFixed(1)} ${(by + ny).toFixed(1)}L${(bx - nx).toFixed(1)} ${(by - ny).toFixed(1)}Z`);
      dep.setAttribute('cx', x0.toFixed(1)); dep.setAttribute('cy', y0.toFixed(1)); dep.setAttribute('r', '0');
    }
  }

  detruire() {
    cancelAnimationFrame(this.raf); this.raf = 0;
    this.liste.clear(); this.svg.remove();
  }
}
