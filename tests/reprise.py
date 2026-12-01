# Reprise de partie (Playwright) : un joueur invité dans une partie lancée avec 5 robots
#  1. recharge la page en pleine nuit, puis en plein vote : il retrouve rôle, phase, chat et vote ;
#  2. ferme l'onglet et rouvre l'accueil : il revient directement dans la partie ;
#  3. perd le réseau (ordinateur, puis téléphone) : reconnexion automatique, sans être retiré de la partie.
# Lancer : python3 tests/reprise.py   (ou npm run test:reprise)
import json, os, queue, random, subprocess, sys, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 4900 + random.randint(0, 90)
BASE = f'http://localhost:{PORT}'
procs = []

def etape(t): print('  •', t, flush=True)

def lancer_serveur():
    env = {**os.environ, 'PORT': str(PORT), 'DATA_DIR': tempfile.mkdtemp(prefix='lameute-reprise-'), 'PUBLIC_URL': BASE}
    p = subprocess.Popen(['node', '--import', 'tsx', 'server/index.ts'], cwd=RACINE, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    procs.append(p)
    for _ in range(100):
        try:
            urllib.request.urlopen(BASE + '/api/sante', timeout=1); return
        except Exception: time.sleep(0.15)
    raise RuntimeError('serveur non démarré')

def invite(pseudo):
    req = urllib.request.Request(BASE + '/api/invite', data=json.dumps({'pseudo': pseudo}).encode(), headers={'Content-Type': 'application/json'})
    r = urllib.request.urlopen(req)
    return r.headers['Set-Cookie'].split(';')[0]

class Robots:
    """Lit les événements JSON des robots ; garde le dernier état connu de la partie vu par l'hôte."""
    def __init__(self, cookie):
        self.p = subprocess.Popen(['node', 'tests/reprise-bots.mjs', BASE, cookie], cwd=RACINE, stdout=subprocess.PIPE, text=True)
        procs.append(self.p)
        self.q = queue.Queue(); self.etat = {}; self.votes = []; self.historique = []
        threading.Thread(target=self._lire, daemon=True).start()
    def _lire(self):
        for ligne in self.p.stdout:
            try: self.q.put(json.loads(ligne))
            except Exception: pass
    def pomper(self):
        while True:
            try: e = self.q.get_nowait()
            except queue.Empty: return
            if e['evt'] == 'etat': self.etat = e; self.historique.append(e)
            elif e['evt'] == 'vote': self.votes.append(e)
            else: setattr(self, e['evt'], e)
    def attendre(self, f, ms=60000, quoi=''):
        t = time.time()
        while time.time() - t < ms / 1000:
            self.pomper()
            if f(): return
            time.sleep(0.1)
        raise AssertionError('délai dépassé : ' + quoi + ' (état : ' + json.dumps(self.etat) + ')')

def photo(page):
    """Ce que le joueur voit : rôle, titre de la phase, consigne, messages du chat du village."""
    onglet = page.query_selector('#onglets button[data-o=village]')
    if onglet and 'actif' not in (onglet.get_attribute('class') or ''):
        onglet.dispatch_event('click'); page.wait_for_timeout(300)
    return page.evaluate("""() => ({
        role: document.querySelector('#ma-carte')?.getAttribute('title') || null,
        phase: document.querySelector('#enseigne .phase')?.textContent || '',
        consigne: document.querySelector('#consigne')?.textContent.trim() || '',
        chat: [...document.querySelectorAll('#fil .msg')].map(m => m.textContent.trim()),
        url: location.pathname,
        jeu: !!document.querySelector('.jeu'),
    })""")

def attendre_jeu(page, ms=20000):
    page.wait_for_selector('.jeu #ma-carte', timeout=ms)
    # Chat affiché (onglet Meute vide possible pour un loup la nuit)
    page.wait_for_function("() => document.querySelector('#fil .msg, #fil .vide')", timeout=ms)

def verifier_meme_partie(avant, apres, code, quoi):
    assert apres['jeu'] and apres['url'] == '/partie/' + code, f'{quoi} : pas revenu dans la partie ({apres["url"]})'
    assert apres['role'] == avant['role'], f'{quoi} : rôle différent ({avant["role"]} → {apres["role"]})'
    manquants = [m for m in avant['chat'] if m not in apres['chat']]
    assert not manquants, f'{quoi} : messages du chat perdus : {manquants[:3]}'

echec = False
try:
    print('La Meute — reprise de partie (Playwright)', flush=True)
    lancer_serveur()
    cookie = invite('Navigo')
    robots = Robots(cookie)
    robots.attendre(lambda: hasattr(robots, 'code'), 20000, 'code de partie')
    code = robots.code['code']
    with sync_playwright() as pw:
        nav = pw.chromium.launch()
        ctx = nav.new_context(viewport={'width': 1366, 'height': 800})
        nom, valeur = cookie.split('=', 1)
        ctx.add_cookies([{'name': nom, 'value': valeur, 'url': BASE}])
        page = ctx.new_page()
        erreurs = []
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        page.goto(f'{BASE}/partie/{code}')
        page.wait_for_selector('.jeu')
        robots.attendre(lambda: hasattr(robots, 'lance'), 20000, 'lancement')
        assert robots.lance['ok'], robots.lance
        etape(f'partie {code} lancée : un invité dans le navigateur + 5 robots')

        # 1a. Rechargement en pleine nuit
        robots.attendre(lambda: robots.etat.get('phase') == 'nuit' and robots.etat.get('etape') == 'loups', 60000, 'nuit (étape des loups)')
        attendre_jeu(page)
        page.wait_for_function("() => document.body.classList.contains('nuit')")
        avant = photo(page)
        page.reload()
        attendre_jeu(page)
        page.wait_for_function("() => document.body.classList.contains('nuit')")
        apres = photo(page)
        verifier_meme_partie(avant, apres, code, 'nuit')
        assert apres['phase'].startswith('Nuit'), apres['phase']
        robots.pomper()
        assert robots.etat['phase'] == 'nuit' and robots.etat['vivant'] and not robots.etat['quitte'], robots.etat
        robots.attendre(lambda: robots.etat.get('connecte') is True, 5000, 'reconnecté')
        etape(f'rechargement en pleine nuit : même rôle ({apres["role"]}), « {apres["phase"]} », {len(apres["chat"])} messages du village')

        # 1b. Rechargement en plein vote (le joueur a déjà voté)
        robots.attendre(lambda: robots.etat.get('phase') == 'vote' and robots.votes, 90000, 'vote')
        cible = robots.votes[-1]
        assert cible['ok'], cible
        page.wait_for_function("n => document.querySelector('#consigne')?.textContent.includes('Tu votes contre ' + n)", arg=cible['nom'], timeout=10000)
        page.fill('#msg', 'Je reviens tout de suite')
        page.press('#msg', 'Enter')
        page.wait_for_function("() => [...document.querySelectorAll('#fil .msg')].some(m => m.textContent.includes('Je reviens tout de suite'))")
        avant = photo(page)
        page.reload()
        attendre_jeu(page)
        page.wait_for_function("n => document.querySelector('#consigne')?.textContent.includes('Tu votes contre ' + n)", arg=cible['nom'], timeout=10000)
        apres = photo(page)
        verifier_meme_partie(avant, apres, code, 'vote')
        assert any('Je reviens tout de suite' in m for m in apres['chat'])
        etape(f'rechargement en plein vote : vote retrouvé (« Tu votes contre {cible["nom"]} »), chat et rôle intacts')

        # 2. Onglet fermé par erreur, puis on rouvre l'accueil : retour direct dans la partie
        page.close()
        robots.attendre(lambda: robots.etat.get('connecte') is False, 30000, 'déconnexion vue par les autres')
        page = ctx.new_page()
        page.on('pageerror', lambda e: erreurs.append(str(e)))
        page.goto(BASE + '/')
        page.wait_for_url(f'**/partie/{code}', timeout=15000)
        attendre_jeu(page)
        apres2 = photo(page)
        assert apres2['role'] == apres['role']
        robots.attendre(lambda: robots.etat.get('connecte') is True, 10000, 'retour après onglet fermé')
        robots.pomper()
        assert robots.etat['vivant'] and not robots.etat['quitte'], robots.etat
        etape(f'onglet fermé puis accueil rouvert : redirigé vers /partie/{code}, même rôle')

        # 3a. Coupure réseau (ordinateur)
        ctx.set_offline(True)
        robots.attendre(lambda: robots.etat.get('connecte') is False, 40000, 'coupure détectée par le serveur')
        time.sleep(3)
        ctx.set_offline(False)
        robots.attendre(lambda: robots.etat.get('connecte') is True, 30000, 'reconnexion automatique')
        robots.pomper()
        assert robots.etat['vivant'] and not robots.etat['quitte'], robots.etat
        page.wait_for_timeout(1500)
        apres3 = photo(page)
        verifier_meme_partie(apres2, apres3, code, 'réseau')
        etape(f'coupure réseau : reconnecté tout seul, toujours dans la partie (phase serveur : {robots.etat["phase"]})')
        ctx.close()

        # 3b. Téléphone : même compte invité, on ouvre l'accueil, puis passage hors ligne (arrière-plan / changement de réseau)
        tel = nav.new_context(**pw.devices['Pixel 7'])
        tel.add_cookies([{'name': nom, 'value': valeur, 'url': BASE}])
        pt = tel.new_page()
        pt.on('pageerror', lambda e: erreurs.append(str(e)))
        pt.goto(BASE + '/')
        pt.wait_for_url(f'**/partie/{code}', timeout=15000)
        attendre_jeu(pt)
        robots.attendre(lambda: robots.etat.get('connecte') is True, 10000, 'téléphone connecté')
        avant = photo(pt)
        assert avant['role'] == apres['role']
        tel.set_offline(True)
        pt.evaluate("() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }")
        robots.attendre(lambda: robots.etat.get('connecte') is False, 40000, 'téléphone hors ligne détecté')
        tel.set_offline(False)
        pt.evaluate("() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }")
        robots.attendre(lambda: robots.etat.get('connecte') is True, 30000, 'téléphone reconnecté')
        pt.wait_for_timeout(1500)
        apres4 = photo(pt)
        verifier_meme_partie(avant, apres4, code, 'téléphone')
        robots.pomper()
        assert robots.etat['vivant'] and not robots.etat['quitte'], robots.etat
        etape('téléphone : accueil → partie, puis réseau coupé/rétabli → reconnecté, même rôle et même chat')

        assert not erreurs, 'erreurs JavaScript : ' + '; '.join(erreurs[:3])
        nav.close()
    print('\nTout est bon.')
except Exception as e:
    echec = True
    print('\nÉCHEC :', repr(e), flush=True)
    import traceback; traceback.print_exc()
    try: page.screenshot(path='/tmp/reprise-echec.png'); print(photo(page))
    except Exception: pass
finally:
    for p in procs: p.kill()
    sys.exit(1 if echec else 0)
