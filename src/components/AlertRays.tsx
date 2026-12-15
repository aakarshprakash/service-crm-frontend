import { cn } from '@/lib/utils';

/**
 * Short rays around a badge or icon that needs someone's attention (place inside a `relative` element).
 * They pulse slowly, and stay still for people who turn motion off.
 */
export function AlertRays({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 40 40" className={cn('pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-red-500', className)}>
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="origin-center motion-safe:animate-alert-rays">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="20" y1="6.5" x2="20" y2="2.5" transform={`rotate(${a} 20 20)`} />
        ))}
      </g>
    </svg>
  );
}

/** A dot marking something that is waiting; `live` adds a pulsing ring. */
export function AlertDot({ live, className }: { live?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn('flex h-2 w-2 rounded-full', className)}>
      {live && <span className="absolute inset-0 rounded-full bg-inherit motion-safe:animate-ping" />}
      <span className="relative h-full w-full rounded-full bg-inherit" />
    </span>
  );
}
