// Retour de connexion Discord / Google sans clé secrète : le jeton est dans le fragment de l'adresse,
// on le transmet au serveur (qui le vérifie auprès de Discord ou Google) puis on revient au jeu.
const cible = document.currentScript?.dataset.cible || '/';
const f = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname); // le jeton ne reste pas dans l'historique
fetch(cible, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(Object.fromEntries(f)) })
  .then(r => r.json()).then(r => location.replace(r.suite || '/')).catch(() => location.replace('/'));
