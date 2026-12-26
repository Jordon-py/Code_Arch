// Build a bounded, interactive relief from source text. Snippets are never executed.
import { Component, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react';
import type { Snippet } from '../App';
import { languageLabel, languageOf } from '../utils/archiveNavigation';
import './orbit.css';

interface Props {
  snippet: Snippet | null;
  onJump: (line: number) => void;
}

function profile(source: string) {
  const lines = source.split(/\r\n?|\n/);
  const stride = Math.max(1, Math.ceil(lines.length / 96));
  const sectors = [];
  for (let i = 0; i < lines.length; i += stride) {
    const group = lines.slice(i, i + stride);
    const width = Math.max(...group.map((line) => line.trim().length));
    const indent = Math.max(...group.map((line) => line.length - line.trimStart().length));
    sectors.push({
      first: i + 1, last: i + group.length, width, indent,
      sample: group.find((line) => line.trim())?.trim().slice(0, 150) || 'Blank line',
      height: .09 + Math.min(1.6, Math.sqrt(width) * .15),
    });
  }
  return sectors;
}

type Sectors = ReturnType<typeof profile>;

function Sculpture({ sectors, selected, choose, moving, reset }: {
  sectors: Sectors; selected: number; choose: (index: number) => void; moving: boolean; reset: number;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => {
    controls.current?.reset();
  }, [reset]);
  const aspect = useThree((state) => state.size.width / state.size.height);
  const scale = Math.min(1, aspect * 1.12);
  return (
    <>
      <ambientLight intensity={.85} />
      <directionalLight position={[4, 6, 2]} intensity={3.4} color="#bffcff" />
      <directionalLight position={[-3, 2, -4]} intensity={4} color="#b398ff" />
      <group scale={scale} position={[0, -.18, 0]}>
        {/* Concentric reference tracks make depth visible even for a one-line snippet. */}
        {[.94, 1.43, 2.18, 2.72, 2.82].map((radius, index) => (
          <mesh key={radius} rotation={[-Math.PI / 2, 0, 0]} position={[0, -.55, 0]}>
            <torusGeometry args={[radius, index === 3 ? .016 : .007, 5, 128]} />
            <meshBasicMaterial color={index === 3 ? '#66ddeb' : '#4377ac'} />
          </mesh>
        ))}
        <mesh position={[0, .32, 0]}>
          <icosahedronGeometry args={[.68, 0]} />
          <meshStandardMaterial color="#259bbd" metalness={.55} roughness={.24} flatShading />
        </mesh>
        <mesh position={[0, .32, 0]}>
          <icosahedronGeometry args={[.78, 1]} />
          <meshBasicMaterial color="#8ff9ff" wireframe transparent opacity={.52} />
        </mesh>
        {sectors.map(({ height, first, indent }, i) => {
          const angle = i * Math.PI * 2 / sectors.length;
          const radius = 1.65 + Math.min(.62, indent * .055);
          const active = selected === i;
          const color = active ? '#ffd381' : indent ? '#ac94ff' : '#49dfef';
          return (
            <group key={first} rotation={[0, angle, 0]}>
              <mesh position={[0, height / 2 - .54, radius]}
                onClick={(e) => { e.stopPropagation(); if (e.delta < 5) choose(i); }}>
                <boxGeometry args={[Math.min(.46, 8 / sectors.length), height, .39]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? .8 : .22}
                  metalness={.3} roughness={.38} />
              </mesh>
              {active && <mesh position={[0, height - .35, radius]}>
                <octahedronGeometry args={[.1]} />
                <meshBasicMaterial color="#ffe9ac" />
              </mesh>}
            </group>
          );
        })}
      </group>
      <OrbitControls ref={controls} makeDefault enablePan={false} autoRotate={moving}
        autoRotateSpeed={.72} minDistance={5} maxDistance={14} maxPolarAngle={Math.PI * .49}
        onStart={() => choose(selected)} />
    </>
  );
}

// WebGL initialization failures must leave source navigation available.
class GraphicsBoundary extends Component<{ children: ReactNode; fallback: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function Orbit({ snippet, onJump }: { snippet: Snippet; onJump: Props['onJump'] }) {
  const sectors = useMemo(() => profile(snippet.code), [snippet.code]);
  const [index, setIndex] = useState(0);
  const [reset, setReset] = useState(0);
  const [moving, setMoving] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [flat, setFlat] = useState(() => {
    // WebGL creation can reject asynchronously, outside a React error boundary.
    try {
      const test = document.createElement('canvas').getContext('webgl2');
      test?.getExtension('WEBGL_lose_context')?.loseContext();
      return !test;
    } catch {
      return true;
    }
  });
  const selected = Math.min(index, sectors.length - 1);
  const current = sectors[selected];
  const choose = (i: number) => { setIndex(i); setMoving(false); };

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => { if (media.matches || document.hidden) setMoving(false); };
    media.addEventListener('change', stop);
    document.addEventListener('visibilitychange', stop);
    return () => {
      media.removeEventListener('change', stop);
      document.removeEventListener('visibilitychange', stop);
    };
  }, []);

  const fallback = (
    <div className="orbit-flat">
      <p>2D line profile · WebGL unavailable</p>
      <div>{sectors.map((s, i) => (
        <button key={s.first} aria-label={`Select line ${s.first}`} aria-pressed={i === selected}
          style={{ height: `${12 + s.height * 42}%` }} onClick={() => choose(i)} />
      ))}</div>
    </div>
  );

  return (
    <section className="orbit" aria-label="3D code explorer">
      <header>
        <div><span className="eyebrow">{languageLabel(languageOf(snippet))} · {sectors.at(-1)?.last} lines</span>
          <h2>{snippet.title.trim() || 'Untitled snippet'}</h2></div>
        {!flat && <div className="orbit-actions">
          <button onClick={() => setMoving(!moving)} aria-label={moving ? 'Pause rotation' : 'Play rotation'}>
            {moving ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button aria-label="Reset camera" onClick={() => { setReset(reset + 1); choose(0); }}>
            <RotateCcw size={16} />
          </button>
        </div>}
      </header>
      <div className="orbit-stage">
        {flat ? fallback : <GraphicsBoundary fallback={fallback}>
          <Canvas camera={{ position: [4.7, 5.6, 6.2], fov: 43 }}
            frameloop={moving ? 'always' : 'demand'} dpr={[1, 1.6]} fallback={fallback}
            onCreated={({ gl }) => gl.domElement.addEventListener('webglcontextlost', () => setFlat(true), { once: true })}>
            <Sculpture sectors={sectors} selected={selected} choose={choose} moving={moving} reset={reset} />
          </Canvas>
        </GraphicsBoundary>}
      </div>
      <footer>
        <p>Height shows line length. {!flat && 'Indented lines sit farther out. '}Select a bar or use the slider.</p>
        <input type="range" aria-label="Source section" min={1} max={sectors.length} value={selected + 1}
          onChange={(e) => choose(Number(e.target.value) - 1)} />
        <div className="orbit-readout">
          <div aria-live="polite"><strong>Line {current.first}{current.last !== current.first && `–${current.last}`}</strong>
            <code>{current.sample}</code></div>
          <button onClick={() => onJump(current.first)}>Open line <ArrowUpRight size={15} /></button>
        </div>
      </footer>
    </section>
  );
}

export function SnippetRunner3D({ snippet, onJump }: Props) {
  if (!snippet?.code.trim()) return <div className="workspace-message">Add code in the editor to explore it in 3D.</div>;
  return <Orbit key={snippet.id ?? 'draft'} snippet={snippet} onJump={onJump} />;
}
