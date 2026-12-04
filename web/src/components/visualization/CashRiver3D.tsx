'use client';

/**
 * The money flow as rivers in 3D. A bigger flow is a wider river with more,
 * faster particles. Loaded only when asked for; LiveMoneyFlow has the 2D view.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { formatINR } from '@/lib/format';
import type { Flow, FlowNode, MoneyFlow } from '@/services/live/flow';
import { useFinNexusStore } from '@/store/useFinNexusStore';

const BLUE = '#3987e5';
const ORANGE = '#d95926';
const X = [-6, 0, 6];
const HEIGHT = 7.4; // world units available for one column

function positions(flow: MoneyFlow) {
  const place = new Map<string, THREE.Vector3>();
  [flow.sources, flow.accounts, flow.uses].forEach((nodes, column) => {
    const gap = Math.min(2.2, HEIGHT / Math.max(1, nodes.length));
    nodes.forEach((node, i) => {
      const y = ((nodes.length - 1) / 2 - i) * gap;
      // The middle column sits nearer the viewer, which gives the depth.
      place.set(node.id, new THREE.Vector3(X[column], y, column === 1 ? 1.2 : -0.4));
    });
  });
  return place;
}

function River({ flow, from, to, share, moving }: { flow: Flow; from: THREE.Vector3; to: THREE.Vector3; share: number; moving: boolean }) {
  const dots = useRef<THREE.InstancedMesh>(null);
  const clock = useRef(0);
  const color = flow.direction === 'in' ? BLUE : ORANGE;
  const curve = useMemo(() => {
    const dx = (to.x - from.x) / 2;
    return new THREE.CubicBezierCurve3(from, new THREE.Vector3(from.x + dx, from.y, from.z), new THREE.Vector3(to.x - dx, to.y, to.z), to);
  }, [from, to]);
  const bed = useMemo(() => new THREE.TubeGeometry(curve, 48, 0.015 + 0.15 * Math.sqrt(share), 8, false), [curve, share]);
  useEffect(() => () => bed.dispose(), [bed]);

  const count = 3 + Math.round(22 * share);
  const speed = 0.07 + 0.25 * share;
  const size = 0.04 + 0.05 * Math.sqrt(share);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    const mesh = dots.current;
    if (!mesh) return;
    if (moving) clock.current += Math.min(delta, 0.05) * speed;
    for (let i = 0; i < count; i++) {
      curve.getPoint((clock.current + i / count) % 1, dummy.position);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <mesh geometry={bed}>
        <meshBasicMaterial color={color} transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <instancedMesh key={count} ref={dots} args={[undefined, undefined, count]} frustumCulled={false}>
        <sphereGeometry args={[size, 8, 8]} />
        <meshBasicMaterial color={color} />
      </instancedMesh>
    </group>
  );
}

/** A name and amount, drawn once to a texture so it always faces the viewer. */
function Label({ node, position, side, ink, muted }: { node: FlowNode; position: THREE.Vector3; side: number; ink: string; muted: string }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const g = canvas.getContext('2d')!;
    g.textAlign = side < 0 ? 'right' : side > 0 ? 'left' : 'center';
    const x = side < 0 ? 500 : side > 0 ? 12 : 256;
    g.fillStyle = ink;
    g.font = '600 46px system-ui, sans-serif';
    g.fillText(node.label, x, 54, 500);
    g.fillStyle = muted;
    g.font = '40px system-ui, sans-serif';
    g.fillText(formatINR(node.paise, { compact: true }), x, 108, 500);
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    return made;
  }, [node.label, node.paise, side, ink, muted]);
  useEffect(() => () => texture.dispose(), [texture]);

  const offset = side === 0 ? new THREE.Vector3(0, 0.62, 0) : new THREE.Vector3(side * 1.65, 0, 0);
  return (
    <sprite position={position.clone().add(offset)} scale={[2.9, 0.725, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

/** Keeps everything in frame at any width, and tilts a little with the pointer. */
function Scene({ children, moving }: { children: React.ReactNode; moving: boolean }) {
  const group = useRef<THREE.Group>(null);
  const aspect = useThree((s) => s.size.width / s.size.height);
  useFrame((state) => {
    const half = Math.tan(THREE.MathUtils.degToRad(22.5));
    const distance = Math.max(4.6 / half, 9.4 / (half * aspect));
    state.camera.position.set(0, distance * 0.12, distance);
    state.camera.lookAt(0, 0, 0);
    if (group.current && moving) {
      group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, state.pointer.x * 0.16, 0.05);
      group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, -state.pointer.y * 0.06, 0.05);
    }
  });
  return <group ref={group}>{children}</group>;
}

/** A canvas that cannot start must not take the dashboard down with it. */
class Boundary extends React.Component<{ children: React.ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function CashRiver3D({ flow, onUnavailable }: { flow: MoneyFlow; onUnavailable: () => void }) {
  const theme = useFinNexusStore((s) => s.theme);
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [moving] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ink, muted] = theme === 'light' ? ['#0F172A', '#475569'] : ['#F1F5F9', '#94A3B8'];
  const place = useMemo(() => positions(flow), [flow]);
  const largest = Math.max(1, ...flow.flows.map((f) => f.paise));

  // Stop drawing while scrolled out of view.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} className="h-[380px] w-full" role="img" aria-label="3D view of money flowing through your accounts. The table below has the same figures.">
      <Boundary onError={onUnavailable}>
        <Canvas dpr={[1, 1.75]} camera={{ fov: 45 }} frameloop={visible ? 'always' : 'never'} gl={{ antialias: true, alpha: true }}>
          <Scene moving={moving}>
            {flow.flows.map((f) => (
              <River key={`${f.source}>${f.target}`} flow={f} from={place.get(f.source)!} to={place.get(f.target)!} share={f.paise / largest} moving={moving} />
            ))}
            {[flow.sources, flow.accounts, flow.uses].map((nodes, column) =>
              nodes.map((node) => (
                <group key={node.id}>
                  <mesh position={place.get(node.id)!}>
                    <boxGeometry args={[0.22, 0.5, 0.22]} />
                    <meshBasicMaterial color={muted} />
                  </mesh>
                  <Label node={node} position={place.get(node.id)!} side={column - 1} ink={ink} muted={muted} />
                </group>
              ))
            )}
          </Scene>
        </Canvas>
      </Boundary>
    </div>
  );
}
