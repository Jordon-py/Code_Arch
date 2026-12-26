// Keep the two glass finishes one tap away, with device and legacy options in a disclosure.
import { useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Monitor, Moon, Sun } from 'lucide-react';

import { labels, type useAppearance } from '../utils/useAppearance';

export function Appearance({ theme, preference, choose }: ReturnType<typeof useAppearance>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={root} role="group" aria-label="Appearance" className="appearance"
      data-mode={theme} onKeyDown={event => {
        if (open && event.key === 'Escape') { event.stopPropagation(); close(); }
      }}>
      {(['light', 'midnight'] as const).map(mode => (
        <button key={mode} type="button" aria-label={labels[mode] + ' glass'} title={labels[mode] + ' glass'}
          aria-pressed={theme === mode} onClick={() => { choose(mode); setOpen(false); }}>
          {mode === 'light' ? <Sun size={17} /> : <Moon size={16} />}
          <span>{labels[mode]}</span>
        </button>
      ))}
      <button className="appearance-more" ref={trigger} aria-expanded={open} type="button"
        aria-label="More appearance options" title={labels[preference]} onClick={() => setOpen(!open)}>
        <ChevronDown size={15} />
      </button>
      {open && <div className="appearance-menu" role="group" aria-label="More themes">
        {(['system', 'aurora', 'ember'] as const).map(value =>
          <button key={value} type="button" aria-pressed={preference === value}
            onClick={() => { choose(value); close(); }}>
            {value === 'system' ? <Monitor size={16} /> : <i data-swatch={value} />}
            {labels[value]}
            {preference === value && <Check size={15} />}
          </button>)}
      </div>}
    </div>
  );
}
