// Vocal intégré en WebRTC. Le serveur décide à chaque phase qui peut parler à qui
// (salons village / meute / morts) et ne relaie la connexion qu'entre paires autorisées.
// Chaque client n'envoie son micro qu'aux joueurs que le serveur a autorisés.

const memo = (k, d) => { try { return JSON.parse(localStorage.getItem('lm_' + k)) ?? d; } catch { return d; } };
const garder = (k, v) => { try { localStorage.setItem('lm_' + k, JSON.stringify(v)); } catch {} };

export class Vocal {
  constructor(socket, moiId, { onParle, onChange }) {
    this.socket = socket; this.moi = moiId; this.onParle = onParle; this.onChange = onChange;
    this.pcs = new Map(); this.audios = new Map(); this.attenteIce = new Map();
    this.envoyer = []; this.recevoir = []; this.canal = { parler: null, ecouter: [] };
    this.actif = false; this.flux = null; this.piste = null;
    this.r = memo('voix', { micOuvert: true, ptt: false, touche: 'KeyV', entree: '', sortie: '', bruit: true, echo: true, general: 1, volumes: {} });
    this.pttBas = false; this.parleLocal = false; this.niveau = 0;
    this._handlers = {
      paires: (p) => this.appliquer(p),
      signal: (m) => this.signal(m),
      reinit: ({ id }) => this.fermer(id),
      remplace: () => this.quitter(true),
    };
    socket.on('voix:paires', this._handlers.paires);
    socket.on('voix:signal', this._handlers.signal);
    socket.on('voix:reinit', this._handlers.reinit);
    socket.on('voix:remplace', this._handlers.remplace);
    this._kd = (e) => { if (this.r.ptt && e.code === this.r.touche && !e.repeat && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { this.pttBas = true; this.majPiste(); } };
    this._ku = (e) => { if (e.code === this.r.touche) { this.pttBas = false; this.majPiste(); } };
    addEventListener('keydown', this._kd); addEventListener('keyup', this._ku);
  }

  sauver() { garder('voix', this.r); }

  // Choisit un vrai micro : on écarte les entrées qui captent le son de l'ordinateur (mixage stéréo, câbles virtuels…)
  async entreeMicro() {
    if (this.r.entree) return this.r.entree;
    const boucle = /st[ée]r[ée]o ?mix|mixage st|what u hear|loopback|cable output|vb-audio|voicemeeter|wave out|monitor of|blackhole|soundflower/i;
    try {
      const liste = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
      const defaut = liste.find(d => d.deviceId === 'default') || liste[0];
      if (defaut && boucle.test(defaut.label)) return liste.find(d => d.deviceId !== 'default' && d.deviceId !== 'communications' && !boucle.test(d.label))?.deviceId;
    } catch {}
    return undefined;
  }

  async micro() {
    this.flux?.getTracks().forEach(t => t.stop());
    const entree = await this.entreeMicro();
    // Annulation d'écho, réduction de bruit et isolation de la voix toujours actives : seule la voix part, pas le son de l'ordi
    this.flux = await navigator.mediaDevices.getUserMedia({ audio: {
      deviceId: entree ? { exact: entree } : undefined,
      echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1, voiceIsolation: true,
    } });
    this.piste = this.traiter(this.flux);
    this.analyser();
    for (const id of this.pcs.keys()) this.brancherEnvoi(id);
    this.majPiste();
  }

  // Voix plus forte et régulière : amplification fixe + compresseur (pas de montée progressive, pas de saturation)
  traiter(flux) {
    try {
      this.ctxMicro?.close().catch(() => {});
      const c = this.ctxMicro = new AudioContext();
      const src = c.createMediaStreamSource(flux);
      const ampli = c.createGain(); ampli.gain.value = 2.4;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -26; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
      const apres = c.createGain(); apres.gain.value = 1.6;
      const limite = c.createDynamicsCompressor();
      limite.threshold.value = -3; limite.knee.value = 0; limite.ratio.value = 20; limite.attack.value = 0.001; limite.release.value = 0.1;
      const sortie = c.createMediaStreamDestination();
      src.connect(ampli); ampli.connect(comp); comp.connect(apres); apres.connect(limite); limite.connect(sortie);
      if (c.state === 'suspended') c.resume().catch(() => {});
      return sortie.stream.getAudioTracks()[0];
    } catch { return flux.getAudioTracks()[0]; }
  }

  async rejoindre() {
    // le micro d'abord ; sans micro (refusé ou absent), on rejoint quand même pour écouter
    try { await this.micro(); this.sansMicro = false; }
    catch (e) { this.flux = null; this.piste = null; this.sansMicro = true; this.erreurMicro = e; }
    this.enCours = true; this.tampon = [];
    const r = await new Promise(res => this.socket.emit('voix:rejoindre', {}, res));
    this.enCours = false;
    if (!r.ok) { this.flux?.getTracks().forEach(t => t.stop()); throw new Error(r.erreur); }
    this.ice = r.ice;
    this.actif = true;
    this.appliquer({ envoyer: this.envoyer, recevoir: this.recevoir, canal: this.canal });
    for (const m of this.tampon.splice(0)) this.signal(m);
    this.onChange?.();
  }

  quitter(remplace = false) {
    if (!remplace) this.socket.emit('voix:quitter', {});
    for (const id of [...this.pcs.keys()]) this.fermer(id);
    this.flux?.getTracks().forEach(t => t.stop());
    this.ctxMicro?.close().catch(() => {}); this.ctxMicro = null;
    this.flux = null; this.piste = null; this.actif = false;
    clearInterval(this._boucle); this.ctx?.close().catch(() => {}); this.ctx = null;
    this.onChange?.();
  }

  detruire() {
    if (this.actif) this.quitter();
    for (const [k, h] of Object.entries(this._handlers)) this.socket.off('voix:' + k, h);
    removeEventListener('keydown', this._kd); removeEventListener('keyup', this._ku);
  }

  peutParler() { return !!this.canal.parler; }
  transmet() { return this.actif && this.peutParler() && this.r.micOuvert && (!this.r.ptt || this.pttBas); }
  majPiste() {
    if (this.piste) this.piste.enabled = this.transmet();
    this.onChange?.();
  }
  basculerMicro() { this.r.micOuvert = !this.r.micOuvert; this.sauver(); this.majPiste(); }

  analyser() {
    clearInterval(this._boucle); this.ctx?.close().catch(() => {});
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.flux); const an = this.ctx.createAnalyser(); an.fftSize = 512;
    src.connect(an); const buf = new Float32Array(an.fftSize);
    let dernierSon = 0;
    this._boucle = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let s = 0; for (const v of buf) s += v * v;
      this.niveau = Math.min(1, Math.sqrt(s / buf.length) * 6);
      const maintenant = performance.now();
      if (this.niveau > 0.12 && this.transmet()) dernierSon = maintenant;
      const parle = maintenant - dernierSon < 350;
      if (parle !== this.parleLocal) { this.parleLocal = parle; this.socket.emit('voix:parle', { actif: parle }); this.onParle?.(this.moi, parle); }
    }, 60);
  }

  // Le serveur envoie la liste des joueurs à qui j'ai le droit de parler et que j'ai le droit d'entendre.
  appliquer({ envoyer, recevoir, canal }) {
    if (canal?.parler !== this.canal?.parler) this.parleLocal = false;
    this.envoyer = envoyer; this.recevoir = recevoir; this.canal = canal;
    if (!this.actif) return;
    const voulus = new Set([...envoyer, ...recevoir]);
    for (const id of [...this.pcs.keys()]) if (!voulus.has(id)) this.fermer(id);
    for (const id of voulus) { if (!this.pcs.has(id) && this.moi < id) this.creer(id, true); }
    for (const id of this.pcs.keys()) this.brancherEnvoi(id);
    this.brouille = !!canal?.brouille;
    for (const [id, a] of this.audios) this.sortieAudio(id, a);
    this.majPiste();
  }

  brancherEnvoi(id) {
    const pc = this.pcs.get(id); if (!pc) return;
    const tr = pc.getTransceivers()[0]; if (!tr) return;
    tr.sender.replaceTrack(this.envoyer.includes(id) ? this.piste : null).catch(() => {});
  }

  creer(id, initiateur) {
    const pc = new RTCPeerConnection({ iceServers: this.ice || [] });
    this.pcs.set(id, pc);
    if (initiateur) pc.addTransceiver('audio', { direction: 'sendrecv' });
    pc.onicecandidate = (e) => { if (e.candidate) this.socket.emit('voix:signal', { a: id, data: { candidate: e.candidate } }); };
    pc.onnegotiationneeded = async () => {
      if (!initiateur) return;
      try { await pc.setLocalDescription(await pc.createOffer()); this.socket.emit('voix:signal', { a: id, data: { sdp: pc.localDescription } }); } catch (e) { console.warn(e); }
    };
    pc.ontrack = (e) => {
      let a = this.audios.get(id);
      if (!a) { a = new Audio(); a.autoplay = true; this.audios.set(id, a); document.body.appendChild(a); a.style.display = 'none'; }
      a.srcObject = e.streams[0] || new MediaStream([e.track]);
      this.sortieAudio(id, a);
      this.volume(id);
      if (this.r.sortie && a.setSinkId) a.setSinkId(this.r.sortie).catch(() => {});
      a.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && initiateur) pc.restartIce(); // reconnexion automatique
    };
    if (initiateur) this.brancherEnvoi(id);
    return pc;
  }

  async signal(m) {
    if (!this.actif) { if (this.enCours) this.tampon.push(m); return; }
    const { de, data } = m;
    let pc = this.pcs.get(de);
    try {
      if (data.sdp) {
        if (!pc) { if (this.moi < de) return; pc = this.creer(de, false); }
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          const tr = pc.getTransceivers()[0]; if (tr) tr.direction = 'sendrecv';
          this.brancherEnvoi(de);
          await pc.setLocalDescription(await pc.createAnswer());
          this.socket.emit('voix:signal', { a: de, data: { sdp: pc.localDescription } });
        }
        for (const c of this.attenteIce.get(de) || []) await pc.addIceCandidate(c).catch(() => {});
        this.attenteIce.delete(de);
      } else if (data.candidate) {
        if (!pc || !pc.remoteDescription) { this.attenteIce.set(de, [...(this.attenteIce.get(de) || []), data.candidate]); return; }
        await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (e) { console.warn('[vocal]', e); }
  }

  // Sortie d'un joueur distant : directe, ou brouillée (petite fille qui écoute les loups)
  sortieAudio(id, a) {
    const entendu = (this.recevoir || []).includes(id);
    if (entendu && this.brouille && a.srcObject) { a.muted = true; this.brouiller(id, a.srcObject); }
    else { this.debrouiller(id); a.muted = !entendu; }
  }

  // Voix méconnaissable : radio grésillante (bande étroite), modulation robotique, saturation, souffle et petites coupures
  brouiller(id, flux) {
    this.brouilles = this.brouilles || new Map();
    const deja = this.brouilles.get(id); if (deja?.flux === flux) return;
    this.debrouiller(id);
    const c = this.ctxB = this.ctxB || new AudioContext();
    if (c.state === 'suspended') c.resume();
    if (this.r.sortie && c.setSinkId) c.setSinkId(this.r.sortie).catch(() => {});
    const src = c.createMediaStreamSource(flux);
    const passeHaut = c.createBiquadFilter(); passeHaut.type = 'highpass'; passeHaut.frequency.value = 500;
    const passeBas = c.createBiquadFilter(); passeBas.type = 'lowpass'; passeBas.frequency.value = 2200;
    // modulation en anneau : la voix est multipliée par une onde, ce qui casse le timbre
    const anneau = c.createGain(); anneau.gain.value = 0;
    const osc = c.createOscillator(); osc.type = 'sine'; osc.frequency.value = 72;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.7; const lfoG = c.createGain(); lfoG.gain.value = 25;
    lfo.connect(lfoG); lfoG.connect(osc.frequency); osc.connect(anneau.gain);
    const sat = c.createWaveShaper(); const k = 18, n = 1024, courbe = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; courbe[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    sat.curve = courbe;
    const coupe = c.createGain(); coupe.gain.value = 1;
    const vol = c.createGain(); vol.gain.value = Math.min(1, (this.r.volumes[id] ?? 1) * this.r.general) * 0.9;
    src.connect(passeHaut); passeHaut.connect(passeBas); passeBas.connect(anneau); anneau.connect(sat); sat.connect(coupe); coupe.connect(vol); vol.connect(c.destination);
    // grésillement de fond
    const bruit = c.createBufferSource(); const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.02 ? 0.9 : 0.12);
    bruit.buffer = b; bruit.loop = true; const bruitG = c.createGain(); bruitG.gain.value = 0.05; const bruitF = c.createBiquadFilter(); bruitF.type = 'bandpass'; bruitF.frequency.value = 1800;
    bruit.connect(bruitF); bruitF.connect(bruitG); bruitG.connect(vol);
    osc.start(); lfo.start(); bruit.start();
    // petites coupures irrégulières
    const minuteur = setInterval(() => {
      const t = c.currentTime;
      if (Math.random() < 0.35) { coupe.gain.setValueAtTime(0.05, t); coupe.gain.setValueAtTime(1, t + 0.05 + Math.random() * 0.12); }
    }, 220);
    this.brouilles.set(id, { flux, noeuds: [src, passeHaut, passeBas, anneau, osc, lfo, lfoG, sat, coupe, vol, bruit, bruitG, bruitF], minuteur });
  }

  debrouiller(id) {
    const e = this.brouilles?.get(id); if (!e) return;
    clearInterval(e.minuteur);
    for (const nd of e.noeuds) { try { nd.stop?.(); } catch {} try { nd.disconnect(); } catch {} }
    this.brouilles.delete(id);
  }

  fermer(id) {
    this.debrouiller(id);
    this.pcs.get(id)?.close(); this.pcs.delete(id);
    const a = this.audios.get(id); if (a) { a.srcObject = null; a.remove(); } this.audios.delete(id);
    this.attenteIce.delete(id);
  }

  volume(id, v) {
    if (v !== undefined) { this.r.volumes[id] = v; this.sauver(); }
    const a = this.audios.get(id); if (a) a.volume = Math.min(1, (this.r.volumes[id] ?? 1) * this.r.general);
  }
  general(v) { this.r.general = v; this.sauver(); for (const id of this.audios.keys()) this.volume(id); }
  async sortie(deviceId) { this.r.sortie = deviceId; this.sauver(); for (const a of this.audios.values()) a.setSinkId?.(deviceId).catch(() => {}); }
  async entree(deviceId) { this.r.entree = deviceId; this.sauver(); if (this.actif) await this.micro(); }
  async options(o) { Object.assign(this.r, o); this.sauver(); if (this.actif && ('bruit' in o || 'echo' in o)) await this.micro(); this.majPiste(); }
}

export async function peripheriques() {
  try { const d = await navigator.mediaDevices.enumerateDevices(); return { entrees: d.filter(x => x.kind === 'audioinput'), sorties: d.filter(x => x.kind === 'audiooutput') }; }
  catch { return { entrees: [], sorties: [] }; }
}
