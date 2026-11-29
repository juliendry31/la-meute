// Feu de camp en 3D, posé sur le sol peint de la place (canevas transparent).
// Bibliothèques libres : three (MIT), @wolffo/three-fire (MIT, feu volumétrique d'après mattatz/THREE.Fire).
// Unités du monde : 1 = rayon du cercle des joueurs ; le feu est au centre (0, 0, 0), z vers le spectateur.
import * as THREE from 'three';
import { FireMesh } from '@wolffo/three-fire/vanilla';

function aleatoire(graine) { let s = graine; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function texture(dessin, taille = 128) {
  const c = document.createElement('canvas'); c.width = c.height = taille;
  dessin(c.getContext('2d'), taille);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const radial = (arrets) => texture((g, n) => {
  const d = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  for (const [o, c] of arrets) d.addColorStop(o, c);
  g.fillStyle = d; g.fillRect(0, 0, n, n);
});

// Pierre lisse et irrégulière (sphère déformée par un bruit doux)
function geoPierre(r) {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position, v = new THREE.Vector3();
  const a = r() * 6, b = r() * 6, c = r() * 6;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.13 * Math.sin(v.x * 2.3 + a) * Math.cos(v.y * 2.1 + b) + 0.08 * Math.sin(v.z * 3.1 + c);
    v.multiplyScalar(k);
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.25; // base aplatie, posée au sol
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// Braises qui s'envolent (points additifs, taille en perspective)
function braises(n, echelle) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), vie = new Float32Array(n), vit = new Float32Array(n * 3), duree = new Float32Array(n);
  const r = Math.random;
  const naitre = (i) => {
    const a = r() * 6.28, d = r() * 0.06 * echelle;
    pos[i * 3] = Math.cos(a) * d; pos[i * 3 + 1] = (0.06 + r() * 0.12) * echelle; pos[i * 3 + 2] = Math.sin(a) * d;
    vit[i * 3] = (r() - 0.5) * 0.08 * echelle; vit[i * 3 + 1] = (0.22 + r() * 0.3) * echelle; vit[i * 3 + 2] = (r() - 0.5) * 0.08 * echelle;
    vie[i] = 0; duree[i] = 1.6 + r() * 1.8;
  };
  for (let i = 0; i < n; i++) { naitre(i); vie[i] = r(); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('vie', new THREE.BufferAttribute(vie, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { taille: { value: 10 }, couleur: { value: new THREE.Color(0xffa040) } },
    vertexShader: `attribute float vie; uniform float taille; varying float vV;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, taille / -mv.z * (1.0 - vie * 0.55)); vV = vie; }`,
    fragmentShader: `uniform vec3 couleur; varying float vV;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d);
        a *= smoothstep(1.0, 0.55, vV) * smoothstep(0.0, 0.06, vV);
        vec3 c = mix(vec3(1.0, 0.92, 0.6), couleur, clamp(vV * 1.6, 0.0, 1.0));
        gl_FragColor = vec4(c * a, a); }`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.maj = (dt, t) => {
    for (let i = 0; i < n; i++) {
      vie[i] += dt / duree[i];
      if (vie[i] >= 1) { naitre(i); continue; }
      const s = Math.sin(t * 1.7 + i * 1.3) * 0.05 * echelle;
      pos[i * 3] += (vit[i * 3] + s) * dt; pos[i * 3 + 1] += vit[i * 3 + 1] * dt; pos[i * 3 + 2] += vit[i * 3 + 2] * dt;
      vit[i * 3 + 1] *= 1 - dt * 0.25;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.vie.needsUpdate = true;
  };
  return pts;
}

// Fumée légère : quelques sprites doux qui montent, grossissent et s'effacent
function fumee(n, echelle) {
  const tex = radial([[0, 'rgba(255,255,255,.9)'], [0.45, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]);
  const g = new THREE.Group();
  const r = Math.random;
  const volutes = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xb9b2aa, transparent: true, depthWrite: false, opacity: 0 }));
    s.material.rotation = r() * 6;
    g.add(s);
    volutes.push({ s, vie: i / n, duree: 5 + r() * 2.5, dx: (r() - 0.5) * 0.12, tourne: (r() - 0.5) * 0.4 });
  }
  g.userData.opacite = 0.16;
  g.userData.maj = (dt) => {
    for (const v of volutes) {
      v.vie += dt / v.duree;
      if (v.vie >= 1) { v.vie = 0; v.dx = (r() - 0.5) * 0.12; }
      const t = v.vie;
      v.s.position.set((v.dx * t + 0.05 * t * t) * echelle * 3, (0.32 + t * 1.05) * echelle, -0.02);
      const taille = (0.1 + t * 0.42) * echelle;
      v.s.scale.set(taille, taille, 1);
      v.s.material.rotation += v.tourne * dt;
      v.s.material.opacity = g.userData.opacite * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 1.5;
    }
  };
  return g;
}

export class Feu3D {
  constructor() {
    const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' });
    this.renderer = R;
    R.setClearColor(0x000000, 0);
    R.outputColorSpace = THREE.SRGBColorSpace;
    this.canvas = R.domElement;
    this.canvas.className = 'feu3d';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.02, 40);
    this.echelle = 0;
    this.nuit = 0;
  }

  // Construit (ou reconstruit) le foyer à l'échelle voulue
  construire(e) {
    if (Math.abs(e - this.echelle) < 0.02) return;
    this.echelle = e;
    const S = this.scene;
    while (S.children.length) S.remove(S.children[0]);
    const r = aleatoire(29);

    // Lumières : ciel et soleil peints (jour), lueur du feu (forte la nuit)
    this.hemi = new THREE.HemisphereLight(0xfff0dc, 0x6b5a45, 1.7); S.add(this.hemi);
    this.soleil = new THREE.DirectionalLight(0xffdcb0, 1.6); this.soleil.position.set(-2, 2.2, -1.2); S.add(this.soleil);
    this.lumiere = new THREE.PointLight(0xff8a3c, 1, 0, 1.3); this.lumiere.position.set(0, 0.14 * e, 0); S.add(this.lumiere);

    // Ombre de contact du foyer et lueur sur le sol
    const sol = (rayon, tex, opts) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(rayon, 48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, ...opts }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.002; S.add(m); return m;
    };
    this.ombre = sol(0.3 * e, radial([[0, 'rgba(20,14,10,.75)'], [0.55, 'rgba(20,14,10,.45)'], [1, 'rgba(20,14,10,0)']]), { opacity: 0.55 });
    this.lueurSol = sol(0.55 * e, radial([[0, 'rgba(255,190,110,1)'], [0.3, 'rgba(255,140,60,.55)'], [1, 'rgba(255,110,40,0)']]), { blending: THREE.AdditiveBlending, opacity: 0.3 });
    this.lueurSol.position.y = 0.004;

    // Lit de braises et de cendres
    const lit = texture((g, n) => {
      const c = n / 2, d = g.createRadialGradient(c, c, 0, c, c, c);
      d.addColorStop(0, '#ffcf7a'); d.addColorStop(0.25, '#ff8a2a'); d.addColorStop(0.5, '#a8360e'); d.addColorStop(0.72, '#3d2a20'); d.addColorStop(0.9, 'rgba(58,48,42,.8)'); d.addColorStop(1, 'rgba(58,48,42,0)');
      g.fillStyle = d; g.fillRect(0, 0, n, n);
      const rr = aleatoire(5);
      for (let i = 0; i < 160; i++) { const a = rr() * 6.28, q = rr() * c * 0.7; g.fillStyle = rr() < 0.5 ? 'rgba(255,200,90,.7)' : 'rgba(40,24,16,.6)'; g.beginPath(); g.arc(c + Math.cos(a) * q, c + Math.sin(a) * q, 1 + rr() * 3, 0, 7); g.fill(); }
    }, 256);
    this.braiseSol = sol(0.13 * e, lit, {}); this.braiseSol.position.y = 0.006;

    // Pierres du foyer, douces et arrondies, aux teintes des pavés peints
    const teintes = [0x9a8b76, 0x857664, 0xa89a84, 0x766856, 0x8f8270];
    const nb = 13;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + r() * 0.15;
      const m = new THREE.Mesh(geoPierre(r), new THREE.MeshStandardMaterial({ color: teintes[i % teintes.length], roughness: 0.92, metalness: 0 }));
      const t = (0.034 + r() * 0.01) * e;
      m.scale.set(t * (1.15 + r() * 0.3), t * (0.72 + r() * 0.2), t);
      m.position.set(Math.cos(a) * 0.158 * e, t * 0.33, Math.sin(a) * 0.158 * e);
      m.rotation.set((r() - 0.5) * 0.3, -a + (r() - 0.5) * 0.5, (r() - 0.5) * 0.3);
      S.add(m);
    }

    // Bûches : rondins arrondis en tipi, bouts charbonneux rougeoyants
    const ecorce = new THREE.MeshStandardMaterial({ color: 0x5b3d26, roughness: 1 });
    const ecorce2 = new THREE.MeshStandardMaterial({ color: 0x6d4a2f, roughness: 1 });
    this.matCharbon = new THREE.MeshStandardMaterial({ color: 0x2a1a12, emissive: 0xff5a14, emissiveIntensity: 0.9, roughness: 1 });
    const nbB = 6;
    for (let i = 0; i < nbB; i++) {
      const a = (i / nbB) * Math.PI * 2 + 0.4;
      const longueur = (0.2 + r() * 0.04) * e, rayon = (0.017 + r() * 0.004) * e;
      const g = new THREE.Group();
      const buche = new THREE.Mesh(new THREE.CapsuleGeometry(rayon, longueur, 6, 14), i % 2 ? ecorce : ecorce2);
      g.add(buche);
      const bout = new THREE.Mesh(new THREE.SphereGeometry(rayon * 1.02, 14, 10), this.matCharbon);
      bout.position.y = longueur / 2; g.add(bout);
      // pied de la bûche à l'extérieur, tête penchée vers le centre
      const pied = new THREE.Vector3(Math.cos(a) * 0.12 * e, 0.012 * e, Math.sin(a) * 0.12 * e);
      const tete = new THREE.Vector3(Math.cos(a + 0.5) * 0.02 * e, 0.17 * e, Math.sin(a + 0.5) * 0.02 * e);
      const dir = tete.clone().sub(pied).normalize();
      g.position.copy(pied).addScaledVector(dir, longueur / 2);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      S.add(g);
    }
    // deux rondins couchés en croix sous le tipi
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.02 * e, 0.22 * e, 6, 14), i ? ecorce2 : ecorce);
      m.rotation.set(0, i ? 0.9 : -0.7, Math.PI / 2); m.position.y = 0.02 * e; S.add(m);
    }

    // Flammes volumétriques
    const texFeu = new THREE.TextureLoader().load('/img/feu-volume.png');
    this.feu = new FireMesh({ fireTex: texFeu, color: 0xffa860, magnitude: 1.3, lacunarity: 2.0, gain: 0.5, iterations: 20, octaves: 3 });
    this.feu.material.depthTest = true;
    this.feu.material.blending = THREE.AdditiveBlending;
    this.feu.scale.set(0.24 * e, 0.46 * e, 0.24 * e);
    this.feu.position.set(0, 0.46 * e / 2 + 0.01 * e, 0);
    this.feu.renderOrder = 2;
    S.add(this.feu);

    // Halo doux autour des flammes
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]), color: 0xff8a3a, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0.3 }));
    this.halo.position.set(0, 0.16 * e, 0); this.halo.scale.set(0.75 * e, 0.75 * e, 1); this.halo.renderOrder = 3;
    S.add(this.halo);

    this.braises = braises(46, e); this.braises.renderOrder = 4; S.add(this.braises);
    this.fumee = fumee(12, e); this.fumee.renderOrder = 1; S.add(this.fumee);
  }

  // Caméra identique à celle de la place (horizon, focale, hauteur, recul), rendue dans la seule boîte du feu.
  // cam en px écran ; boite = rectangle écran du canevas ; ratio = densité de pixels.
  cadrer(cam, boite, ratio, echelle) {
    this.construire(echelle);
    const C = this.camera;
    C.fov = THREE.MathUtils.radToDeg(2 * Math.atan(cam.H / 2 / cam.f));
    C.aspect = cam.W / cam.H;
    C.position.set(0, cam.Hc, cam.Zc);
    C.lookAt(0, cam.Hc, cam.Zc - 1);
    C.setViewOffset(cam.W, cam.H, boite.x + cam.W / 2 - cam.cx, boite.y + cam.H / 2 - cam.yh, boite.w, boite.h);
    C.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(Math.max(1, Math.round(boite.w)), Math.max(1, Math.round(boite.h)), false);
    this.braises.material.uniforms.taille.value = 0.016 * echelle * cam.f * ratio;
  }

  rendre(t, dt, nuit) {
    const n = (this.nuit = nuit);
    const vac = Math.sin(t * 13) * 0.5 + Math.sin(t * 7.3 + 1) * 0.35 + Math.sin(t * 23 + 2) * 0.15;
    this.hemi.intensity = 1.7 - n * 1.45;
    this.hemi.color.setRGB(1 - n * 0.55, 0.94 - n * 0.45, 0.86 - n * 0.1);
    this.hemi.groundColor.setRGB(0.42 - n * 0.32, 0.35 - n * 0.27, 0.27 - n * 0.18);
    this.soleil.intensity = 1.6 * (1 - n);
    this.lumiere.intensity = (0.35 + n * 0.9) * (1 + vac * 0.12);
    this.lumiere.position.x = vac * 0.006;
    this.matCharbon.emissiveIntensity = 0.7 + n * 0.5 + vac * 0.15;
    this.lueurSol.material.opacity = (0.22 + n * 0.5) * (1 + vac * 0.08);
    this.ombre.material.opacity = 0.5 * (1 - n * 0.6);
    this.halo.material.opacity = 0.18 + n * 0.32 + vac * 0.03;
    this.fumee.userData.opacite = 0.2 - n * 0.1;
    this.fumee.children.forEach(s => s.material.color.setRGB(0.58 - n * 0.2, 0.55 - n * 0.18, 0.52 - n * 0.12));
    this.feu.update(t);
    this.braises.userData.maj(dt, t);
    this.fumee.userData.maj(dt);
    this.renderer.render(this.scene, this.camera);
  }

  detruire() {
    this.scene.traverse(o => { o.geometry?.dispose(); const m = o.material; if (m) { m.map?.dispose(); m.dispose(); } });
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.canvas.remove();
  }
}
