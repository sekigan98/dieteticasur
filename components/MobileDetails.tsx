'use client';
import {useEffect, useRef, type ReactNode} from 'react';

export default function MobileDetails({summary, children, className = '', collapsedOnMobile = true}: {
  summary: ReactNode; children: ReactNode; className?: string; collapsedOnMobile?: boolean;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => { if (ref.current) ref.current.open = !media.matches || !collapsedOnMobile; };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [collapsedOnMobile]);
  return <details ref={ref} open className={`mobile-details ${className}`} onInvalidCapture={() => {
    // Reveal invalid fields before the browser tries to focus them.
    if (ref.current) ref.current.open = true;
  }}>
    <summary>{summary}</summary>
    <div className="mobile-details-content">{children}</div>
  </details>;
}
