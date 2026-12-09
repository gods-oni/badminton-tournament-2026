import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Prize, PrizeTier, Team } from '../logic/types';
import { cx } from './ui';

export function ChampionBanner({ team, runnerUp, big }: { team: Team; runnerUp?: Team | null; big?: boolean }) {
  return (
    <div className="relative overflow-hidden border-2 border-gold-400 bg-navy-950 text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_-20%,rgba(255,201,51,0.35),transparent_60%)]" aria-hidden />
      <div className={cx('relative flex flex-col items-center text-center', big ? 'px-8 py-10' : 'px-6 py-6')}>
        <Trophy className={cx('text-gold-400', big ? 'h-24 w-24' : 'h-14 w-14')} />
        <div className={cx('mt-2 font-semibold uppercase tracking-[0.35em] text-gold-300', big ? 'text-xl' : 'text-xs')}>
          Nhà vô địch 2026
        </div>
        <div className={cx('mt-1 font-display font-extrabold uppercase leading-none text-white', big ? 'text-7xl' : 'text-5xl')}>
          {team.name}
        </div>
        <div className={cx('mt-2 text-slate-300', big ? 'text-2xl' : 'text-sm')}>{team.players.join(' · ')}</div>
        {runnerUp && (
          <div className={cx('mt-3 uppercase tracking-widest text-slate-400', big ? 'text-base' : 'text-[11px]')}>
            Á quân: <span className="font-semibold text-slate-200">{runnerUp.name}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function Trophy({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M14 6h20v10a10 10 0 0 1-20 0z" fill="currentColor" />
      <path d="M14 9H7v3a7 7 0 0 0 7 7M34 9h7v3a7 7 0 0 1-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <rect x="21" y="25" width="6" height="8" fill="currentColor" />
      <rect x="14" y="33" width="20" height="5" fill="currentColor" />
      <rect x="11" y="38" width="26" height="4" fill="currentColor" />
    </svg>
  );
}

export function QrImage({ text, size = 220, className }: { text: string; size?: number; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1530', light: '#ffffff' } })
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return url ? (
    <img src={url} width={size} height={size} alt="Mã QR" className={className} />
  ) : (
    <div style={{ width: size, height: size }} className={cx('animate-pulse bg-slate-100', className)} />
  );
}

export const TIER_STYLE: Record<PrizeTier, { label: string; card: string; chip: string; darkCard: string }> = {
  small: {
    label: 'Nhỏ',
    card: 'border-slate-300 bg-white',
    chip: 'bg-slate-100 text-slate-700',
    darkCard: 'border-navy-600 bg-navy-800',
  },
  medium: {
    label: 'Vừa',
    card: 'border-electric-400 bg-electric-500/5',
    chip: 'bg-electric-500 text-white',
    darkCard: 'border-electric-400 bg-electric-500/15',
  },
  special: {
    label: 'Đặc biệt',
    card: 'border-gold-400 bg-gold-300/25',
    chip: 'bg-gold-400 text-navy-950',
    darkCard: 'border-gold-400 bg-gold-400/15',
  },
  lucky: {
    label: 'May mắn',
    card: 'border-lime-500 bg-lime-400/15',
    chip: 'bg-lime-400 text-navy-950',
    darkCard: 'border-lime-400 bg-lime-400/10',
  },
};

export function PrizeCard({ prize, remaining, dark }: { prize: Prize; remaining: number; dark?: boolean }) {
  const st = TIER_STYLE[prize.tier];
  const pct = prize.quantity ? (remaining / prize.quantity) * 100 : 0;
  return (
    <div className={cx('border-2 p-3', dark ? st.darkCard : st.card, remaining === 0 && 'opacity-50')}>
      <div className="flex items-center justify-between gap-2">
        <span className={cx('px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider', st.chip)}>{st.label}</span>
        {remaining === 0 && <span className="text-[10px] font-bold uppercase text-red-500">Hết quà</span>}
      </div>
      <div className={cx('mt-2 truncate font-display text-xl font-bold uppercase', dark ? 'text-white' : 'text-navy-900')}>
        {prize.name}
      </div>
      <div className="tabular mt-1 flex items-baseline gap-1">
        <span className={cx('font-display text-4xl font-bold', dark ? 'text-white' : 'text-navy-900')}>{remaining}</span>
        <span className={cx('text-sm', dark ? 'text-slate-400' : 'text-slate-500')}>/ {prize.quantity} còn lại</span>
      </div>
      <div className={cx('mt-2 h-1.5', dark ? 'bg-navy-700' : 'bg-slate-200')}>
        <div className={cx('h-full', prize.tier === 'special' ? 'bg-gold-400' : prize.tier === 'lucky' ? 'bg-lime-400' : 'bg-electric-500')} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Hình bia mục tiêu (minh họa cho Lucky Gift Challenge) */
export function TargetMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="32" cy="32" r="20" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="32" cy="32" r="9" fill="currentColor" />
    </svg>
  );
}
