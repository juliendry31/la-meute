// Éléments graphiques de La Meute.
// Décors et cartes : peints par outils-art/*.py. Icônes : game-icons.net (CC BY 3.0). Ornements : Kenney (CC0).
import { ICONES, PORTRAITS } from './icones.js';

const svgGI = (corps, cls = '', attrs = '') => `<svg class="${cls}" viewBox="0 0 512 512" aria-hidden="true" ${attrs}>${corps}</svg>`;

// ---------- Décor : la place du village (deux peintures, jour et nuit, en fondu) ----------
export function scene() {
  return `<div class="decor" aria-hidden="true">
    <img class="decor-nuit" src="/img/place-nuit.webp" srcset="/img/place-nuit-petit.webp 1280w, /img/place-nuit.webp 2560w" sizes="100vw" alt="">
    <img class="decor-jour" src="/img/place-jour.webp" srcset="/img/place-jour-petit.webp 1280w, /img/place-jour.webp 2560w" sizes="100vw" alt="">
    <div class="brume b1"></div><div class="brume b2"></div>
    <div class="lumiere-feu"></div>
    <div class="vignette"></div>
  </div>`;
}

export function feu() {
  return `<svg class="feu" viewBox="0 0 200 200" aria-hidden="true">
    <defs><radialGradient id="g-braise" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf6b"/><stop offset="1" stop-color="#ff7a2a" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="172" rx="82" ry="16" fill="#0a0806" opacity=".6"/>
    <ellipse cx="100" cy="160" rx="60" ry="18" fill="url(#g-braise)" opacity=".7"/>
    <g class="pierres">${[...Array(11)].map((_, i) => { const a = Math.PI * (i / 10); return `<ellipse cx="${(100 - Math.cos(a) * 74).toFixed(0)}" cy="${(170 + Math.sin(a) * 7).toFixed(0)}" rx="14" ry="9" fill="${['#4b4741', '#5d5850', '#3d3a35'][i % 3]}" stroke="#1d1b18" stroke-width="1.5"/>`; }).join('')}</g>
    <rect x="38" y="150" width="124" height="15" rx="7" fill="#3a2414" stroke="#1d120a" stroke-width="2" transform="rotate(-13 100 158)"/>
    <rect x="38" y="150" width="124" height="15" rx="7" fill="#4d311b" stroke="#1d120a" stroke-width="2" transform="rotate(15 100 158)"/>
    <g class="flammes">
      <path class="fl1" d="M100 34 C122 78 152 94 140 135 C131 162 69 162 60 135 C50 98 84 82 100 34 Z" fill="#b8351a"/>
      <path class="fl2" d="M100 66 C116 96 134 108 125 137 C118 156 82 156 75 137 C68 112 91 98 100 66 Z" fill="#ec8a2c"/>
      <path class="fl3" d="M100 96 C109 113 120 120 114 139 C109 152 91 152 86 139 C81 124 95 115 100 96 Z" fill="#ffd36b"/>
    </g>
    <g class="braises"><circle cx="92" cy="60" r="2"/><circle cx="112" cy="40" r="1.6"/><circle cx="100" cy="20" r="1.4"/><circle cx="84" cy="34" r="1.2"/></g>
  </svg>`;
}

// ---------- Cartes de rôle ----------
export function carteRole(role, nom, _camp, petit = false) {
  return `<img class="carte-img" src="/img/cartes/${role}${petit ? '-petit' : ''}.webp" alt="${nom}" draggable="false">`;
}
export function dosCarte(petit = false) {
  return `<img class="carte-img" src="/img/cartes/dos${petit ? '-petit' : ''}.webp" alt="" draggable="false">`;
}

// ---------- Symboles de rôle et icônes ----------
export const sigil = (r) => ICONES[r] ? svgGI(ICONES[r], 'sigil') : '';
export const icone = (n, cls = '') => ICONES[n] ? svgGI(ICONES[n], 'ico ' + cls) : '';

// ---------- Avatars des invités : portraits peints en médaillon ----------
const TEINTES = [['#6b3d2e', '#2a1510'], ['#4b5d3a', '#1a2412'], ['#2f4c5a', '#0f1d24'], ['#5d4a6b', '#211a29'], ['#7a5a24', '#2b1f0b'], ['#3d4a55', '#131a20'], ['#6e2f3a', '#260f14'], ['#455e57', '#16211e']];
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export function avatarInvite(nom, id = nom) {
  const k = hash(id); const [c1, c2] = TEINTES[k % TEINTES.length]; const p = PORTRAITS[(k >>> 3) % PORTRAITS.length];
  const g = 'av' + (k % 100000);
  return `<svg viewBox="0 0 512 512" class="avatar-svg" aria-hidden="true">
    <defs><radialGradient id="${g}" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs>
    <circle cx="256" cy="256" r="256" fill="url(#${g})"/>
    <g transform="translate(76 92) scale(.7)" fill="#ead9b4" opacity=".92">${p.replace(/fill="currentColor"/g, '')}</g></svg>`;
}

export function logo(cls = '') {
  return `<div class="logo ${cls}">${svgGI(ICONES.hurlement, 'logo-loup')}<span>La Meute</span></div>`;
}

export const CREDITS = 'Icônes : game-icons.net (Lorc, Delapouite et contributeurs, CC BY 3.0) · Ornements et sons d\'interface : Kenney.nl (CC0)';
