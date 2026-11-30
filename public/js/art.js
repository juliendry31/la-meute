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

// ---------- Logo : écusson, lune et loup qui hurle (SVG dessiné à la main) ----------
// Le loup = un cou à crinière + une tête dessinée de profil puis basculée vers la lune.
const LOUP_COU = 'M38 54Q38 66 33 74Q31 80 26 84Q30 85 32 86Q30 96 22 104Q26 105 28 107Q26 116 22 128L92 128Q87 118 89 108Q85 109 82 107Q86 99 86 90Q82 92 79 92Q82 84 80 76Q77 78 74 78Q74 68 78 56Z';
const LOUP_TETE = 'M-9 4Q-11-4-5-9L-7-27Q0-21 2-13L5-31Q11-22 13-13Q19-12 24-8Q37-6 50-6Q54-6.5 56-3.5Q57 0 53.5 1.2L37 4L48 6.5Q48 10 44 11Q36 13 30 14Q24 17 20 21Q19 18 17 18Q14 22 9 24Q9 21 7 20Z';
const ECU_CHAMP = 'M60 16L66 10C78 13 90 10 101 15L101 62C101 92 82 109 60 119C38 109 19 92 19 62L19 15C30 10 42 13 54 10Z';
let nLogo = 0;
export function emblemeLoup(cls = 'logo-loup') {
  const k = 'lm' + (++nLogo);
  return `<svg class="${cls}" viewBox="0 0 120 132" aria-hidden="true"><defs>
    <linearGradient id="${k}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd884"/><stop offset=".5" stop-color="#ff9640"/><stop offset="1" stop-color="#d9481f"/></linearGradient>
    <linearGradient id="${k}c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3d72"/><stop offset=".7" stop-color="#121a38"/><stop offset="1" stop-color="#0b1022"/></linearGradient>
    <radialGradient id="${k}l" cx=".4" cy=".36" r=".72"><stop offset="0" stop-color="#fff3cf"/><stop offset=".55" stop-color="#ffcd6a"/><stop offset="1" stop-color="#f28a2e"/></radialGradient>
    <clipPath id="${k}e"><path d="${ECU_CHAMP}"/></clipPath>
    <g id="${k}w"><path d="${LOUP_COU}"/><path transform="translate(47 62) rotate(-42)" d="${LOUP_TETE}"/></g></defs>
    <path d="M60 0L69 4C84 6 100 1 112 8L112 62C112 98 90 118 60 130C30 118 8 98 8 62L8 8C20 1 36 6 51 4Z" fill="#1a0c05"/>
    <path d="M60 4L68 7.5C82 9 97 5 108 11L108 62C108 95 87 114 60 125C33 114 12 95 12 62L12 11C23 5 38 9 52 7.5Z" fill="url(#${k}r)"/>
    <path d="M14 13C24 8 38 11 52.5 9.6L60 6.4L67.5 9.6C82 11 96 7 106 13" fill="none" stroke="#fff6dc" stroke-opacity=".55" stroke-width="1.2" stroke-linecap="round"/>
    <path d="${ECU_CHAMP}" fill="url(#${k}c)" stroke="#1a0c05" stroke-width="2" stroke-linejoin="round"/>
    <g clip-path="url(#${k}e)">
      <circle cx="73" cy="42" r="31" fill="#ffb547" opacity=".16"/>
      <circle cx="73" cy="42" r="25" fill="url(#${k}l)"/>
      <g fill="#ffe2a8"><path d="M91 72l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z"/><circle cx="40" cy="22" r="1.1"/><circle cx="27" cy="31" r=".9"/><circle cx="95" cy="88" r=".8"/></g>
      <use href="#${k}w" fill="#ffa54a" stroke="#ffa54a" stroke-width="2.2" stroke-linejoin="round"/>
      <use href="#${k}w" fill="#140b10"/>
      <path transform="translate(47 62) rotate(-42)" d="M15-5Q19-8.5 24-6.5Q20-3 15-5Z" fill="#ffb547"/>
    </g></svg>`;
}

export function logo(cls = '') {
  return `<div class="logo ${cls}">${emblemeLoup()}<span>La Meute</span></div>`;
}

export const CREDITS = 'Icônes : game-icons.net (Lorc, Delapouite et contributeurs, CC BY 3.0) · Ornements et sons d\'interface : Kenney.nl (CC0)';
