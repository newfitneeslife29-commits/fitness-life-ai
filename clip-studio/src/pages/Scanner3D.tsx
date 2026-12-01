import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, getFirstEncodableVideoCodec } from 'mediabunny';
import { Box, Download, Film, Upload } from 'lucide-react';
import { estimateDepth, removeBackground, type RawImg } from '../lib/ai/vision';
import { reliefFromDepth, carveFromViews } from '../lib/three3d';
import { addMedia, loadImage } from '../lib/db';
import { useI18n } from '../lib/i18n';
import { downloadBlob } from '../lib/util';
import { PageHeader, Segmented, Slider, Progress, ErrorText, FileDrop, Notice, aiProgressLabel } from '../components/ui';

type Anim = 'turntable' | 'float' | 'swing';

async function imageToRaw(blob: Blob): Promise<RawImg> {
  const img = await loadImage(URL.createObjectURL(blob));
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!; ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height);
  return { width: c.width, height: c.height, channels: 4, data: d.data };
}
async function downscale(f: Blob, max = 768): Promise<Blob> {
  const img = await loadImage(URL.createObjectURL(f));
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.92));
}

export default function Scanner3D() {
  const { t } = useI18n();
  const mount = useRef<HTMLDivElement>(null);
  const three = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; holder: THREE.Group } | null>(null);
  const [mode, setMode] = useState<'photo' | 'multi' | 'import'>('photo');
  const [strength, setStrength] = useState(0.6);
  const [cut, setCut] = useState(true);
  const [solid, setSolid] = useState(true);
  const [anim, setAnim] = useState<Anim>('turntable');
  const [bg, setBg] = useState('#111111');
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasModel, setHasModel] = useState(false);
  const animRef = useRef<Anim>('turntable');
  const animate = useRef(true);
  animRef.current = anim;

  useEffect(() => {
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bg);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    camera.position.set(0, 0.3, 4);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x333344, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(3, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0xffb066, 1.2); rim.position.set(-4, 2, -3); scene.add(rim);
    const holder = new THREE.Group(); scene.add(holder);
    const demo = new THREE.Mesh(new THREE.TorusKnotGeometry(0.6, 0.22, 160, 24), new THREE.MeshStandardMaterial({ color: 0xffb066, metalness: 0.3, roughness: 0.35 }));
    holder.add(demo);
    three.current = { renderer, scene, camera, controls, holder };
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);
    let raf = 0; const clock = new THREE.Clock();
    const loop = () => {
      const tt = clock.getElapsedTime();
      if (animate.current) poseAt(holder, animRef.current, tt);
      controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop);
    };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); el.innerHTML = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (three.current) three.current.scene.background = new THREE.Color(bg); }, [bg]);

  function poseAt(g: THREE.Object3D, a: Anim, tt: number) {
    if (a === 'turntable') { g.rotation.y = tt * 0.8; g.position.y = 0; }
    if (a === 'float') { g.rotation.y = Math.sin(tt * 0.6) * 0.6; g.position.y = Math.sin(tt * 1.4) * 0.12; }
    if (a === 'swing') { g.rotation.y = Math.sin(tt) * 0.9; g.rotation.x = Math.sin(tt * 0.7) * 0.15; }
  }
  function show(obj: THREE.Object3D) {
    const { holder } = three.current!;
    holder.clear();
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()).length() || 1;
    const center = box.getCenter(new THREE.Vector3());
    obj.position.sub(center); obj.scale.multiplyScalar(2.4 / size);
    const wrap = new THREE.Group(); wrap.add(obj); holder.add(wrap);
    setHasModel(true);
  }

  async function fromPhoto(f: File) {
    setError(null);
    try {
      const small = await downscale(f);
      const photo = await loadImage(URL.createObjectURL(small));
      setBusy(t('Calculando profundidad…', 'Estimating depth…'));
      const depth = await estimateDepth(small, (p) => { setBusy(aiProgressLabel(p, t)); setProg(p.stage === 'download' && p.total ? p.loaded / p.total : null); });
      let mask: RawImg | null = null;
      if (cut) { setBusy(t('Separando el objeto del fondo…', 'Separating object from background…')); mask = await imageToRaw(await removeBackground(small, (p) => setBusy(aiProgressLabel(p, t)))); }
      show(reliefFromDepth(photo, depth, mask, { strength, res: 220, solid }));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); setProg(null); }
  }
  async function fromViews(files: File[]) {
    setError(null);
    if (files.length < 4) { setError(t('Sube al menos 4 fotos alrededor del objeto (ideal 8–16).', 'Upload at least 4 photos around the object (8–16 ideal).')); return; }
    try {
      const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const views = [];
      for (let i = 0; i < sorted.length; i++) {
        setBusy(t(`Recortando foto ${i + 1} de ${sorted.length}…`, `Cutting out photo ${i + 1} of ${sorted.length}…`)); setProg(i / sorted.length);
        const small = await downscale(sorted[i], 512);
        const mask = await imageToRaw(await removeBackground(small));
        views.push({ photo: await loadImage(URL.createObjectURL(small)), mask });
      }
      setBusy(t('Reconstruyendo volumen…', 'Reconstructing volume…'));
      await new Promise((r) => setTimeout(r, 30));
      show(carveFromViews(views, 64, setProg));
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); setProg(null); }
  }
  async function importModel(f: File) {
    setError(null);
    try {
      const url = URL.createObjectURL(f);
      if (/\.obj$/i.test(f.name)) show(await new OBJLoader().loadAsync(url));
      else show((await new GLTFLoader().loadAsync(url)).scene);
      await addMedia(f, f.name, 'model3d', { kind: 'model3d' });
    } catch (e) { setError((e as Error).message); }
  }

  async function exportModel(fmt: 'glb' | 'gltf' | 'obj') {
    const obj = three.current!.holder;
    if (fmt === 'obj') { downloadBlob(new Blob([new OBJExporter().parse(obj)], { type: 'text/plain' }), 'modelo.obj'); return; }
    const res = await new GLTFExporter().parseAsync(obj, { binary: fmt === 'glb' });
    const blob = fmt === 'glb' ? new Blob([res as ArrayBuffer], { type: 'model/gltf-binary' }) : new Blob([JSON.stringify(res)], { type: 'model/gltf+json' });
    downloadBlob(blob, `modelo.${fmt}`);
  }

  async function recordVideo(seconds = 6) {
    const th = three.current!;
    setError(null); setBusy(t('Grabando animación…', 'Recording animation…'));
    animate.current = false;
    const W = 1080, H = 1920;
    const prevSize = new THREE.Vector2(); th.renderer.getSize(prevSize);
    const prevRatio = th.renderer.getPixelRatio();
    try {
      th.renderer.setPixelRatio(1); th.renderer.setSize(W, H, false);
      th.camera.aspect = W / H; th.camera.updateProjectionMatrix();
      const codec = await getFirstEncodableVideoCodec(['avc', 'vp9'], { width: W, height: H });
      if (!codec) throw new Error(t('Este navegador no puede codificar video.', 'This browser cannot encode video.'));
      const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
      const src = new CanvasSource(th.renderer.domElement, { codec, bitrate: QUALITY_HIGH });
      out.addVideoTrack(src, { frameRate: 30 });
      await out.start();
      const frames = seconds * 30;
      for (let i = 0; i < frames; i++) {
        poseAt(th.holder, anim, (i / 30) * (anim === 'turntable' ? (Math.PI * 2) / 0.8 / seconds : 1));
        th.renderer.render(th.scene, th.camera);
        await src.add(i / 30, 1 / 30);
        setProg(i / frames);
      }
      src.close(); await out.finalize();
      const blob = new Blob([(out.target as BufferTarget).buffer!], { type: 'video/mp4' });
      await addMedia(blob, `Animación 3D (${anim}).mp4`, '3d');
      downloadBlob(blob, `animacion-3d-${anim}.mp4`);
    } catch (e) { setError((e as Error).message); } finally {
      th.renderer.setPixelRatio(prevRatio); th.renderer.setSize(prevSize.x, prevSize.y);
      th.camera.aspect = prevSize.x / prevSize.y; th.camera.updateProjectionMatrix();
      animate.current = true; setBusy(null); setProg(null);
    }
  }

  return (
    <div>
      <PageHeader title={t('Escáner y generador 3D', '3D scanner & generator')} desc={t('Convierte fotos en modelos 3D, gíralos, anímalos, expórtalos a GLB/GLTF/OBJ y crea videos para tus proyectos.', 'Turn photos into 3D models, rotate and animate them, export to GLB/GLTF/OBJ and make videos for your projects.')} />
      <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="card space-y-4 p-5">
          <Segmented value={mode} onChange={setMode} options={[{ value: 'photo', label: t('1 foto', '1 photo') }, { value: 'multi', label: t('Varias fotos', 'Multi-photo') }, { value: 'import', label: t('Importar', 'Import') }]} />
          {mode === 'photo' && (
            <>
              <FileDrop accept="image/*" label={t('Sube una foto del objeto', 'Upload a photo of the object')} onFiles={(f) => fromPhoto(f[0])} />
              <Slider label={t('Relieve', 'Depth')} value={strength} min={0.1} max={1.5} onChange={setStrength} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cut} onChange={(e) => setCut(e.target.checked)} />{t('Recortar el objeto del fondo', 'Cut the object from the background')}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} />{t('Cerrar la parte trasera', 'Close the back side')}</label>
              <Notice>{t('Usa IA de profundidad (Depth Anything V2) para crear un modelo en relieve 2.5D: se ve muy bien de frente y en giros moderados.', 'Uses depth AI (Depth Anything V2) to build a 2.5D relief model: looks great from the front and in moderate turns.')}</Notice>
            </>
          )}
          {mode === 'multi' && (
            <>
              <FileDrop accept="image/*" multiple label={t('Sube 8–16 fotos alrededor del objeto', 'Upload 8–16 photos around the object')} onFiles={fromViews} />
              <Notice>{t('Reconstrucción por siluetas: haz las fotos girando el objeto (o caminando a su alrededor) a ángulos iguales, a la misma altura y distancia, con fondo liso. Nómbralas en orden (1.jpg, 2.jpg…). Crea un volumen con colores; para fotogrametría de alto detalle se necesita software de escritorio como Meshroom (gratis).', 'Silhouette reconstruction: shoot while turning the object (or walking around it) at equal angles, same height and distance, plain background. Name them in order (1.jpg, 2.jpg…). It builds a coloured volume; high-detail photogrammetry needs desktop software like Meshroom (free).')}</Notice>
            </>
          )}
          {mode === 'import' && <FileDrop accept=".glb,.gltf,.obj" label={t('Sube un modelo GLB, GLTF u OBJ', 'Upload a GLB, GLTF or OBJ model')} onFiles={(f) => importModel(f[0])} />}
          {busy && <Progress value={prog} label={busy} />}
          <ErrorText error={error} />
          <div className="space-y-3 border-t border-line pt-4">
            <span className="label">{t('Animación', 'Animation')}</span>
            <Segmented value={anim} onChange={setAnim} options={[{ value: 'turntable', label: t('Giro', 'Turntable') }, { value: 'float', label: t('Flotar', 'Float') }, { value: 'swing', label: t('Balanceo', 'Swing') }]} />
            <label className="flex items-center gap-3 text-sm">{t('Fondo', 'Background')}<input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-8 w-14 rounded" /></label>
            <button className="btn-primary w-full" onClick={() => recordVideo()} disabled={!!busy}><Film className="size-4" />{t('Crear video 9:16 (6 s)', 'Make 9:16 video (6 s)')}</button>
            <p className="text-[11px] text-muted">{t('El video se guarda en tu biblioteca para usarlo en el editor.', 'The video is saved to your library for use in the editor.')}</p>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {(['glb', 'gltf', 'obj'] as const).map((f) => <button key={f} className="btn-ghost btn-sm" onClick={() => exportModel(f)}><Download className="size-3.5" />{f.toUpperCase()}</button>)}
          </div>
        </div>
        <div className="card relative overflow-hidden">
          <div ref={mount} className="h-[60vh] min-h-80 w-full touch-none" />
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] text-muted">
            {hasModel ? <Box className="size-3.5 text-brand" /> : <Upload className="size-3.5" />}{t('Arrastra para girar · pellizca o rueda para acercar', 'Drag to rotate · pinch or scroll to zoom')}
          </div>
        </div>
      </div>
    </div>
  );
}
