import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

// ═══════════════════════════════════════════════════════════════════════════════
// SwipeDeck — layered, angled glass cards the user swipes through.
// Swipe, arrow keys, the chevrons and tapping a card behind all browse; nothing
// is ever changed by a swipe, so a slip of the thumb can't complete or cancel.
// ═══════════════════════════════════════════════════════════════════════════════

const SWIPE_DISTANCE = 56;
const SWIPE_VELOCITY = 450;

interface SwipeDeckProps<T extends { id: string }> {
  items: T[];
  index: number;
  onIndexChange: (index: number) => void;
  /** Content of the card in front. */
  renderCard: (item: T) => React.ReactNode;
  /** Small mark shown on the visible edge of the cards behind. */
  renderEdge: (item: T) => React.ReactNode;
  dir: 'rtl' | 'ltr';
  labels: { deck: string; previous: string; next: string };
  className?: string;
}

export function SwipeDeck<T extends { id: string }>({
  items, index, onIndexChange, renderCard, renderEdge, dir, labels, className,
}: SwipeDeckProps<T>) {
  const reduce = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const [{ card, step }, setSize] = useState({ card: 176, step: 30 });
  const sign = dir === 'rtl' ? -1 : 1;

  // Spread the stack to the room available: tight in a side column, wide on a page.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const room = entry.contentRect.width;
      const width = room < 330 ? 176 : 200;
      setSize({ card: width, step: Math.max(30, Math.min(78, (room - width) / 3)) });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const go = (next: number) => {
    if (next >= 0 && next < items.length && next !== index) onIndexChange(next);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const far = Math.abs(info.offset.x) > SWIPE_DISTANCE;
    const fast = Math.abs(info.velocity.x) > SWIPE_VELOCITY;
    if (!far && !fast) return;
    const travel = far ? info.offset.x : info.velocity.x;
    go(index + (travel * sign < 0 ? 1 : -1));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    go(index + (e.key === 'ArrowRight' ? sign : -sign));
  };

  const Prev = dir === 'rtl' ? ChevronRight : ChevronLeft;
  const Next = dir === 'rtl' ? ChevronLeft : ChevronRight;
  const chevron = 'flex h-11 w-11 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30';

  return (
    <div className={className} dir={dir}>
      <div
        ref={stage}
        role="group"
        aria-label={labels.deck}
        tabIndex={0}
        onKeyDown={onKeyDown}
        className="relative h-[224px] w-full overflow-x-clip rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ perspective: '1100px' }}
      >
        <AnimatePresence initial={false}>
          {items.map((item, i) => {
            const offset = i - index;
            const depth = Math.abs(offset);
            const front = depth === 0;
            if (depth > 3) return null;
            return (
              <motion.div
                key={item.id}
                aria-hidden={!front}
                onClick={front ? undefined : () => go(i)}
                initial={{ opacity: 0, y: 14 }}
                animate={{
                  x: sign * offset * step,
                  y: front ? 0 : depth * 6,
                  z: front ? 40 : -depth * 40,
                  rotateY: reduce ? 0 : sign * -offset * 14,
                  rotateZ: reduce ? 0 : sign * offset * 1.5,
                  scale: 1 - depth * 0.05,
                  opacity: depth > 2 ? 0 : 1,
                }}
                exit={{ opacity: 0, y: reduce ? 0 : -18, transition: { duration: 0.18 } }}
                transition={reduce ? { duration: 0 } : { type: 'spring', duration: 0.4, bounce: 0 }}
                style={{ zIndex: 20 - depth, width: card, marginInlineStart: -card / 2 }}
                className={cn('absolute start-1/2 top-2 h-[200px]', !front && 'cursor-pointer')}
              >
                <motion.div
                  drag={front && items.length > 1 ? 'x' : false}
                  dragSnapToOrigin
                  dragElastic={0.6}
                  dragConstraints={{ left: 0, right: 0 }}
                  onDragEnd={onDragEnd}
                  className={cn(
                    'glass glass-dense relative h-full w-full select-none overflow-hidden rounded-[22px]',
                    front && 'glow-emerald touch-pan-y',
                    front && items.length > 1 && 'cursor-grab active:cursor-grabbing',
                  )}
                >
                  {front ? (
                    <>
                      <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-400/25 via-emerald-500/5 to-teal-700/15" />
                      <div className="relative h-full p-4">{renderCard(item)}</div>
                    </>
                  ) : (
                    <span className={cn('absolute top-1/2 -translate-y-1/2 opacity-60', offset > 0 ? 'end-2' : 'start-2')}>
                      {renderEdge(item)}
                    </span>
                  )}
                </motion.div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {items.length > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button type="button" className={chevron} onClick={() => go(index - 1)} disabled={index === 0} aria-label={labels.previous}>
            <Prev className="h-4 w-4" />
          </button>
          <span className="min-w-[3rem] text-center text-xs tabular text-muted-foreground" dir="ltr" aria-live="polite">
            {index + 1} / {items.length}
          </span>
          <button type="button" className={chevron} onClick={() => go(index + 1)} disabled={index === items.length - 1} aria-label={labels.next}>
            <Next className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
