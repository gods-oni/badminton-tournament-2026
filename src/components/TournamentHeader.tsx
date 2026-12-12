import { useStore } from '../state/store';
import { currentPhase, currentStageLabel } from '../logic/tournament';
import { ShuttleMark, cx } from './ui';

export function TournamentHeader({ big }: { big?: boolean }) {
  const { state } = useStore();
  const phase = currentPhase(state);
  const status =
    phase === 'setup' ? 'Chưa bắt đầu' : phase === 'finished' ? 'Đã kết thúc' : 'Đang diễn ra';
  const live = state.matches.filter((m) => m.status === 'live').length;
  return (
    <div className="relative overflow-hidden bg-navy-900 text-white">
      <div className="absolute inset-y-0 right-0 w-1/3 bg-[repeating-linear-gradient(115deg,transparent_0_22px,rgba(255,255,255,0.035)_22px_44px)]" aria-hidden />
      <div className={cx('relative mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4', big ? 'py-6' : 'py-3 sm:py-4')}>
        <div className="flex items-center gap-3">
          <div className={cx('flex items-center justify-center bg-lime-400 text-navy-950', big ? 'h-16 w-16' : 'h-11 w-11')}>
            <ShuttleMark className={big ? 'h-11 w-11' : 'h-8 w-8'} />
          </div>
          <div>
            <div className={cx('font-display font-extrabold uppercase leading-none tracking-wide', big ? 'text-4xl lg:text-5xl' : 'text-xl sm:text-2xl')}>
              {state.settings.tournamentName}
            </div>
            <div className={cx('mt-1 flex flex-wrap items-center gap-x-3 font-semibold uppercase tracking-[0.18em] text-electric-300', big ? 'text-base' : 'text-[11px]')}>
              <span>{state.settings.dateLabel}</span>
              {state.settings.subtitle && (
                <>
                  <span className="text-slate-500">|</span>
                  <span className="text-white">
                    {state.settings.subtitle.split('×').map((part, i) => (
                      <span key={i}>
                        {i > 0 && <span className="text-lime-400">×</span>}
                        {part}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className={cx('ml-auto flex items-center gap-2 uppercase', big ? 'text-base' : 'text-[11px]')}>
          <span className="border border-white/20 px-2 py-1 font-semibold tracking-widest">
            Giai đoạn: <span className="text-lime-400">{currentStageLabel(state)}</span>
          </span>
          <span
            className={cx(
              'px-2 py-1 font-bold tracking-widest',
              phase === 'finished' ? 'bg-gold-400 text-navy-950' : phase === 'setup' ? 'bg-white/10' : 'bg-electric-500',
            )}
          >
            {status}
          </span>
          {live > 0 && (
            <span className="flex items-center gap-1.5 bg-red-600 px-2 py-1 font-bold tracking-widest">
              <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-white" /> {live} live
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
