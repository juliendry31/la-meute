// Filtre des pseudos : refuse les noms haineux, terroristes, insultants ou sexuels.
// Les variantes courantes sont déjouées : accents, majuscules, chiffres à la place des lettres
// (H1tl3r, b1te), lettres répétées (hiiitler) et séparateurs (b.i.t.e, b i t e, b_i_t_e).
// Pour ajouter un mot : l'écrire en minuscules sans accent dans la bonne liste.

// Mots interdits même s'ils sont au milieu d'un pseudo (ex. « xXHitlerXx », « gros_connard »).
const PARTOUT = [
  // nazisme, haine, extrémisme
  'hitler', 'adolf', 'nazi', 'nazy', 'naziz', 'fuhrer', 'fuehrer', 'reich', 'heil', 'sieg', 'hakenkreuz', 'swastika', 'svastika',
  'waffen', 'gestapo', 'auschwitz', 'holocaust', 'shoah', 'himmler', 'goebbels', 'mengele', 'eichmann', 'kkk', 'kukluxklan',
  'whitepower', 'whitepride', 'aryan', 'aryen', 'hammerskin', 'skinhead', 'neonazi', 'petain', 'mussolini', 'pol pot', 'polpot', 'staline',
  'genocide', 'jihad', 'djihad', 'daesh', 'daech', 'isis', 'alqaida', 'alqaeda', 'binladen', 'benladen', 'taliban', 'talib',
  'terroris', 'kamikaze', 'bataclan', 'merah', 'breivik', 'tarrant', 'columbine', 'shooter',
  // injures racistes, homophobes, validistes
  'negre', 'negro', 'nigger', 'nigga', 'niger', 'bougnoul', 'bougnoule', 'bicot', 'youpin', 'youtre', 'feuj', 'chinetoque', 'bamboula',
  'macaque', 'sale noir', 'salenoir', 'saleblanc', 'salearabe', 'salejuif', 'pd', 'pede', 'pedale', 'tapette', 'tarlouze', 'tafiole',
  'gouine', 'travelo', 'faggot', 'fagot', 'retard', 'mongol', 'trisomique', 'autiste',
  // insultes
  'connard', 'connasse', 'conasse', 'salope', 'salaud', 'putain', 'pute', 'putin', 'enculer', 'encule', 'enfoire', 'batard', 'batar',
  'fdp', 'filsdepute', 'ntm', 'nique', 'niquer', 'ntamere', 'tamere', 'tagueule', 'fuck', 'motherfuck', 'bitch', 'cunt', 'whore', 'slut',
  'asshole', 'bastard', 'dickhead', 'shit', 'merde', 'chier', 'abruti', 'cretin', 'debile', 'pouffiasse', 'grognasse', 'catin', 'trainee',
  // sexuel
  'bite', 'bitte', 'zizi', 'zob', 'chibre', 'teub', 'queue', 'couille', 'couilles', 'burne', 'chatte', 'teuch', 'foufoune', 'vagin',
  'penis', 'clito', 'nichon', 'nibard', 'sein', 'boobs', 'cul', 'anus', 'sodom', 'sperm', 'ejacul', 'branle', 'branlette', 'sucer',
  'suceuse', 'suceur', 'pipe', 'fellation', 'cunni', 'baise', 'baiser', 'baiseur', 'partouze', 'gangbang', 'porno', 'porn', 'xxx', 'sexe',
  'sexy', 'sex', 'dick', 'cock', 'pussy', 'tits', 'boob', 'cum', 'blowjob', 'anal', 'orgasm', 'viol', 'violeur', 'rape', 'rapist',
  'pedo', 'pedophile', 'pedophil', 'pedobear', 'zoophil', 'inceste', 'hentai', 'milf', 'onlyfans',
  // drogue
  'cocaine', 'crack',
];

// Mots trop courts ou trop courants pour être cherchés au milieu d'un pseudo : refusés seulement s'ils sont tout le pseudo
// (ou un mot entier du pseudo), pour ne pas bloquer « Cultivé », « Basile », « Pipelette », « Sexton »…
const MOT_ENTIER = new Set(['cul', 'sein', 'pipe', 'queue', 'sexe', 'sex', 'anal', 'viol', 'baiser', 'sucer', 'merde', 'chier', 'retard', 'mongol',
  'niger', 'fagot', 'shit', 'cum', 'boob', 'pd', 'pede', 'ntm', 'fdp', 'isis', 'sieg', 'heil', 'reich', 'crack', 'talib', 'adolf', 'tits',
  'cock', 'dick', 'anus', 'autiste', 'staline', 'merah', 'shooter', 'feuj', 'catin', 'trainee', 'heroine', 'debile', 'cretin', 'abruti',
  'tamere', 'macaque', 'xxx', 'sexy', 'porn', 'nique', 'pute', 'putin', 'pipe', 'baise', 'rape', 'aryan', 'aryen']);

// Mots normaux qui contiennent un mot interdit : on les retire avant de chercher.
const AUTORISES = ['habite', 'orbite', 'montenegro', 'torpedo', 'scunthorpe', 'maryann', 'stalingrad', 'cocktail', 'analyse'];

const CHIFFRES: Record<string, string> = { '0': 'o', '1': 'i', '2': 'z', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '€': 'e', '!': 'i', '|': 'i' };

function normaliser(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[0-9@$€!|]/g, c => CHIFFRES[c] || c);
}
const sansSeparateurs = (s: string) => s.replace(/[^a-z]/g, '');
const sansRepetitions = (s: string) => s.replace(/(.)\1+/g, '$1');

/** Renvoie true si le pseudo contient un mot interdit. */
export function pseudoInterdit(pseudo: string): boolean {
  let n = normaliser(pseudo);
  for (const a of AUTORISES) n = n.split(a).join(' ');
  const colle = sansSeparateurs(n);
  const variantes = new Set([colle, sansRepetitions(colle)]);
  const mots = n.split(/[^a-z]+/).filter(Boolean);
  const motsVariantes = new Set([...mots, ...mots.map(sansRepetitions)]);
  for (const m of PARTOUT) {
    const cle = sansSeparateurs(m);
    if (MOT_ENTIER.has(cle)) {
      if (motsVariantes.has(cle) || variantes.has(cle)) return true;
    } else {
      for (const v of variantes) if (v.includes(cle)) return true;
    }
  }
  return false;
}
