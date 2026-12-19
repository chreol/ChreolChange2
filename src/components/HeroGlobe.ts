// three@0.187 ne publie pas de types. Le rendu est vérifié dans le navigateur.
// @ts-nocheck
// Globe 3D nocturne : texture satellite, flux EUR → CFA (or) et CFA → EUR (cyan).
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import nightUrl from '@/../assets/earth-night.jpg';

export type FlowDir = 'send' | 'receive';

export interface GlobePlace {
  code: string;
  name: string;
  city: string;
  lat: number;
  lon: number;
  hub?: boolean;
  color: number;
  hex: string;
}

const ATHENS: GlobePlace = {
  code: 'GR',
  name: 'Grèce',
  city: 'Athènes',
  lat: 37.98,
  lon: 23.73,
  hub: true,
  color: 0xfbbf24,
  hex: '#fbbf24',
};

const EUROPE: GlobePlace[] = [
  ATHENS,
  { code: 'FR', name: 'France', city: 'Paris', lat: 48.86, lon: 2.35, hub: true, color: 0x38bdf8, hex: '#38bdf8' },
  { code: 'BE', name: 'Belgique', city: 'Bruxelles', lat: 50.85, lon: 4.35, hub: true, color: 0xf472b6, hex: '#f472b6' },
  { code: 'CH', name: 'Suisse', city: 'Berne', lat: 46.95, lon: 7.45, hub: true, color: 0xf87171, hex: '#f87171' },
  { code: 'FI', name: 'Finlande', city: 'Helsinki', lat: 60.17, lon: 24.94, hub: true, color: 0x34d399, hex: '#34d399' },
  { code: 'LT', name: 'Lituanie', city: 'Vilnius', lat: 54.69, lon: 25.28, hub: true, color: 0xa78bfa, hex: '#a78bfa' },
];

const AFRICA: GlobePlace[] = [
  { code: 'CM', name: 'Cameroun', city: 'Douala', lat: 4.05, lon: 9.77, color: 0x22d3ee, hex: '#22d3ee' },
  { code: 'CI', name: "Côte d'Ivoire", city: 'Abidjan', lat: 5.36, lon: -4.01, color: 0x2dd4bf, hex: '#2dd4bf' },
  { code: 'SN', name: 'Sénégal', city: 'Dakar', lat: 14.72, lon: -17.47, color: 0x4ade80, hex: '#4ade80' },
  { code: 'ML', name: 'Mali', city: 'Bamako', lat: 12.64, lon: -8.0, color: 0xfacc15, hex: '#facc15' },
  { code: 'BF', name: 'Burkina Faso', city: 'Ouagadougou', lat: 12.37, lon: -1.52, color: 0xfb923c, hex: '#fb923c' },
  { code: 'BJ', name: 'Bénin', city: 'Cotonou', lat: 6.37, lon: 2.43, color: 0xa3e635, hex: '#a3e635' },
  { code: 'TG', name: 'Togo', city: 'Lomé', lat: 6.17, lon: 1.23, color: 0x60a5fa, hex: '#60a5fa' },
  { code: 'NE', name: 'Niger', city: 'Niamey', lat: 13.51, lon: 2.11, color: 0xf59e0b, hex: '#f59e0b' },
  { code: 'GQ', name: 'Guinée Équatoriale', city: 'Malabo', lat: 3.75, lon: 8.78, color: 0x38bdf8, hex: '#38bdf8' },
  { code: 'GW', name: 'Guinée-Bissau', city: 'Bissau', lat: 11.86, lon: -15.6, color: 0x34d399, hex: '#34d399' },
  { code: 'GA', name: 'Gabon', city: 'Libreville', lat: 0.39, lon: 9.45, color: 0x22d3ee, hex: '#22d3ee' },
  { code: 'CG', name: 'Congo-Brazzaville', city: 'Brazzaville', lat: -4.27, lon: 15.28, color: 0x818cf8, hex: '#818cf8' },
  { code: 'CD', name: 'RD Congo', city: 'Kinshasa', lat: -4.44, lon: 15.27, color: 0xc084fc, hex: '#c084fc' },
  { code: 'NG', name: 'Nigeria', city: 'Lagos', lat: 6.52, lon: 3.38, color: 0x4ade80, hex: '#4ade80' },
  { code: 'GH', name: 'Ghana', city: 'Accra', lat: 5.6, lon: -0.19, color: 0xfbbf24, hex: '#fbbf24' },
];

const PLACES: GlobePlace[] = [...EUROPE, ...AFRICA];

const GOLD = 0xfbbf24;
const CYAN = 0x22d3ee;

function latLon(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function arcPoints(from: THREE.Vector3, to: THREE.Vector3, lift: number, side: number): THREE.Vector3[] {
  const axis = new THREE.Vector3().crossVectors(from, to);
  if (axis.lengthSq() < 1e-6) axis.set(0, 1, 0);
  axis.normalize();
  const pts: THREE.Vector3[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().copy(from).lerp(to, t);
    const bulge = Math.sin(Math.PI * t);
    p.addScaledVector(axis, side * 0.11 * bulge);
    p.normalize().multiplyScalar(1 + lift * bulge);
    pts.push(p);
  }
  return pts;
}

function makeLabel(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d')!;
  g.font = '800 32px system-ui, sans-serif';
  const metrics = g.measureText(text);
  const pillW = Math.min(480, Math.max(170, metrics.width + 44));
  const pillH = 56;
  const px = (512 - pillW) / 2;
  const py = (96 - pillH) / 2;

  g.fillStyle = 'rgba(4, 11, 30, 0.82)';
  g.beginPath();
  g.roundRect(px, py, pillW, pillH, 28);
  g.fill();

  g.lineWidth = 3;
  g.strokeStyle = color;
  g.stroke();

  g.fillStyle = '#f8fafc';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 49);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(0.52, 0.098, 1);
  return sprite;
}

export class HeroGlobe {
  private host: HTMLElement;
  private onFlow: (place: GlobePlace, flow: FlowDir) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
  private controls!: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hits: THREE.Object3D[] = [];
  private labels: { sprite: THREE.Sprite; normal: THREE.Vector3 }[] = [];
  private flows: { curve: THREE.CatmullRomCurve3; dot: THREE.Mesh | null; phase: number; instance?: number }[] = [];
  private dotMesh: THREE.InstancedMesh | null = null;
  private dotDummy = new THREE.Object3D();
  private ring!: THREE.Mesh;
  private homePos = new THREE.Vector3();
  private clock = new THREE.Clock();
  private raf = 0;
  private alive = true;
  private visible = true;
  private reduced = false;
  private pinned = false;
  private active: GlobePlace | null = null;
  private tip!: HTMLElement;
  private hideTimer = 0;
  private ro: ResizeObserver | null = null;

  constructor(host: HTMLElement, onFlow: (place: GlobePlace, flow: FlowDir) => void) {
    this.host = host;
    this.onFlow = onFlow;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.tip = this.buildTip();
    host.appendChild(this.tip);
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      this.fail();
      return;
    }
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.className = 'hero-globe-canvas';
    canvas.setAttribute('aria-label', 'Globe nocturne. Glissez pour tourner, zoomez, survolez un pays puis choisissez envoi ou retrait.');
    host.appendChild(canvas);

    this.homePos.copy(latLon(22, 6, 3.85));
    this.camera.position.copy(this.homePos);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 2.1;
    this.controls.maxDistance = 5.5;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.autoRotate = !this.reduced;
    this.controls.autoRotateSpeed = 0.25;
    this.controls.target.set(0, 0, 0);

    this.bindPointer(canvas);
    this.bindUi();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }, { threshold: 0.05 }).observe(host);

    new THREE.TextureLoader().load(nightUrl, (tex) => {
      if (!this.alive) return;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      this.build(tex);
      this.loop();
    }, undefined, () => this.fail());
  }

  private fail(): void {
    this.host.insertAdjacentHTML('beforeend', '<p class="globe-hint">Le globe 3D ne peut pas s\'afficher sur cet appareil.</p>');
  }

  private build(tex: THREE.Texture): void {
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 72), new THREE.MeshBasicMaterial({ map: tex }));
    this.scene.add(earth);

    const wire = new THREE.Mesh(
      new THREE.SphereGeometry(1.004, 28, 18),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, wireframe: true, transparent: true, opacity: 0.14 }),
    );
    this.scene.add(wire);

    const atmos = new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vNormal; void main(){ float f = pow(0.68 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.4); gl_FragColor = vec4(0.35, 0.65, 1.0, 1.0) * f; }`,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.12, 48, 48), atmos));

    const starPos = new Float32Array(450 * 3);
    for (let i = 0; i < 450; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(7 + Math.random() * 3);
      starPos.set([v.x, v.y, v.z], i * 3);
    }
    const stars = new THREE.BufferGeometry();
    stars.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0xdbeafe, size: 0.012, sizeAttenuation: true })));

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.028, 0.05, 40),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false }),
    );
    this.ring.visible = false;
    this.scene.add(this.ring);

    for (const place of PLACES) this.addMarker(place);

    const light: { pts: THREE.Vector3[]; color: number; phase: number }[] = [];
    EUROPE.forEach((hub, hubIndex) => {
      const from = latLon(hub.lat, hub.lon, 1);
      AFRICA.forEach((place, i) => {
        const dest = latLon(place.lat, place.lon, 1);
        const phase = (hubIndex * 0.13 + i * 0.05) % 1;
        if (hub.code === 'GR') {
          this.addBeam(arcPoints(from, dest, 0.2, 1), hub.color, phase);
          this.addBeam(arcPoints(dest, from, 0.26, -1), place.color, (phase + 0.45) % 1);
          return;
        }
        const side = 0.35 + hubIndex * 0.16;
        light.push({ pts: arcPoints(from, dest, 0.15, side), color: hub.color, phase });
        light.push({ pts: arcPoints(dest, from, 0.2, -side), color: place.color, phase: (phase + 0.5) % 1 });
      });
    });
    this.addLightFlows(light);
  }

  /** Arcs fins Europe → Afrique avec couleur distincte par pays. */
  private addLightFlows(items: { pts: THREE.Vector3[]; color: number; phase: number }[]): void {
    if (!items.length) return;
    const mats = new Map<number, THREE.LineBasicMaterial>();
    const getMat = (color: number) => {
      let mat = mats.get(color);
      if (!mat) {
        mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.78 });
        mats.set(color, mat);
      }
      return mat;
    };
    items.forEach((item, index) => {
      const geo = new THREE.BufferGeometry().setFromPoints(item.pts);
      this.scene.add(new THREE.Line(geo, getMat(item.color)));
      this.flows.push({
        curve: new THREE.CatmullRomCurve3(item.pts),
        dot: null,
        phase: item.phase,
        instance: index,
      });
    });
    this.dotMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.01, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      items.length,
    );
    this.scene.add(this.dotMesh);
  }

  private addMarker(place: GlobePlace): void {
    const normal = latLon(place.lat, place.lon, 1);
    const color = place.color;
    const group = new THREE.Group();
    group.position.copy(normal.clone().multiplyScalar(1.012));
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(place.hub ? 0.02 : 0.013, 14, 14),
      new THREE.MeshBasicMaterial({ color }),
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(place.hub ? 0.04 : 0.028, 14, 14),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    group.add(core, glow);
    this.scene.add(group);

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 10, 10),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hit.position.copy(group.position);
    hit.userData.place = place;
    hit.userData.group = group;
    this.scene.add(hit);
    this.hits.push(hit);

    const label = makeLabel(place.name.toUpperCase(), place.hex);
    label.position.copy(normal.clone().multiplyScalar(1.14));
    this.scene.add(label);
    this.labels.push({ sprite: label, normal });
  }

  private addBeam(pts: THREE.Vector3[], color: number, phase: number): void {
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 40, 0.0032, 6, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    this.scene.add(tube);

    const end = pts[pts.length - 1];
    const prev = pts[pts.length - 5];
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.046, 10), new THREE.MeshBasicMaterial({ color }));
    cone.position.copy(end.clone().normalize().multiplyScalar(1.03));
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(prev).normalize());
    this.scene.add(cone);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.scene.add(dot);
    this.flows.push({ curve, dot, phase });
  }

  private buildTip(): HTMLElement {
    const tip = document.createElement('div');
    tip.className = 'globe-tip';
    tip.hidden = true;
    tip.innerHTML = `
      <p class="globe-tip-kicker"></p>
      <p class="globe-tip-title"></p>
      <p class="globe-tip-q">Envoyer ou recevoir ?</p>
      <div class="globe-tip-actions">
        <button type="button" data-flow="send">Envoi EUR → CFA</button>
        <button type="button" data-flow="receive">Retrait CFA → EUR</button>
      </div>`;
    tip.addEventListener('pointerenter', () => window.clearTimeout(this.hideTimer));
    tip.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('[data-flow]') as HTMLElement | null;
      if (!btn || !this.active) return;
      e.stopPropagation();
      this.onFlow(this.active, btn.dataset.flow as FlowDir);
      this.hideTip();
    });
    return tip;
  }

  private bindPointer(canvas: HTMLCanvasElement): void {
    let x = 0;
    let y = 0;
    canvas.addEventListener('pointerdown', (e) => { x = e.clientX; y = e.clientY; });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || this.pinned) return;
      this.hover(this.pick(e.clientX, e.clientY));
    });
    canvas.addEventListener('pointerleave', () => {
      if (this.pinned) return;
      this.hideTimer = window.setTimeout(() => this.hover(null), 220);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - x, e.clientY - y) > 8) return;
      const place = this.pick(e.clientX, e.clientY);
      if (!place) { this.hideTip(); return; }
      this.pinned = true;
      this.showTip(place);
    });
  }

  private bindUi(): void {
    const stage = this.host.closest('.globe-stage');
    if (!stage) return;
    stage.querySelector('[data-globe="in"]')?.addEventListener('click', () => this.zoom(0.82));
    stage.querySelector('[data-globe="out"]')?.addEventListener('click', () => this.zoom(1.2));
    stage.querySelector('[data-globe="left"]')?.addEventListener('click', () => this.yaw(0.35));
    stage.querySelector('[data-globe="right"]')?.addEventListener('click', () => this.yaw(-0.35));
    const orbit = stage.querySelector('[data-globe="orbit"]') as HTMLButtonElement | null;
    if (orbit) orbit.setAttribute('aria-pressed', String(this.controls.autoRotate));
    orbit?.addEventListener('click', () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      orbit.setAttribute('aria-pressed', String(this.controls.autoRotate));
    });
    stage.querySelector('[data-globe="reset"]')?.addEventListener('click', () => {
      this.controls.autoRotate = !this.reduced;
      orbit?.setAttribute('aria-pressed', String(this.controls.autoRotate));
      this.camera.position.copy(this.homePos);
      this.controls.update();
    });
  }

  private zoom(factor: number): void {
    const dist = this.camera.position.length();
    const next = THREE.MathUtils.clamp(dist * factor, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.multiplyScalar(next / dist);
    this.controls.update();
  }

  private yaw(delta: number): void {
    const sph = new THREE.Spherical().setFromVector3(this.camera.position);
    sph.theta += delta;
    this.camera.position.setFromSpherical(sph);
    this.controls.update();
  }

  private pick(clientX: number, clientY: number): GlobePlace | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.hits, false)[0];
    return (hit?.object.userData.place as GlobePlace | undefined) ?? null;
  }

  private hover(place: GlobePlace | null): void {
    window.clearTimeout(this.hideTimer);
    if (!place) {
      if (!this.pinned) this.hideTip();
      return;
    }
    this.showTip(place);
  }

  private showTip(place: GlobePlace): void {
    this.active = place;
    this.tip.hidden = false;
    const kicker = this.tip.querySelector('.globe-tip-kicker') as HTMLElement;
    const title = this.tip.querySelector('.globe-tip-title') as HTMLElement;
    kicker.textContent = place.hub ? 'Europe · envoi et retrait' : 'Pays desservi';
    title.textContent = `${place.name} · ${place.city}`;
    this.ring.visible = true;
    const n = latLon(place.lat, place.lon, 1.02);
    this.ring.position.copy(n);
    this.ring.lookAt(n.clone().multiplyScalar(2));
    const mat = this.ring.material as THREE.MeshBasicMaterial;
    mat.color.set(place.color ?? (place.hub ? GOLD : CYAN));
    this.hits.forEach(h => {
      const g = h.userData.group as THREE.Group;
      const on = (h.userData.place as GlobePlace).code === place.code;
      g.scale.setScalar(on ? 1.75 : 1);
    });
    this.positionTip();
  }

  private hideTip(): void {
    this.pinned = false;
    this.active = null;
    this.tip.hidden = true;
    this.ring.visible = false;
    this.hits.forEach(h => (h.userData.group as THREE.Group).scale.setScalar(1));
  }

  private positionTip(): void {
    if (!this.active) return;
    const docked = this.host.clientWidth < 520;
    this.tip.classList.toggle('is-docked', docked);
    if (docked) return;
    const v = latLon(this.active.lat, this.active.lon, 1.14).project(this.camera);
    if (v.z > 1) { this.tip.hidden = true; return; }
    this.tip.hidden = false;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const x = Math.min(w - 110, Math.max(110, (v.x * 0.5 + 0.5) * w));
    const y = Math.min(h - 20, Math.max(20, (-v.y * 0.5 + 0.5) * h));
    this.tip.style.left = `${x}px`;
    this.tip.style.top = `${y}px`;
  }

  private resize = (): void => {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight || w;
    if (!w) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 500 ? 1.5 : 2));
    this.renderer.setSize(w, h, false);
  };

  private loop = (): void => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible) return;
    const t = this.clock.getElapsedTime();
    if (!this.reduced) {
      let movedDots = false;
      for (const flow of this.flows) {
        const point = flow.curve.getPoint((t * 0.16 + flow.phase) % 1);
        if (flow.dot) flow.dot.position.copy(point);
        else if (this.dotMesh && flow.instance != null) {
          this.dotDummy.position.copy(point);
          this.dotDummy.updateMatrix();
          this.dotMesh.setMatrixAt(flow.instance, this.dotDummy.matrix);
          movedDots = true;
        }
      }
      if (movedDots && this.dotMesh) this.dotMesh.instanceMatrix.needsUpdate = true;
    }
    const camN = this.camera.position.clone().normalize();
    for (const label of this.labels) {
      label.sprite.visible = label.normal.dot(camN) > 0.25;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.active && !this.tip.hidden) this.positionTip();
  };
}
