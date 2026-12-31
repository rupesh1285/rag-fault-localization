import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { PARTS } from "../data";
import { calm, clamp, low, ramp, stacked, stage, STEP, textEdge } from "../stage";
import { TRUE_PART, SECOND, turnAt } from "./storySteps";

const GREEN = "#0c2b22", MOSS = "#1d5a45", MILK = "#f3f6ee", BLUSH = "#ffb3cd", FAULT = "#ff5a2e", MARIGOLD = "#ffbe1a";
const W = 4.7, H = 1.5, DEEP = 0.34, APOTHEM = 1.98;

function plate(name: string, small: string, tag: string, ground: string, flipped = false) {
  const c = document.createElement("canvas");
  c.width = 1504; c.height = 480;
  const g = c.getContext("2d")!;
  g.fillStyle = ground; g.fillRect(0, 0, 1504, 480);
  g.fillStyle = GREEN; g.textBaseline = "alphabetic";
  let size = 250;
  const font = () => (g.font = `900 expanded ${size}px "Anybody Variable", sans-serif`);
  font();
  while (g.measureText(name).width > 1340 && size > 90) { size -= 4; font(); }
  g.fillText(name, 74, 285);
  g.font = `600 66px "Familjen Grotesk Variable", sans-serif`;
  g.fillText(small, 80, 405);
  g.textAlign = "right"; g.fillText(tag, 1424, 405);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (flipped) { t.center.set(0.5, 0.5); t.rotation = Math.PI; } // reads upright after turning over the long edge
  return t;
}

const damp = THREE.MathUtils.damp;

function Machine({ onPick }: { onPick: (i: number) => void }) {
  const { viewport, scene, gl } = useThree();
  const all = useRef<THREE.Group>(null), wall = useRef<THREE.Mesh>(null), drum = useRef<THREE.Group>(null), ring = useRef<THREE.InstancedMesh>(null);
  const plates = useRef<(THREE.Group | null)[]>([]);
  const now = useRef({ turn: 0.6, idle: 0, flips: PARTS.map(() => 0), breaks: PARTS.map(() => 0), balls: 1, px: 0, py: 0, frame: 0, heroTo: 0, heroEdge: 0, taleTo: 0, taleEdge: 0, roof: 0, floor: innerHeight });

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl), env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture; scene.environmentIntensity = 0.55;
    return () => { env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);

  const box = useMemo(() => new RoundedBoxGeometry(W, H, DEEP, 5, 0.09), []);
  const ball = useMemo(() => new THREE.SphereGeometry(0.125, 24, 18), []);
  const mats = useMemo(() => PARTS.map((p) => {
    const paint = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.62 });
    const face = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
    const good = plate(p.id, p.now, p.stage, MILK), bad = plate(p.id, p.fault, "broken", FAULT), spare = plate(p.id, p.spare, "spare", BLUSH, true);
    return { good, bad, front: face(good), back: face(spare), side: paint(MILK) };
  }), []);
  const ink = useMemo(() => ({ milk: new THREE.Color(MILK), fault: new THREE.Color(FAULT), dummy: new THREE.Object3D(), c: new THREE.Color() }), []);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), n = now.current, t = calm ? 0 : state.clock.elapsedTime;
    const enter = stage.enter, story = enter > 0.35, wide = !stacked.matches, side = wide || low.matches;

    // where the drum stands: right of the text, in the hero and in the story, as large as the room allows
    const vw = viewport.width, vh = viewport.height;
    if (n.frame++ % 15 === 0) {
      n.heroTo = textEdge(stage.heroText, ".l, .lede, .got p, .got .cube");
      n.taleTo = textEdge(stage.storyText, ".slip, .say");
      const get = (q: string) => stage.storyText?.querySelector<HTMLElement>(q), slip = get(".slip"), under = get(side ? ".tally" : ".say");
      n.roof = side || !slip ? 0 : slip.offsetTop + slip.offsetHeight; n.floor = under?.offsetTop ?? innerHeight;
    }
    n.heroEdge = calm || !n.heroEdge ? n.heroTo : damp(n.heroEdge, n.heroTo, 4, dt); n.taleEdge = calm || !n.taleEdge ? n.taleTo : damp(n.taleEdge, n.taleTo, 4, dt);
    // left and right: how far the drum reaches from its middle at size 1, as seen by the camera
    const beside = (edge: number, x: number, most: number, left: number, right: number) => {
      const from = ((edge + 18) / innerWidth - 0.5) * vw, s = Math.min(most, (vw / 2 - from) / (left + right));
      return { x: Math.max(x, from + left * s), s };
    };
    let gap = 0;
    if (!wide && stage.slot) { const b = stage.slot.getBoundingClientRect(); gap = (0.5 - (b.top + b.height / 2) / innerHeight) * vh; }
    const room = Math.max(0.2, (n.floor - n.roof) / innerHeight) * vh, middle = (0.5 - (n.floor + n.roof) / 2 / innerHeight) * vh; // free height in the story
    const hero = wide ? { ...beside(n.heroEdge, vw * 0.245, 1.12, 3.8, 2.75), y: 0.1, ry: -0.42, rz: 0.16 } : { x: vw * 0.06, y: gap, s: Math.min(vw / 6.5, vh / 7.5), ry: -0.36, rz: 0.14 };
    const tale = side ? { ...beside(n.taleEdge, vw * 0.17, Math.min(1.3, room / 5.3), 3.55, 2.5), y: middle, ry: -0.2, rz: 0.05 } : { x: 0, y: middle, s: Math.min(vw / 6.1, room / 5.2), ry: -0.16, rz: 0.05 };
    const e = ramp(enter, 0.15, 0.95), mix = (a: number, b: number) => a + (b - a) * e;
    const g = all.current!;
    wall.current!.visible = wide; // on a phone the shadow would fall behind the buttons
    n.px = damp(n.px, calm ? 0 : state.pointer.x, 3, dt); n.py = damp(n.py, calm ? 0 : state.pointer.y, 3, dt);
    g.position.set(mix(hero.x, tale.x), mix(hero.y, tale.y) + Math.sin(t * 0.8) * 0.06, 0);
    g.scale.setScalar(mix(hero.s, tale.s));
    g.rotation.set(-n.py * 0.08, mix(hero.ry, tale.ry) + n.px * 0.14, mix(hero.rz, tale.rz));

    // which way it is turned
    let target: number;
    if (story) target = -turnAt(stage.step) * STEP;
    else if (stage.front >= 0) target = -stage.front * STEP;
    else { if (!calm) n.idle -= dt * 0.32; target = n.idle + stage.spin - enter * 2; }
    if (story || stage.front >= 0) { target += Math.round((n.turn - target) / (Math.PI * 2)) * Math.PI * 2; n.idle = n.turn - stage.spin + enter * 2; }
    n.turn = calm ? target : damp(n.turn, target, story ? 9 : 5, dt);
    drum.current!.rotation.x = n.turn;

    PARTS.forEach((_, i) => {
      const group = plates.current[i]; if (!group) return;
      let flip = 0;
      const broken = story ? i === TRUE_PART : i === stage.fault;
      if (!story) flip = stage.swapped === i ? 1 : 0;
      else if (stage.step >= SECOND) {
        const keep = stage.step < SECOND + 1 ? TRUE_PART : 7; // question two: everything except this one
        const frac = stage.step - SECOND;
        if (frac < 2) flip = i !== keep && frac > 0.12 ? 1 : 0;
      } else {
        const f = stage.step - 1 - i;
        flip = f > 0.34 && f < 0.93 ? 1 : 0;
      }
      if (story && stage.step >= SECOND + 2) flip = i === TRUE_PART ? 1 : 0;
      const m = mats[i], map = broken ? m.bad : m.good;
      if (m.front.map !== map) { m.front.map = map; m.side.color.set(broken ? FAULT : MILK); }
      n.flips[i] = calm ? flip : damp(n.flips[i], flip, 8, dt);
      n.breaks[i] = calm ? +broken : damp(n.breaks[i], +broken, 6, dt);
      const f = n.flips[i], b = n.breaks[i] * (1 - f);
      group.position.z = APOTHEM + Math.sin(Math.PI * f) * 1.05 + b * 0.24;
      group.rotation.x = Math.PI * f;
      group.rotation.z = b * (-0.075 + (calm ? 0 : Math.sin(t * 17) * 0.006));
    });

    // one ball per question, circling the drum
    n.balls = calm ? +!story : damp(n.balls, story ? 0 : 1, 5, dt);
    const r = ring.current!;
    r.visible = n.balls > 0.02;
    for (let i = 0; r.visible && i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + t * 0.16, wrong = stage.bits[i] === "0", hop = wrong ? Math.sin(t * 5 + i) * 0.09 : 0;
      ink.dummy.position.set(Math.cos(a) * 3.55, hop, Math.sin(a) * 3.55);
      ink.dummy.scale.setScalar(n.balls * (wrong ? 1.35 : 1));
      ink.dummy.updateMatrix(); r.setMatrixAt(i, ink.dummy.matrix);
      r.getColorAt(i, ink.c); ink.c.lerp(wrong ? ink.fault : ink.milk, calm ? 1 : clamp(dt * 7)); r.setColorAt(i, ink.c);
    }
    r.instanceMatrix.needsUpdate = true; if (r.instanceColor) r.instanceColor.needsUpdate = true;
  });

  const pick = (i: number) => (ev: ThreeEvent<MouseEvent>) => { ev.stopPropagation(); if (ev.delta < 6 && stage.enter < 0.2) onPick(i); };
  const hover = (on: boolean) => () => { gl.domElement.style.cursor = on && stage.enter < 0.2 ? "pointer" : ""; };

  return <>
    <mesh ref={wall} position-z={-5} receiveShadow><planeGeometry args={[60, 40]} /><shadowMaterial opacity={0.2} color={GREEN} /></mesh>
    <group ref={all}>
      <group ref={drum}>
        <mesh rotation-z={Math.PI / 2} castShadow receiveShadow><cylinderGeometry args={[1.62, 1.62, W - 0.3, 48]} /><meshStandardMaterial color={GREEN} roughness={0.7} /></mesh>
        <mesh rotation-z={Math.PI / 2} castShadow><cylinderGeometry args={[0.24, 0.24, W + 2.1, 32]} /><meshStandardMaterial color={MOSS} roughness={0.35} /></mesh>
        {[-1, 1].map((s) => (
          <group key={s} position-x={s * (W / 2 + 0.2)}>
            <mesh rotation-z={Math.PI / 2} castShadow receiveShadow><cylinderGeometry args={[1.86, 1.86, 0.2, 8]} /><meshStandardMaterial color={MOSS} roughness={0.5} flatShading /></mesh>
            {PARTS.map((p, i) => (
              <mesh key={p.id} position={[s * 0.12, Math.sin(i * STEP) * 1.25, Math.cos(i * STEP) * 1.25]} rotation-z={Math.PI / 2}>
                <cylinderGeometry args={[0.17, 0.17, 0.08, 24]} /><meshStandardMaterial color={MARIGOLD} roughness={0.35} />
              </mesh>
            ))}
          </group>
        ))}
        {PARTS.map((p, i) => (
          <group key={p.id} rotation-x={i * STEP}>
            <group ref={(el) => { plates.current[i] = el; }} position-z={APOTHEM}>
              <mesh geometry={box} material={[mats[i].side, mats[i].side, mats[i].side, mats[i].side, mats[i].front, mats[i].back]} castShadow receiveShadow
                onClick={pick(i)} onPointerOver={hover(true)} onPointerOut={hover(false)} />
            </group>
          </group>
        ))}
      </group>
      <group rotation={[0.42, 0, -0.1]} position-y={-0.35}>
        <instancedMesh ref={ring} args={[ball, undefined, 40]} castShadow frustumCulled={false}><meshStandardMaterial roughness={0.3} /></instancedMesh>
      </group>
    </group>
  </>;
}

class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function Drum({ onPick, live }: { onPick: (i: number) => void; live: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // the plates are painted with the page's fonts, so those have to be there first
    Promise.all([document.fonts.load('900 100px "Anybody Variable"', "rag"), document.fonts.load('600 60px "Familjen Grotesk Variable"', "rag")]).finally(() => setReady(true));
  }, []);
  if (!ready) return null;
  return (
    <Safe>
      <Canvas className="drum" shadows="percentage" dpr={[1, 2]} frameloop={live ? "always" : "never"} camera={{ fov: 28, position: [0, 0, 18] }}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1.02 }} aria-hidden="true">
        <ambientLight intensity={0.75} />
        <directionalLight position={[-5, 8, 9]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0006} shadow-radius={6}
          shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={8} shadow-camera-bottom={-8} />
        <Machine onPick={onPick} />
      </Canvas>
    </Safe>
  );
}
