import { useEffect, useRef } from 'react';

// Popups that are open, oldest first. Esc closes only the newest one,
// so a payslip opened over an employee popup closes alone.
const stack = [];
let bound = false;

const onKey = (e) => {
  if (e.key !== 'Escape' || !stack.length) return;
  const top = stack[stack.length - 1];
  if (top.current) {
    e.preventDefault();
    top.current();
  }
};

/** Call `handler` when Esc is pressed and this popup is the top-most open one. */
export default function useEscapeKey(handler, active = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return undefined;
    stack.push(ref);
    if (!bound) { window.addEventListener('keydown', onKey); bound = true; }
    return () => {
      const i = stack.lastIndexOf(ref);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}
