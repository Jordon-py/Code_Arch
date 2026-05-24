import { useRef, type ComponentRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  OrbitControls,
  Float,
  MeshDistortMaterial,
  Environment,
} from '@react-three/drei';
import * as THREE from 'three';

export interface Snippet {
  id?: number;
  title: string;
  code: string;
  language: string;
}

interface SnippetRunner3DProps {
  snippet: Snippet | null;
}

interface AnimatedMeshProps {
  snippet: Snippet;
}

function AnimatedMesh({ snippet }: AnimatedMeshProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<ComponentRef<typeof MeshDistortMaterial>>(null);

  useFrame(({ clock }) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const time = clock.getElapsedTime();

    if (snippet.language === 'javascript') {
      try {
        const fn = new Function('time', snippet.code);
        const result = fn(time) as {
          rotation?: number[];
          scale?: number[];
          color?: string;
        } | undefined;

        if (result) {
          if (result.rotation) {
            mesh.rotation.x = result.rotation[0] ?? mesh.rotation.x;
            mesh.rotation.y = result.rotation[1] ?? mesh.rotation.y;
            mesh.rotation.z = result.rotation[2] ?? mesh.rotation.z;
          }
          if (result.scale) {
            mesh.scale.set(
              result.scale[0] ?? 1,
              result.scale[1] ?? 1,
              result.scale[2] ?? 1,
            );
          }
          if (result.color) {
            materialRef.current?.color.set(result.color);
          }
        }
      } catch {
        // Snippet threw — fall through to idle animation
        mesh.rotation.x = time * 0.3;
        mesh.rotation.y = time * 0.5;
        const pulse = 1 + Math.sin(time * 2) * 0.05;
        mesh.scale.set(pulse, pulse, pulse);
      }
    } else {
      mesh.rotation.x = time * 0.3;
      mesh.rotation.y = time * 0.5;
      const pulse = 1 + Math.sin(time * 2) * 0.05;
      mesh.scale.set(pulse, pulse, pulse);
    }
  });

  return (
    <mesh ref={meshRef}>
      <icosahedronGeometry args={[1, 4]} />
      <MeshDistortMaterial
        ref={materialRef}
        color="#FFC000"
        distort={0.4}
        speed={2}
        roughness={0.2}
        metalness={0.8}
        envMapIntensity={1}
      />
    </mesh>
  );
}

export function SnippetRunner3D({ snippet }: SnippetRunner3DProps) {
  if (!snippet) {
    return (
      <div className="canvas-container">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
          }}
        >
          Select a snippet to visualize
        </div>
      </div>
    );
  }

  const isJS = snippet.language === 'javascript';

  return (
    <div className="canvas-container">
      <Canvas
        camera={{ position: [0, 0, 4], fov: 50 }}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={0.3} />
        <pointLight position={[10, 10, 10]} intensity={1} color="#FFC000" />
        <pointLight position={[-10, -10, -5]} intensity={0.5} color="#007bff" />
        <Float speed={1.5} rotationIntensity={0.5} floatIntensity={0.5}>
          <AnimatedMesh snippet={snippet} />
        </Float>
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          autoRotate
          autoRotateSpeed={0.5}
        />
        <Environment preset="night" />
      </Canvas>
      <div className="canvas-overlay">
        {isJS
          ? `▶ Running: ${snippet.title}`
          : `◆ Visualizing: ${snippet.title} (idle mode)`}
      </div>
    </div>
  );
}
