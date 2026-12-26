// Move only the highlight. Keep pointer tracking out of React state and skip touch devices.
import type { PointerEvent } from 'react';

export const glassReflection = {
  onPointerMove({ currentTarget, clientX, pointerType }: PointerEvent<HTMLElement>) {
    if (pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { left, width } = currentTarget.getBoundingClientRect();
    const x = Math.round((clientX - left) * 100 / width) + '%';
    if (currentTarget.style.getPropertyValue('--glint-x') !== x) {
      currentTarget.style.setProperty('--glint-x', x);
    }
  },
  onPointerLeave({ currentTarget }: PointerEvent<HTMLElement>) {
    currentTarget.style.removeProperty('--glint-x');
  },
};
