import type { Match } from '../logic/types';
import { useStore } from '../state/store';
import { slotLabels, timeOf, useRankings, useTeams, seedOf } from '../state/selectors';
import { cx } from './ui';
import { championId } from '../logic/knockout';

function BracketMatch({ match, dark, final }: { match: Match | undefined; dark?: boolean; final?: boolean }) {
  const { state } = useStore();
  const teams = useTeams();
  const ranks = useRankings();
  if (!match) return null;
  const slots = slotLabels(match.code)!;
  const done = match.status === 'completed';
  const live = match.status === 'live';
  const showScore = done || live || match.scoreA + match.scoreB > 0;
  const rows = [
    { id: match.teamA, score: match.scoreA, side: 'A' as const, ph: slots[0] },
    { id: match.teamB, score: match.scoreB, side: 'B' as const, ph: slots[1] },
  ];
  const time = timeOf(match, state);
  return (
    <div
      className={cx(
        'w-[232px] border',
        dark ? 'border-navy-600 bg-navy-900' : 'border-slate-300 bg-white',
        live && 'border-red-500',
        final && (dark ? 'border-gold-400 ring-1 ring-gold-400/60' : 'border-gold-400 ring-2 ring-gold-300'),
      )}
    >
      <div
        className={cx(
          'flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider',
          final ? 'bg-gold-400 text-navy-950' : dark ? 'bg-navy-800 text-slate-300' : 'bg-navy-900 text-slate-200',
        )}
      >
        <span className="font-display text-xs font-bold">{match.code === 'F' ? 'Chung kết' : match.code}</span>
        <span className="tabular flex items-center gap-1.5">
          {live && <span className="bg-red-600 px-1 text-white">LIVE</span>}
          {time && <span>{time}</span>}
          {match.court && <span>· S{match.court}</span>}
        </span>
      </div>
      {rows.map((r) => {
        const t = r.id ? teams.get(r.id) : undefined;
        const win = done && match.winner === r.side;
        const lose = done && match.winner !== r.side;
        return (
          <div
            key={r.side}
            className={cx(
              'flex items-center gap-2 border-t px-2 py-1.5 text-sm',
              dark ? 'border-navy-700' : 'border-slate-100',
              win && (dark ? 'bg-lime-400/10' : 'bg-gold-300/30'),
            )}
          >
            <span
              className={cx(
                'tabular w-7 shrink-0 text-center font-display text-[11px] font-bold',
                t ? (dark ? 'bg-white/10 text-slate-200' : 'bg-slate-100 text-slate-600') : 'text-slate-400',
              )}
            >
              {t ? seedOf(r.id, ranks) : ''}
            </span>
            <span
              className={cx(
                'min-w-0 flex-1 truncate',
                !t && 'italic text-slate-400',
                win && 'font-bold',
                lose && 'opacity-50',
              )}
            >
              {t ? t.name : r.ph === 'A1' || /^[AB]\d$/.test(r.ph) ? `Hạng ${r.ph}` : r.ph}
            </span>
            {showScore && t && (
              <span className={cx('tabular font-display text-lg font-bold', lose && 'opacity-50', win && dark && 'text-lime-300')}>
                {r.score}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

const COLS: { title: string; codes: string[]; span: number }[] = [
  { title: 'Play-in', codes: ['P4', 'P1', 'P2', 'P3'], span: 2 },
  { title: 'Tứ kết', codes: ['QF1', 'QF2', 'QF3', 'QF4'], span: 2 },
  { title: 'Bán kết', codes: ['SF1', 'SF2'], span: 4 },
  { title: 'Chung kết', codes: ['F'], span: 8 },
];

export function KnockoutBracket({ dark, rowHeight = 64 }: { dark?: boolean; rowHeight?: number }) {
  const { state } = useStore();
  const teams = useTeams();
  const byCode = new Map(state.matches.map((m) => [m.code, m]));
  const champ = championId(state.matches);
  const line = dark ? 'bg-navy-600' : 'bg-slate-300';
  if (!state.fixturesGenerated) {
    return <div className="p-6 text-sm text-slate-500">Chưa tạo lịch thi đấu.</div>;
  }
  return (
    <div className="overflow-x-auto pb-2">
      <div className="inline-grid min-w-max grid-cols-[repeat(5,auto)] gap-x-10 px-1">
        {COLS.map((c) => (
          <div
            key={c.title}
            className={cx(
              'pb-2 text-center font-display text-sm font-bold uppercase tracking-widest',
              dark ? 'text-electric-300' : 'text-navy-700',
            )}
          >
            {c.title}
          </div>
        ))}
        <div className={cx('pb-2 text-center font-display text-sm font-bold uppercase tracking-widest', dark ? 'text-gold-300' : 'text-gold-500')}>
          Vô địch
        </div>
        {COLS.map((c, ci) => (
          <div key={c.title} className="grid" style={{ gridTemplateRows: `repeat(8, ${rowHeight}px)` }}>
            {c.codes.map((code) => (
              <div key={code} className="relative flex items-center" style={{ gridRow: `span ${c.span}` }}>
                {ci > 0 && <span className={cx('absolute -left-5 top-1/2 h-0.5 w-5', line)} />}
                {ci < COLS.length && <span className={cx('absolute -right-5 top-1/2 h-0.5 w-5', line, ci === COLS.length - 1 && 'bg-gold-400')} />}
                {ci >= 2 && <span className={cx('absolute -left-5 top-1/4 h-1/2 w-0.5', line)} />}
                <BracketMatch match={byCode.get(code)} dark={dark} final={code === 'F'} />
              </div>
            ))}
          </div>
        ))}
        <div className="flex items-center" style={{ height: rowHeight * 8 }}>
          <div
            className={cx(
              'w-[200px] border-2 px-3 py-4 text-center',
              champ ? 'border-gold-400 bg-gold-400 text-navy-950' : dark ? 'border-dashed border-navy-600 text-slate-400' : 'border-dashed border-slate-300 text-slate-400',
            )}
          >
            <div className="text-[10px] font-bold uppercase tracking-[0.2em]">Nhà vô địch</div>
            <div className="mt-1 font-display text-2xl font-extrabold uppercase leading-tight">
              {champ ? teams.get(champ)?.name : 'Chưa xác định'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
