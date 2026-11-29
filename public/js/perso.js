// Personnages de La Meute : un villageois unique par joueur, généré depuis son identifiant.
// Dessinés pour La Meute. Toutes les parties (yeux, bouches, sourcils, bras) existent dans le SVG ;
// le CSS choisit lesquelles afficher selon l'état (parle, dort, mort, réactions…) et les anime.

const PEAUX = ['#f2d0b1', '#e6b993', '#d29c74', '#b47a52', '#8d5a3b', '#66402a'];
const CHEVEUX = ['#221712', '#4a2e1e', '#7a4c28', '#c99a48', '#9a3a24', '#d9d2c4', '#2f3346', '#5a2f52'];
const TENUES = [['#9c4436', '#6e2c22'], ['#4a6386', '#33475f'], ['#5c7448', '#3f5131'], ['#7a5a3a', '#553d26'], ['#a8803e', '#7a5b28'], ['#4e7a78', '#355755'], ['#7a4256', '#552c3b'], ['#6a6a5e', '#4a4a41']];
const HABITS = ['tunique', 'tablier', 'gilet', 'cape', 'robe', 'bure', 'gilet', 'tablier'];
const OBJETS = ['rien', 'fourche', 'lanterne', 'panier', 'baton', 'livre', 'rien', 'fourche'];
const PILOSITE = ['rien', 'rien', 'rien', 'moustache', 'barbe-courte', 'rien'];
const PANTALONS = ['#2e2a38', '#3d3026', '#26324a', '#33402f'];
const IRIS = ['#5b3a1e', '#3b6fb0', '#3f8a4f', '#7a5a2a', '#5a4a8a', '#2e5e6e'];
const COIFFURES = ['court', 'meche', 'long', 'chignon', 'herisse', 'boucle', 'tresses', 'rase'];
const ACCESSOIRES = ['aucun', 'aucun', 'paille', 'beret', 'capuche', 'coiffe', 'fichu', 'barbe', 'bonnet', 'paille', 'lunettes', 'capuche'];
const TRAIT = '#221822';

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const choix = (t, h, k) => t[(h >>> (k * 3)) % t.length];

export function traits(id) {
  const h = hash(id), h2 = hash(id + '#');
  return {
    peau: choix(PEAUX, h, 0), cheveux: choix(CHEVEUX, h, 1), tenue: choix(TENUES, h, 2), pantalon: choix(PANTALONS, h2, 0),
    coiffure: choix(COIFFURES, h, 4), accessoire: choix(ACCESSOIRES, h2, 2), iris: choix(IRIS, h2, 4),
    habit: choix(HABITS, h2, 5), objet: choix(OBJETS, h2, 6), pilosite: choix(PILOSITE, h, 6), taches: (h2 >>> 20) % 5 === 0,
    delai: (h % 1000) / 1000, uid: 'p' + (h % 1e7).toString(36),
  };
}

function coiffure(t, c) {
  const s = `fill="${c}" stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round"`;
  const reflet = `<path d="M40 36 Q50 28 64 29" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/>`;
  const meches = `<path d="M46 34 Q50 40 48 46 M60 30 Q62 37 58 42 M72 33 Q75 39 72 44" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.8" stroke-linecap="round"/>`;
  switch (t) {
    case 'court': return { avant: `<path ${s} d="M29 58 C26 34 40 22 60 22 C80 22 94 34 91 58 C88 46 82 40 74 38 C70 45 62 47 55 41 C50 46 42 45 38 41 C33 46 31 51 29 58 Z"/>${meches}${reflet}` };
    case 'meche': return { avant: `<path ${s} d="M28 62 C22 36 38 21 62 21 C84 21 96 36 91 58 C86 42 76 34 62 34 C58 44 50 52 40 55 C35 57 31 59 28 62 Z"/>${meches}${reflet}` };
    case 'long': return {
      arriere: `<path ${s} d="M27 56 Q24 22 60 22 Q96 22 93 56 L96 100 Q87 106 80 98 L80 62 L40 62 L40 98 Q33 106 24 100 Z"/>`,
      avant: `<path ${s} d="M29 56 C29 34 42 24 60 24 C78 24 91 34 91 56 C84 46 74 42 66 44 C62 40 58 40 54 44 C46 42 36 46 29 56 Z"/>${meches}${reflet}` };
    case 'chignon': return { avant: `<circle ${s} cx="60" cy="20" r="11"/><path d="M53 16 Q60 12 66 17" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/><path ${s} d="M29 57 C29 35 42 26 60 26 C78 26 91 35 91 57 C84 45 72 40 60 40 C48 40 36 45 29 57 Z"/>${reflet}` };
    case 'herisse': return { avant: `<path ${s} d="M30 57 C28 42 33 31 41 27 Q41 21 47 22 Q51 17 57 21 Q62 16 67 21 Q73 18 76 24 Q83 25 82 31 C89 37 92 46 90 58 Q86 46 74 41 Q66 46 58 42 Q48 47 40 43 Q33 48 30 57 Z"/>` };
    case 'boucle': return { avant: `<g ${s}>${[[30, 52, 7], [90, 52, 7], [36, 40, 10], [84, 40, 10], [46, 30, 11], [74, 30, 11], [60, 26, 12]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g><g fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"><path d="M41 36 q4 -4 8 -3"/><path d="M55 22 q4 -4 9 -2"/><path d="M70 26 q4 -3 8 -1"/></g>` };
    case 'tresses': return {
      arriere: `<g ${s}><path d="M30 60 Q22 80 30 104 Q36 108 38 100 Q32 82 38 64 Z"/><path d="M90 60 Q98 80 90 104 Q84 108 82 100 Q88 82 82 64 Z"/></g>`,
      avant: `<path ${s} d="M29 57 C29 35 42 25 60 25 C78 25 91 35 91 57 C80 44 70 40 60 47 C50 40 40 44 29 57 Z"/>${meches}${reflet}` };
    default: return { avant: `<path fill="${c}" opacity=".5" d="M34 46 Q42 30 60 29 Q78 30 86 46 Q74 38 60 38 Q46 38 34 46 Z"/>` };
  }
}

function accessoire(a, tenue) {
  const s = `stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round"`;
  switch (a) {
    case 'paille': return `<g ${s}><ellipse cx="60" cy="33" rx="42" ry="9" fill="#d8b562"/><path fill="#c9a24a" d="M38 33 Q40 12 60 12 Q80 12 82 33 Z"/><path fill="#7e2c24" stroke="none" d="M39 27 H81 V32 H39 Z"/></g>`;
    case 'beret': return `<g ${s}><path fill="${tenue[1]}" d="M28 40 Q30 16 62 16 Q92 18 92 36 Q80 30 62 32 Q42 33 28 40 Z"/><circle cx="62" cy="15" r="3" fill="${tenue[1]}"/></g>`;
    case 'capuche': return `<path ${s} fill="${tenue[1]}" d="M22 74 Q16 16 60 14 Q104 16 98 74 Q92 62 90 50 Q86 30 60 30 Q34 30 30 50 Q28 62 22 74 Z"/><path d="M34 30 Q60 18 86 30" fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="3" stroke-linecap="round"/>`;
    case 'bandana': return `<g ${s}><path fill="#8e2f28" d="M29 47 Q31 26 60 24 Q89 26 91 47 Q76 38 60 38 Q44 38 29 47 Z"/><path fill="#8e2f28" d="M90 44 L103 40 L99 52 Z"/></g>`;
    case 'lunettes': return `<g class="lunettes" fill="rgba(200,230,255,.25)" ${s}><circle cx="47" cy="60" r="8.5"/><circle cx="73" cy="60" r="8.5"/><path d="M55.5 60 H64.5" fill="none"/></g>`;
    case 'barbe': return `<path ${s} fill="#4a2e1e" d="M34 66 Q36 96 60 98 Q84 96 86 66 Q80 76 72 76 Q66 72 60 74 Q54 72 48 76 Q40 76 34 66 Z"/>`;
    case 'bonnet': return `<g ${s}><path fill="${tenue[0]}" d="M30 44 Q30 14 60 14 Q90 14 90 44 Z"/><rect x="27" y="38" width="66" height="10" rx="5" fill="#d8cfbd"/></g>`;
    case 'coiffe': return `<g ${s}><path fill="#ece4d2" d="M27 58 C24 30 40 18 60 18 C80 18 96 30 93 58 C88 44 78 36 60 36 C42 36 32 44 27 58 Z"/><path d="M36 32 Q60 24 84 32" fill="none" stroke="#c9bea8" stroke-width="2"/><path fill="#ece4d2" d="M30 60 L26 74 L33 72 Z M90 60 L94 74 L87 72 Z"/></g>`;
    case 'fichu': return `<g ${s}><path fill="${tenue[0]}" d="M28 52 C26 28 42 20 60 20 C78 20 94 28 92 52 C86 42 76 38 60 38 C44 38 34 42 28 52 Z"/><path fill="${tenue[1]}" d="M84 44 L98 58 L88 60 Z"/><g fill="#fff" opacity=".35" stroke="none"><circle cx="44" cy="30" r="2"/><circle cx="58" cy="26" r="2"/><circle cx="72" cy="28" r="2"/><circle cx="52" cy="34" r="1.6"/><circle cx="66" cy="33" r="1.6"/></g></g>`;
    default: return '';
  }
}

function objetDroite(o) {
  const s = `stroke="${TRAIT}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  switch (o) {
    case 'fourche': return `<path d="M88 40 L85 150" stroke="${TRAIT}" stroke-width="6" stroke-linecap="round"/><path d="M88 40 L85 150" stroke="#8a6238" stroke-width="3.2" stroke-linecap="round"/><path fill="none" ${s} stroke-width="5" d="M78 44 Q88 50 98 44 M78 44 L77 26 M88 46 L88 24 M98 44 L99 26"/><path fill="none" stroke="#b9c0c8" stroke-width="2.4" stroke-linecap="round" d="M78 44 Q88 50 98 44 M78 44 L77 26 M88 46 L88 24 M98 44 L99 26"/>`;
    case 'lanterne': return `<g><path d="M86.5 126 V132" stroke="${TRAIT}" stroke-width="2"/><path fill="#3a2e22" ${s} d="M80 132 H93 L91.5 135 H81.5 Z"/><rect x="81.5" y="135" width="10" height="13" rx="1.5" fill="#ffd27a" ${s}/><path d="M86.5 135 V148 M81.5 141.5 H91.5" stroke="${TRAIT}" stroke-width="1.4"/><path fill="#3a2e22" ${s} d="M81 148 H92 L90.5 151 H82.5 Z"/><circle class="halo-lanterne" cx="86.5" cy="141" r="18" fill="#ffcf7a" opacity=".22"/></g>`;
    case 'baton': return `<path d="M90 60 L86 152" stroke="${TRAIT}" stroke-width="6" stroke-linecap="round"/><path d="M90 60 L86 152" stroke="#7a5432" stroke-width="3.2" stroke-linecap="round"/><path d="M90 60 Q96 54 92 48" fill="none" stroke="${TRAIT}" stroke-width="6" stroke-linecap="round"/><path d="M90 60 Q96 54 92 48" fill="none" stroke="#7a5432" stroke-width="3.2" stroke-linecap="round"/>`;
    default: return '';
  }
}
function objetGauche(o) {
  const s = `stroke="${TRAIT}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  switch (o) {
    case 'panier': return `<g><path fill="none" ${s} stroke-width="3" d="M24 118 Q34 100 44 118"/><path fill="#b98a4e" ${s} d="M20 118 H48 L45 134 Q34 137 23 134 Z"/><path d="M22 124 H46 M23 129 H45 M30 118 L31 135 M38 118 L37 135" stroke="#7a5428" stroke-width="1.3"/><circle cx="29" cy="116" r="4" fill="#c0392b" ${s} stroke-width="1.4"/><circle cx="38" cy="115" r="4" fill="#d9a441" ${s} stroke-width="1.4"/></g>`;
    case 'livre': return `<g transform="rotate(-12 34 120)"><rect x="24" y="112" width="20" height="15" rx="2" fill="#6e2a22" ${s}/><path d="M27 115 H41 M27 124 H41" stroke="#d9b062" stroke-width="1.4"/></g>`;
    default: return '';
  }
}

export function perso(id) {
  const t = traits(id); const u = t.uid;
  const [tenue, tenueOmbre] = t.tenue;
  const c = coiffure(t.coiffure, t.cheveux);
  const capuche = t.accessoire === 'capuche';
  const s = `stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
  const fin = `stroke="${TRAIT}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
  const oeil = (x) => `<g class="oeil"><ellipse cx="${x}" cy="60" rx="5.4" ry="6" fill="#fff" ${fin}/><circle cx="${x + .6}" cy="61" r="4" fill="${t.iris}"/><circle cx="${x + .6}" cy="61" r="2.2" fill="#140c18"/><circle cx="${x + 2}" cy="59" r="1.4" fill="#fff"/><path d="M${x - 6} 57 Q${x} 53.5 ${x + 6} 57" fill="none" stroke="${TRAIT}" stroke-width="2.8" stroke-linecap="round"/></g>`;
  const sourcil = t.cheveux === '#d9d2c4' ? '#8a8072' : t.cheveux;
  const longue = t.habit === 'robe' || t.habit === 'bure';
  const brun = '#5e4630', lin = '#e3d6bd';
  const torseCouleur = t.habit === 'gilet' ? lin : t.habit === 'bure' ? '#6b4f36' : tenue;
  const habit = {
    tablier: `<path fill="#e9dfca" ${fin} d="M47 96 H73 V106 Q80 108 79 132 Q60 136 41 132 Q40 108 47 106 Z"/><path d="M47 96 L44 88 M73 96 L76 88" stroke="${TRAIT}" stroke-width="1.6"/><path d="M52 112 H68 V122 H52 Z" fill="none" stroke="#b9ab8e" stroke-width="1.4"/>`,
    gilet: `<path fill="${tenue}" ${fin} d="M39 93 Q46 86 53 86 L56 131 L43 133 Q37 133 37 128 Q34 104 39 93 Z"/><path fill="${tenueOmbre}" ${fin} d="M81 93 Q74 86 67 86 L64 131 L77 133 Q83 133 83 128 Q86 104 81 93 Z"/><circle cx="54.5" cy="100" r="1.6" fill="#d9b04f"/><circle cx="54.8" cy="110" r="1.6" fill="#d9b04f"/>`,
    cape: `<path fill="${tenueOmbre}" ${fin} d="M33 98 Q35 84 60 82 Q85 84 87 98 Q87 106 80 108 L60 99 L40 108 Q33 106 33 98 Z"/><circle cx="60" cy="96" r="3.4" fill="#d9b04f" ${fin}/>`,
    robe: `<path fill="${lin}" ${fin} d="M51 86 L60 100 L69 86 Q64 88 60 88 Q56 88 51 86 Z"/><path d="M45 96 Q60 102 75 96" fill="none" stroke="${tenueOmbre}" stroke-width="2"/>`,
    bure: `<path fill="#5a4230" ${fin} d="M36 98 Q38 84 60 82 Q82 84 84 98 Q74 104 60 104 Q46 104 36 98 Z"/><path d="M38 116 Q60 121 82 116" fill="none" stroke="#c9b27a" stroke-width="3"/><path d="M60 118 L57 132 M60 118 L63 130" stroke="#c9b27a" stroke-width="2.2" stroke-linecap="round"/>`,
  }[t.habit] || '';
  // Proportions plus « héroïques » : tête un peu plus petite, buste et jambes allongés.
  return `<svg class="perso-svg" viewBox="0 -16 120 166" style="--d:${t.delai}" aria-hidden="true">
  <defs>
    <radialGradient id="${u}v" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
    <linearGradient id="${u}t" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
  </defs>
  <g class="tombe"><path fill="#8a93a3" ${s} d="M40 146 V100 Q40 80 60 80 Q80 80 80 100 V146 Z"/><path fill="#6c7484" d="M70 84 Q80 90 80 100 V146 H72 V100 Q72 90 70 84 Z"/><path d="M60 94 V120 M50 102 H70" stroke="#4b5260" stroke-width="4" stroke-linecap="round"/><path d="M36 146 Q44 138 50 146 M70 146 Q78 138 84 146" fill="#4f8a43" stroke="${TRAIT}" stroke-width="1.6"/></g>
  <ellipse class="ombre" cx="60" cy="144" rx="28" ry="5.5" fill="rgba(0,0,0,.4)"/>
  <g class="corps">
    ${t.habit === 'cape' ? `<path fill="${tenueOmbre}" ${s} d="M38 80 L30 140 Q60 147 90 140 L82 80 Z"/><path d="M42 96 L37 138 M78 96 L83 138" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/>` : ''}
    <g class="jambes">
      ${longue ? `<path fill="${t.habit === 'bure' ? '#6b4f36' : tenue}" ${s} d="M40 104 L35 136 Q60 142 85 136 L80 104 Z"/><path d="M50 110 L47 137 M70 110 L73 137" stroke="#000" stroke-opacity=".22" stroke-width="1.6"/>`
      : `<path fill="${t.pantalon}" ${s} d="M46 104 L45 137 Q45 140 50 140 Q55 140 55 137 L57 106 Z"/><path fill="${t.pantalon}" ${s} d="M74 104 L75 137 Q75 140 70 140 Q65 140 65 137 L63 106 Z"/>`}
      <path fill="#2e211a" ${s} d="M41 140 Q41 134 50 134 Q57 134 57 140 Q57 145 49 145 Q41 145 41 140 Z"/><path fill="#2e211a" ${s} d="M79 140 Q79 134 70 134 Q63 134 63 140 Q63 145 71 145 Q79 145 79 140 Z"/>
      <path d="M44 138 Q49 136 54 138 M66 138 Q71 136 76 138" stroke="#fff" stroke-opacity=".2" stroke-width="1.5" fill="none"/>
    </g>
    <g transform="translate(0 -14)">
      <g class="bras-g"><path fill="${t.habit === 'gilet' ? lin : torseCouleur}" ${s} d="M40 90 Q29 100 28 116 Q28 122 34 122 Q38 122 39 116 Q40 104 46 96 Z"/><path fill="${tenueOmbre}" opacity=".6" d="M29 112 Q29 118 34 119 Q38 119 39 114 L39 112 Q34 114 29 112 Z"/>${objetGauche(t.objet)}<path fill="${t.peau}" ${s} d="M28.5 120 Q28 128 33.5 128.5 Q39 128 39 121.5 Q34 124 28.5 120 Z"/></g>
      <g class="bras-d">${objetDroite(t.objet)}<path fill="${t.habit === 'gilet' ? lin : torseCouleur}" ${s} d="M80 90 Q91 100 92 116 Q92 122 86 122 Q82 122 81 116 Q80 104 74 96 Z"/><path fill="${tenueOmbre}" opacity=".6" d="M91 112 Q91 118 86 119 Q82 119 81 114 L81 112 Q86 114 91 112 Z"/><path fill="${t.peau}" ${s} d="M91.5 120 Q92 128 86.5 128.5 Q81 128 81 121.5 Q86 124 91.5 120 Z"/></g>
      <path class="torse" fill="${torseCouleur}" ${s} d="M37 128 Q34 104 39 93 Q46 85 60 84 Q74 85 81 93 Q86 104 83 128 Q83 133 77 133 L43 133 Q37 133 37 128 Z"/>
      <path fill="url(#${u}t)" d="M37 128 Q34 104 39 93 Q46 85 60 84 Q74 85 81 93 Q86 104 83 128 Q83 133 77 133 L43 133 Q37 133 37 128 Z"/>
      <path d="M47 100 Q46 114 48 130 M72 102 Q74 116 72 130" fill="none" stroke="${tenueOmbre}" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>
      ${t.habit === 'tunique' || t.habit === 'tablier' ? `<path fill="#e9dfcf" ${fin} d="M51 86 L60 100 L69 86 Q64 88 60 88 Q56 88 51 86 Z"/><path fill="${tenueOmbre}" ${fin} d="M48 85 L60 100 L56 102 L45 88 Z M72 85 L60 100 L64 102 L75 88 Z"/>` : ''}
      ${t.habit !== 'bure' && t.habit !== 'robe' ? `<path fill="#4a2f20" ${fin} d="M37.5 112 Q60 116 82.5 112 L82.8 119 Q60 123 37.2 119 Z"/><rect x="55.5" y="112.5" width="9" height="8.5" rx="2.2" fill="#d9b04f" ${fin}/><rect x="58" y="115" width="4" height="3.4" rx="1" fill="#4a2f20"/>` : ''}
      ${habit}
      ${t.habit === 'tunique' || t.habit === 'gilet' ? `<path fill="#6e4528" ${fin} d="M68 120 h9 v8 q0 3 -3 3 h-3 q-3 0 -3 -3 z"/><path d="M68 122.5 h9" stroke="${TRAIT}" stroke-width="1.4"/>` : ''}
      <g class="tete"><g transform="translate(6 9) scale(.9)">
        ${c.arriere && !capuche ? c.arriere : ''}
        ${capuche ? accessoire('capuche', t.tenue) : ''}
        <path fill="${t.peau}" ${s} d="M54 80 L54 92 Q60 95 66 92 L66 80 Z"/>
        <path fill="${t.peau}" ${s} d="M31 58 Q25 57 25 63 Q26 70 33 69 Z M89 58 Q95 57 95 63 Q94 70 87 69 Z"/>
        <path fill="${t.peau}" ${s} d="M30 55 C30 33 44 26 60 26 C76 26 90 33 90 55 C90 72 80 87 60 87 C40 87 30 72 30 55 Z"/>
        <path fill="url(#${u}v)" d="M30 55 C30 33 44 26 60 26 C76 26 90 33 90 55 C90 72 80 87 60 87 C40 87 30 72 30 55 Z"/>
        <ellipse cx="42" cy="71" rx="6" ry="3.5" fill="#e07a6a" opacity=".18"/><ellipse cx="78" cy="71" rx="6" ry="3.5" fill="#e07a6a" opacity=".18"/>
        <path d="M59 62.5 Q56.6 68.5 59.6 69.6 Q61.6 70 63 68.6" fill="none" stroke="${TRAIT}" stroke-opacity=".6" stroke-width="1.8" stroke-linecap="round"/>
        ${t.taches ? `<g fill="#9a5a3a" opacity=".5">${[[40, 67], [43, 70], [45, 66], [75, 66], [77, 70], [80, 67]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9"/>`).join('')}</g>` : ''}
        <g class="yeux-ouverts">${oeil(47)}${oeil(73)}</g>
        <g class="yeux-fermes"><path d="M41.5 61 Q47 65 52.5 61 M67.5 61 Q73 65 78.5 61" fill="none" ${s} stroke-width="2.6"/></g>
        <g class="yeux-heureux"><path d="M41.5 63 Q47 56 52.5 63 M67.5 63 Q73 56 78.5 63" fill="none" ${s} stroke-width="2.8"/></g>
        <g class="yeux-mi"><ellipse cx="47" cy="61.5" rx="5.4" ry="3.8" fill="#fff" ${fin}/><ellipse cx="73" cy="61.5" rx="5.4" ry="3.8" fill="#fff" ${fin}/><circle cx="50" cy="62" r="2.6" fill="#140c18"/><circle cx="76" cy="62" r="2.6" fill="#140c18"/><path d="M40.5 58.5 H53.5 M66.5 58.5 H79.5" ${s} stroke-width="2.8"/></g>
        <g class="yeux-x"><path d="M43 56 L51 64 M51 56 L43 64 M69 56 L77 64 M77 56 L69 64" ${s} stroke-width="2.6"/></g>
        <g class="yeux-loup"><ellipse cx="47" cy="60.5" rx="6" ry="4.6" fill="#ffd34d"/><ellipse cx="73" cy="60.5" rx="6" ry="4.6" fill="#ffd34d"/><ellipse cx="47" cy="60.5" rx="1.6" ry="4.2" fill="#2a0606"/><ellipse cx="73" cy="60.5" rx="1.6" ry="4.2" fill="#2a0606"/><path d="M40 54 L54 58 M80 54 L66 58" ${s} stroke-width="2.8"/></g>
        <g class="sourcils"><path d="M41 50.5 Q47 47.5 53.5 49.5 M66.5 49.5 Q73 47.5 79 50.5" fill="none" stroke="${sourcil}" stroke-width="3.6" stroke-linecap="round"/></g>
        <g class="sourcils-colere"><path d="M41 46 L53 51.5 M79 46 L67 51.5" fill="none" ${s} stroke-width="3.2"/></g>
        <g class="sourcils-hauts"><path d="M41.5 45 Q47 40.5 53 44.5 M67 44.5 Q73 40.5 78.5 45" fill="none" ${s} stroke-width="3.2"/></g>
        <g class="sourcils-tristes"><path d="M41 51 L53 46.5 M79 51 L67 46.5" fill="none" ${s} stroke-width="3.2"/></g>
        <path class="b-sourire" d="M54.5 74.5 Q60 77 65.5 74.5" fill="none" ${s} stroke-width="2.4"/>
        <g class="b-parle"><ellipse cx="60" cy="75" rx="5" ry="4.4" fill="#5e1c28" ${fin}/><ellipse cx="60" cy="77" rx="3" ry="1.6" fill="#d9707c"/></g>
        <g class="b-rire"><path d="M50.5 71 Q60 72.5 69.5 71 Q68 84 60 84 Q52 84 50.5 71 Z" fill="#5e1c28" ${fin}/><path d="M52 72 Q60 73.5 68 72 L67.5 75 Q60 76.5 52.5 75 Z" fill="#fff"/></g>
        <g class="b-o"><ellipse cx="60" cy="76" rx="3.6" ry="4.4" fill="#5e1c28" ${fin}/></g>
        <path class="b-triste" d="M54 78 Q60 73 66 78" fill="none" ${s} stroke-width="2.4"/>
        <path class="b-louche" d="M54 76 Q61 74 67 75.5" fill="none" ${s} stroke-width="2.4"/>
        ${t.pilosite === 'moustache' ? `<path fill="${sourcil}" stroke="${TRAIT}" stroke-width="1.6" stroke-linejoin="round" d="M51 72.5 Q55 69 60 71 Q65 69 69 72.5 Q65 74.5 60 73 Q55 74.5 51 72.5 Z"/>` : ''}
        ${t.pilosite === 'barbe-courte' ? `<path fill="${sourcil}" opacity=".35" d="M34 64 Q36 86 60 87 Q84 86 86 64 Q82 78 72 80 Q60 84 48 80 Q38 78 34 64 Z"/>` : ''}
        ${capuche ? '' : c.avant}
        ${capuche ? '' : accessoire(t.accessoire, t.tenue)}
        <g class="couronne"><path fill="#e2b93f" ${s} d="M42 26 L45 7 L53.5 17 L60 3 L66.5 17 L75 7 L78 26 Q60 29 42 26 Z"/><path d="M44 22 Q60 25 76 22" stroke="#a87e12" stroke-width="2" fill="none"/><circle cx="60" cy="15" r="2.6" fill="#c8323f" ${fin}/></g>
        <ellipse class="halo" cx="60" cy="16" rx="20" ry="5" fill="none" stroke="#fff3b0" stroke-width="3"/>
      </g></g>
    </g>
  </g>
  <g class="zzz" fill="#d9e6ff" font-family="Fredoka, sans-serif" font-weight="700" stroke="${TRAIT}" stroke-width="1" paint-order="stroke"><text x="90" y="20" font-size="15">z</text><text x="98" y="8" font-size="12">z</text><text x="104" y="-2" font-size="9">z</text></g>
  <g class="ondes" fill="none" stroke="#ffd36b" stroke-width="3" stroke-linecap="round"><path d="M98 34 Q104 44 98 54"/><path d="M105 28 Q114 44 105 60"/></g>
</svg>`;
}

// Petite tête seule (listes, chat, file d'attente)
export function tete(id) {
  return perso(id).replace('viewBox="0 -16 120 166"', 'viewBox="20 -15 80 80"').replace('class="perso-svg"', 'class="perso-svg perso-tete"');
}
