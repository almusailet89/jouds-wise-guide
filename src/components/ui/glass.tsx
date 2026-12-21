import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  animate, motion, useMotionValue, useReducedMotion, type HTMLMotionProps, type Variants,
} from 'framer-motion';
import { cn } from '@/lib/utils';

// ═══════════════════════════════════════════════════════════════════════════════
// Glass kit — reusable pieces of the Jood glass design system.
//   GlassCard · Stagger / StaggerItem · AnimatedNumber · ProgressRing · StatTile
//   WaveChart · PriorityRow · GlassSection / GlassSettingRow
// Colours come from semantic tokens + tone classes that work in light and dark.
// Layout uses logical properties (ms-/me-/start/end) so Arabic RTL mirrors itself.
// Motion honours prefers-reduced-motion.
// ═══════════════════════════════════════════════════════════════════════════════

export type Tone = 'positive' | 'warning' | 'negative' | 'neutral' | 'brand';

export const TONE: Record<Tone, {
  text: string; bg: string; border: string; glow: string; blob: string;
  stroke: string; from: string; to: string;
}> = {
  positive: { text: 'text-emerald-700 dark:text-emerald-300', bg: 'bg-emerald-500/10', border: 'border-emerald-500/25', glow: 'glow-emerald', blob: 'bg-emerald-400', stroke: '#10b981', from: '#2dd4bf', to: '#10b981' },
  warning:  { text: 'text-amber-700 dark:text-amber-300',     bg: 'bg-amber-500/10',   border: 'border-amber-500/30',   glow: 'glow-amber',   blob: 'bg-amber-400',   stroke: '#f59e0b', from: '#fcd34d', to: '#f59e0b' },
  negative: { text: 'text-rose-700 dark:text-rose-300',       bg: 'bg-rose-500/10',    border: 'border-rose-500/25',    glow: 'glow-rose',    blob: 'bg-rose-400',    stroke: '#f43f5e', from: '#fda4af', to: '#f43f5e' },
  neutral:  { text: 'text-foreground/80',                     bg: 'bg-foreground/5',   border: 'border-foreground/10',  glow: '',             blob: 'bg-slate-400',   stroke: '#94a3b8', from: '#e2e8f0', to: '#94a3b8' },
  brand:    { text: 'text-teal-700 dark:text-teal-300',       bg: 'bg-teal-500/10',    border: 'border-teal-500/25',    glow: 'glow-teal',    blob: 'bg-teal-400',    stroke: '#14b8a6', from: '#5eead4', to: '#14b8a6' },
};

// ─── Motion presets ──────────────────────────────────────────────────────────
export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};
export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

export const Stagger: React.FC<HTMLMotionProps<'div'>> = ({ className, children, ...rest }) => (
  <motion.div variants={staggerContainer} initial="hidden" animate="show" className={className} {...rest}>
    {children}
  </motion.div>
);

export const StaggerItem: React.FC<HTMLMotionProps<'div'>> = ({ className, children, ...rest }) => (
  <motion.div variants={staggerItem} className={className} {...rest}>
    {children}
  </motion.div>
);

// ─── GlassCard: glass surface + hover lift (y: -4) ───────────────────────────
interface GlassCardProps extends HTMLMotionProps<'div'> {
  tone?: Tone;
  lift?: boolean;
  glow?: boolean;
}
export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, tone, lift = true, glow = false, children, ...rest }, ref) => (
    <motion.div
      ref={ref}
      whileHover={lift ? { y: -4 } : undefined}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className={cn('glass-card glass-card-hover', glow && tone && TONE[tone].glow, className)}
      {...rest}
    >
      {children}
    </motion.div>
  ),
);
GlassCard.displayName = 'GlassCard';

// ─── AnimatedNumber: count-up ────────────────────────────────────────────────
export const AnimatedNumber: React.FC<{
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}> = ({ value, format = n => Math.round(n).toLocaleString('en'), duration = 1.1, className }) => {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const [text, setText] = useState(() => format(reduce ? value : 0));

  useEffect(() => {
    if (reduce) { setText(format(value)); return; }
    const controls = animate(mv, value, { duration, ease: [0.22, 1, 0.36, 1] });
    const off = mv.on('change', v => setText(format(v)));
    return () => { controls.stop(); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, reduce]);

  return <span className={cn('tabular', className)}>{text}</span>;
};

// ─── ProgressRing ────────────────────────────────────────────────────────────
export const ProgressRing: React.FC<{
  value: number;           // 0..1
  size?: number;
  stroke?: number;
  tone?: Tone;
  className?: string;
  children?: React.ReactNode;
}> = ({ value, size = 96, stroke = 8, tone = 'brand', className, children }) => {
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  const t = TONE[tone];
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 rtl:rotate-90 rtl:-scale-x-100" aria-hidden>
        <defs>
          <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={t.from} />
            <stop offset="100%" stopColor={t.to} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={`url(#ring-${id})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
          style={{ filter: `drop-shadow(0 0 6px ${t.stroke}99)` }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-center">{children}</div>
    </div>
  );
};

// ─── StatTile: label + count-up value + delta + optional ring ────────────────
export const StatTile: React.FC<{
  label: string;
  value: number;
  format?: (n: number) => string;
  delta?: string;
  deltaTone?: Tone;
  tone?: Tone;
  icon?: React.ReactNode;
  ring?: number;            // 0..1 — progress ring on the end side
  ringLabel?: string;
  className?: string;
  onClick?: () => void;
}> = ({ label, value, format, delta, deltaTone, tone = 'brand', icon, ring, ringLabel, className, onClick }) => {
  const t = TONE[tone];
  const dt = TONE[deltaTone ?? tone];
  return (
    <GlassCard
      tone={tone}
      onClick={onClick}
      className={cn('p-4 sm:p-5 overflow-hidden', onClick && 'cursor-pointer', className)}
    >
      <div aria-hidden className={cn('pointer-events-none absolute -top-10 -end-10 h-32 w-32 rounded-full blur-3xl opacity-20 dark:opacity-25', t.blob)} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {icon && <span className={cn('inline-flex h-7 w-7 items-center justify-center rounded-lg border', t.bg, t.border, t.text)}>{icon}</span>}
            <span className="truncate font-arabic">{label}</span>
          </div>
          <div className="mt-3 text-2xl sm:text-3xl font-semibold text-foreground leading-none">
            <AnimatedNumber value={value} format={format} />
          </div>
          {delta && <div className={cn('mt-2 text-xs font-medium tabular', dt.text)}>{delta}</div>}
        </div>
        {ring !== undefined && (
          <ProgressRing value={ring} size={60} stroke={6} tone={tone}>
            <span className="text-[11px] font-semibold text-foreground tabular">{ringLabel ?? `${Math.round(ring * 100)}%`}</span>
          </ProgressRing>
        )}
      </div>
    </GlassCard>
  );
};

// ─── WaveChart: smooth animated multi-series line chart ──────────────────────
export interface WaveSeries { key: string; label: string; data: number[]; tone?: Tone }

function smoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export const WaveChart: React.FC<{
  series: WaveSeries[];
  labels?: string[];
  height?: number;
  className?: string;
  area?: boolean;
  empty?: string;
}> = ({ series, labels, height = 180, className, area = true, empty }) => {
  const id = useId().replace(/:/g, '');
  const W = 600, H = 200, padY = 14;
  const hasData = series.some(s => s.data.length > 1 && s.data.some(v => v !== 0));

  const { paths, grid } = useMemo(() => {
    const all = series.flatMap(s => s.data);
    const min = Math.min(...all, 0), max = Math.max(...all, 1);
    const span = max - min || 1;
    const out = series.map(s => {
      const n = s.data.length;
      const pts: [number, number][] = s.data.map((v, i) => [
        n === 1 ? W / 2 : (i / (n - 1)) * W,
        H - padY - ((v - min) / span) * (H - padY * 2),
      ]);
      const line = smoothPath(pts);
      const areaD = pts.length > 1 ? `${line} L ${pts[pts.length - 1][0]} ${H} L ${pts[0][0]} ${H} Z` : '';
      return { s, line, areaD };
    });
    return { paths: out, grid: [0.25, 0.5, 0.75].map(f => H * f) };
  }, [series]);

  if (!hasData) {
    return (
      <div className={cn('flex items-center justify-center rounded-xl border border-dashed border-foreground/10 text-xs text-muted-foreground font-arabic', className)} style={{ height }}>
        {empty ?? '—'}
      </div>
    );
  }

  return (
    <div className={cn('text-foreground', className)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full overflow-visible rtl:-scale-x-100" style={{ height }} role="img">
        <defs>
          {paths.map(({ s }) => (
            <linearGradient key={s.key} id={`wave-${id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={TONE[s.tone ?? 'brand'].stroke} stopOpacity="0.28" />
              <stop offset="100%" stopColor={TONE[s.tone ?? 'brand'].stroke} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {grid.map(y => (
          <line key={y} x1="0" x2={W} y1={y} y2={y} stroke="currentColor" strokeOpacity={0.08} strokeDasharray="3 6" vectorEffect="non-scaling-stroke" />
        ))}
        {paths.map(({ s, line, areaD }, i) => {
          const st = TONE[s.tone ?? 'brand'].stroke;
          return (
            <g key={s.key}>
              {area && areaD && (
                <motion.path d={areaD} fill={`url(#wave-${id}-${s.key})`}
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.4 + i * 0.1 }} />
              )}
              <motion.path
                d={line} fill="none" stroke={st} strokeWidth={2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke"
                style={{ filter: `drop-shadow(0 0 5px ${st}aa)` }}
                initial={{ pathLength: 0 }} animate={{ pathLength: 1 }}
                transition={{ duration: 1.4, delay: i * 0.12, ease: [0.22, 1, 0.36, 1] }}
              />
            </g>
          );
        })}
      </svg>
      {labels && (
        <div className="mt-2 flex justify-between text-[10px] text-muted-foreground tabular">
          {labels.map((l, i) => <span key={i}>{l}</span>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {series.map(s => {
          const st = TONE[s.tone ?? 'brand'].stroke;
          return (
            <span key={s.key} className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground font-arabic">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: st, boxShadow: `0 0 8px ${st}` }} />
              {s.label}
            </span>
          );
        })}
      </div>
    </div>
  );
};

// ─── PriorityRow: VIP / priority list row ────────────────────────────────────
export const PriorityRow: React.FC<{
  title: string;
  subtitle?: string;
  badge?: string;
  tone?: Tone;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}> = ({ title, subtitle, badge, tone = 'neutral', leading, trailing, onClick, className }) => {
  const t = TONE[tone];
  return (
    <motion.div
      variants={staggerItem}
      whileHover={{ y: -2 }}
      onClick={onClick}
      className={cn('glass-row flex items-center gap-3 p-3', onClick && 'cursor-pointer', className)}
    >
      {leading && (
        <span className={cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border', t.bg, t.border, t.text)}>
          {leading}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground font-arabic">{title}</div>
        {subtitle && <div className="truncate text-xs text-muted-foreground font-arabic">{subtitle}</div>}
      </div>
      {badge && (
        <span className={cn('shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium', t.bg, t.border, t.text)}>{badge}</span>
      )}
      {trailing}
    </motion.div>
  );
};

// ─── GlassSection: titled group (settings / integrations) ────────────────────
export const GlassSection: React.FC<{
  title: string;
  description?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, description, icon, children, className }) => (
  <motion.section variants={staggerItem} className={cn('glass-card overflow-hidden', className)}>
    <header className="flex items-center gap-3 border-b border-foreground/10 px-5 py-4">
      {icon && <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300">{icon}</span>}
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground font-arabic">{title}</h3>
        {description && <p className="text-xs text-muted-foreground font-arabic">{description}</p>}
      </div>
    </header>
    <div className="divide-y divide-foreground/5">{children}</div>
  </motion.section>
);

export const GlassSettingRow: React.FC<{
  title: string; description?: string; control: React.ReactNode; className?: string;
}> = ({ title, description, control, className }) => (
  <div className={cn('flex items-center justify-between gap-4 px-5 py-3.5', className)}>
    <div className="min-w-0">
      <div className="text-sm text-foreground font-arabic">{title}</div>
      {description && <div className="text-xs text-muted-foreground font-arabic">{description}</div>}
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);
