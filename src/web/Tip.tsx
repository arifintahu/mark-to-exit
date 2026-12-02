import { useId, useState, type ReactNode } from 'react';

/**
 * A "?" button that shows a short plain-language explanation inline.
 * Click, tap or keyboard; no hover-only content.
 */
export function Tip({ term, children }: { term: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className="tip-btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`What does “${term}” mean?`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <span aria-hidden="true">?</span>
      </button>
      <span id={id} className="tip-text" role="note" hidden={!open}>
        {children}
      </span>
    </>
  );
}
