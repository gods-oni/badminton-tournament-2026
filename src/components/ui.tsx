import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { GroupId, MatchStatus, Team } from '../logic/types';

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'lime' | 'dark';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-electric-500 text-white hover:bg-electric-600 border-electric-500',
  secondary: 'bg-white text-navy-900 border-slate-300 hover:border-navy-700 hover:bg-slate-50',
  ghost: 'bg-transparent text-navy-800 border-transparent hover:bg-slate-200/60',
  danger: 'bg-white text-red-700 border-red-300 hover:bg-red-50',
  lime: 'bg-lime-400 text-navy-950 border-lime-400 hover:bg-lime-300',
  dark: 'bg-navy-800 text-white border-navy-700 hover:bg-navy-700',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-sm border font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' && 'px-2.5 py-1 text-xs',
        size === 'md' && 'px-3.5 py-2 text-sm',
        size === 'lg' && 'px-5 py-3 text-base',
        VARIANTS[variant],
        className,
      )}
    />
  );
}

export function Panel({
  title,
  action,
  children,
  className,
  accent,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  accent?: 'a' | 'b' | 'gold' | 'navy' | { color: string };
}) {
  return (
    <section className={cx('border border-slate-200 bg-white', className)}>
      {title && (
        <header
          className={cx(
            'flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5',
            accent === 'a' && 'border-t-4 border-t-group-a',
            accent === 'b' && 'border-t-4 border-t-group-b',
            accent === 'gold' && 'border-t-4 border-t-gold-400',
            accent === 'navy' && 'border-t-4 border-t-navy-800',
            typeof accent === 'object' && 'border-t-4',
          )}
          style={typeof accent === 'object' ? { borderTopColor: accent.color } : undefined}
        >
          <h2 className="font-display text-lg font-bold uppercase tracking-wide text-navy-900">{title}</h2>
          {action}
        </header>
      )}
      <div>{children}</div>
    </section>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-extrabold uppercase tracking-wide text-navy-900 sm:text-4xl">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-600">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'default' | 'live' | 'gold' | 'navy';
}) {
  return (
    <div
      className={cx(
        'border px-4 py-3',
        tone === 'default' && 'border-slate-200 bg-white',
        tone === 'live' && 'border-red-200 bg-white',
        tone === 'gold' && 'border-gold-300 bg-gold-300/20',
        tone === 'navy' && 'border-navy-700 bg-navy-900 text-white',
      )}
    >
      <div
        className={cx(
          'text-[11px] font-semibold uppercase tracking-[0.12em]',
          tone === 'navy' ? 'text-electric-300' : 'text-slate-500',
        )}
      >
        {label}
      </div>
      <div className="tabular mt-1 flex items-center gap-2 font-display text-4xl font-bold leading-none">
        {tone === 'live' && <span className="h-2.5 w-2.5 animate-pulse-live rounded-full bg-red-600" />}
        {value}
      </div>
      {hint && <div className={cx('mt-1 text-xs', tone === 'navy' ? 'text-slate-300' : 'text-slate-500')}>{hint}</div>}
    </div>
  );
}

export const STATUS_LABEL: Record<MatchStatus, string> = {
  scheduled: 'Đã lên lịch',
  ready: 'Sẵn sàng',
  live: 'Đang đấu',
  completed: 'Kết thúc',
  cancelled: 'Đã hủy',
  suspended: 'Tạm dừng',
};

export function MatchStatusBadge({ status, dark }: { status: MatchStatus; dark?: boolean }) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 bg-red-600 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white">
        <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-white" />
        Live
      </span>
    );
  }
  const cls: Record<MatchStatus, string> = {
    scheduled: dark ? 'bg-navy-700 text-slate-200' : 'bg-slate-100 text-slate-700',
    ready: dark ? 'bg-electric-500/25 text-electric-300' : 'bg-electric-500/10 text-electric-600',
    live: '',
    completed: dark ? 'bg-lime-400/15 text-lime-300' : 'bg-navy-900 text-white',
    cancelled: 'bg-slate-200 text-slate-500 line-through',
    suspended: 'bg-amber-100 text-amber-800',
  };
  return (
    <span className={cx('inline-block px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider', cls[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function CourtBadge({ court, dark }: { court: number | null; dark?: boolean }) {
  return (
    <span
      className={cx(
        'tabular inline-flex items-center px-1.5 py-0.5 font-display text-xs font-bold uppercase tracking-wider',
        dark ? 'bg-white/10 text-white' : 'bg-navy-900 text-lime-400',
      )}
    >
      {court ? `Sân ${court}` : 'Chưa xếp sân'}
    </span>
  );
}

const GROUP_PALETTE: Record<string, [string, string]> = {
  A: ['#2f6bff', '#e8efff'],
  B: ['#10a35a', '#e3f6ec'],
  C: ['#e0662f', '#fdeee6'],
  D: ['#8b5cf6', '#f1ebfe'],
  E: ['#db2777', '#fce7f1'],
  F: ['#0891b2', '#e0f4f8'],
  G: ['#b7791f', '#fbf1e1'],
  H: ['#475569', '#eef1f5'],
};

/** Màu chính và màu nhạt của một bảng */
export function groupColor(group: GroupId | null | undefined): { main: string; soft: string } {
  const [main, soft] = GROUP_PALETTE[group ?? ''] ?? GROUP_PALETTE.H;
  return { main, soft };
}

export function GroupTag({ group }: { group: GroupId }) {
  return (
    <span
      className="inline-flex h-5 min-w-5 items-center justify-center px-1 font-display text-xs font-bold text-white"
      style={{ background: groupColor(group).main }}
    >
      {group}
    </span>
  );
}

export function TeamBadge({
  team,
  seed,
  dim,
  win,
  showPlayers = true,
  dark,
  size = 'md',
}: {
  team: Team | null | undefined;
  seed?: string;
  dim?: boolean;
  win?: boolean;
  showPlayers?: boolean;
  dark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  if (!team) {
    return <span className={cx('font-semibold italic', dark ? 'text-slate-400' : 'text-slate-400')}>{seed ?? 'Chưa xác định'}</span>;
  }
  return (
    <div className={cx('min-w-0', dim && 'opacity-55')}>
      <div className="flex items-center gap-1.5">
        {seed && (
          <span
            className={cx(
              'tabular shrink-0 px-1 font-display text-[11px] font-bold',
              dark ? 'bg-white/10 text-slate-200' : 'bg-slate-100 text-slate-600',
            )}
          >
            {seed}
          </span>
        )}
        <span
          className={cx(
            'truncate font-semibold',
            size === 'lg' && 'text-lg',
            size === 'sm' && 'text-sm',
            win && (dark ? 'text-lime-300' : 'text-navy-950'),
          )}
        >
          {team.name}
        </span>
        {win && (
          <span className={cx('shrink-0 text-[10px] font-bold uppercase', dark ? 'text-lime-400' : 'text-electric-600')}>
            Thắng
          </span>
        )}
      </div>
      {showPlayers && (
        <div className={cx('truncate text-xs', dark ? 'text-slate-400' : 'text-slate-500')}>
          {team.players.map((p) => p || '—').join(' / ')}
        </div>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  dark,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  dark?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cx(
          'max-h-[92vh] w-full overflow-auto border-t-4 border-lime-400 p-5 shadow-2xl sm:max-w-lg',
          dark ? 'bg-navy-900 text-white' : 'bg-white',
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="font-display text-2xl font-bold uppercase tracking-wide">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className={cx('px-2 text-2xl leading-none', dark ? 'text-slate-300' : 'text-slate-500')}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-slate-500">{children}</div>;
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'error'; children: ReactNode }) {
  return (
    <div
      className={cx(
        'border-l-4 px-4 py-3 text-sm',
        tone === 'info' && 'border-electric-500 bg-electric-500/5 text-navy-800',
        tone === 'warn' && 'border-amber-500 bg-amber-50 text-amber-900',
        tone === 'error' && 'border-red-600 bg-red-50 text-red-900',
      )}
    >
      {children}
    </div>
  );
}

/** Logo gốc của giải: quả cầu cách điệu */
export function ShuttleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <path d="M11 27 L20 6 L29 27" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M15.5 17 H24.5 M13.5 22 H26.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="20" cy="30.5" r="4.5" fill="currentColor" />
    </svg>
  );
}
