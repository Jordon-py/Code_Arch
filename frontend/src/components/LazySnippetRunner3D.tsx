import { Suspense, lazy, type CSSProperties } from 'react';
import type { Snippet } from './SnippetRunner3D';

const SnippetRunner3D = lazy(() =>
  import('./SnippetRunner3D').then((module) => ({
    default: module.SnippetRunner3D,
  })),
);

interface LazySnippetRunner3DProps {
  snippet: Snippet | null;
}

const fallbackContentStyle: CSSProperties = {
  display: 'flex',
  height: '100%',
  minHeight: '18rem',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--text-secondary)',
  fontFamily: 'var(--font-mono)',
  fontSize: '0.78rem',
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
};

function VisualizerFallback() {
  return (
    <div className="canvas-container" role="status" aria-live="polite">
      <div style={fallbackContentStyle}>Loading visualizer</div>
      <div className="canvas-overlay">Preparing premium 3D runtime</div>
    </div>
  );
}

export function LazySnippetRunner3D({ snippet }: LazySnippetRunner3DProps) {
  return (
    <Suspense fallback={<VisualizerFallback />}>
      <SnippetRunner3D snippet={snippet} />
    </Suspense>
  );
}

export default LazySnippetRunner3D;
