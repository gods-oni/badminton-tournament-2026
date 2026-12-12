import type { BracketSlot, Match } from '../logic/types';
import { useStore } from '../state/store';
import { slotLabels, timeOf, useRankings, useTeams, seedOf } from '../state/selectors';
import { cx } from './ui';
import { bracketOf, championId, STAGE_LABEL } from '../logic/knockout';

function BracketMatch({ match, dark, final }: { match: Match | undefined; dark?: boolean; final?: boolean }) {
  const { state } = useStore();
  const teams = useTeams();
  const ranks = useRankings();
  if (!match) return null;
  const slots = slotLabels(match.code, state)!;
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
        <span className="font-display text-xs font-bold">{match.code === 'F' ? 'Chung kết' : match.code === 'T3' ? 'Hạng 3' : match.code}</span>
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
              {t ? t.name : /^[A-H]\d+$/.test(r.ph) ? `Hạng ${r.ph}` : r.ph}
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

const BOX_W = 232;
const GAP = 40;

interface Placed {
  code: string;
  col: number;
  y: number;
}

/** Tính vị trí từng trận: cột theo vòng, hàng theo nhánh (trận cha nằm giữa các trận con) */
function layout(bracket: BracketSlot[]): { placed: Placed[]; cols: number; rows: number; edges: [string, string][] } {
  const byCode = new Map(bracket.map((b) => [b.code, b]));
  const children = (b: BracketSlot) =>
    [b.a, b.b].filter((x) => x.kind === 'winner' && byCode.has(x.code)).map((x) => byCode.get((x as { code: string }).code)!);
  const final = bracket.find((b) => b.code === 'F');
  if (!final) return { placed: [], cols: 0, rows: 0, edges: [] };
  const depth = new Map<string, number>();
  const walkDepth = (b: BracketSlot, d: number) => {
    depth.set(b.code, d);
    children(b).forEach((c) => walkDepth(c, d + 1));
  };
  walkDepth(final, 0);
  const maxDepth = Math.max(...depth.values());
  const ys = new Map<string, number>();
  let leaf = 0;
  const edges: [string, string][] = [];
  const walkY = (b: BracketSlot): number => {
    const ch = children(b);
    ch.forEach((c) => edges.push([c.code, b.code]));
    const y = ch.length ? ch.map(walkY).reduce((x, z) => x + z, 0) / ch.length : leaf++;
    ys.set(b.code, y);
    return y;
  };
  walkY(final);
  const placed = [...depth.keys()].map((code) => ({ code, col: maxDepth - depth.get(code)!, y: ys.get(code)! }));
  return { placed, cols: maxDepth + 1, rows: Math.max(1, leaf), edges };
}

export function KnockoutBracket({ dark, rowHeight = 64 }: { dark?: boolean; rowHeight?: number }) {
  const { state } = useStore();
  const teams = useTeams();
  const byCode = new Map(state.matches.map((m) => [m.code, m]));
  const champ = championId(state.matches);
  if (!state.fixturesGenerated) {
    return <div className="p-6 text-sm text-slate-500">Chưa tạo lịch thi đấu.</div>;
  }
  const bracket = bracketOf(state);
  const { placed, cols, rows, edges } = layout(bracket);
  if (!placed.length) {
    return <div className="p-6 text-sm text-slate-500">Giải không có vòng knock-out.</div>;
  }
  const unit = rowHeight * 2;
  const pos = new Map(placed.map((p) => [p.code, p]));
  const x = (col: number) => col * (BOX_W + GAP);
  const cy = (y: number) => y * unit + unit / 2;
  const third = bracket.find((b) => b.stage === 'third');
  const height = rows * unit;
  const width = x(cols) + 200;
  const line = dark ? '#33436b' : '#cbd5e1';
  const titles = Array.from({ length: cols }, (_, c) => {
    const code = placed.find((p) => p.col === c)?.code;
    const st = bracket.find((b) => b.code === code)?.stage;
    return st ? STAGE_LABEL[st] : '';
  });
  const finalPos = pos.get('F')!;
  return (
    <div className="overflow-x-auto pb-2">
      <div style={{ width }} className="px-1">
        <div className="flex" style={{ gap: GAP }}>
          {titles.map((t, i) => (
            <div
              key={i}
              style={{ width: BOX_W }}
              className={cx('shrink-0 pb-2 text-center font-display text-sm font-bold uppercase tracking-widest', dark ? 'text-electric-300' : 'text-navy-700')}
            >
              {t}
            </div>
          ))}
          <div className={cx('w-[200px] shrink-0 pb-2 text-center font-display text-sm font-bold uppercase tracking-widest', dark ? 'text-gold-300' : 'text-gold-500')}>
            Vô địch
          </div>
        </div>
        <div className="relative" style={{ height }}>
          <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden>
            {edges.map(([from, to]) => {
              const a = pos.get(from)!;
              const b = pos.get(to)!;
              const x1 = x(a.col) + BOX_W;
              const x2 = x(b.col);
              const mid = x1 + GAP / 2;
              return (
                <path
                  key={from}
                  d={`M${x1} ${cy(a.y)} H${mid} V${cy(b.y)} H${x2}`}
                  fill="none"
                  stroke={line}
                  strokeWidth={2}
                />
              );
            })}
            <path d={`M${x(finalPos.col) + BOX_W} ${cy(finalPos.y)} H${x(cols)}`} stroke="#f5b82e" strokeWidth={2} />
          </svg>
          {placed.map((p) => (
            <div
              key={p.code}
              className="absolute flex items-center"
              style={{ left: x(p.col), top: cy(p.y) - unit / 2, height: unit }}
            >
              <BracketMatch match={byCode.get(p.code)} dark={dark} final={p.code === 'F'} />
            </div>
          ))}
          <div className="absolute flex items-center" style={{ left: x(cols), top: cy(finalPos.y) - unit / 2, height: unit }}>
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
        {third && (
          <div className="mt-4 flex items-center gap-3" style={{ marginLeft: x(finalPos.col) }}>
            <div>
              <div className={cx('pb-1 font-display text-sm font-bold uppercase tracking-widest', dark ? 'text-electric-300' : 'text-navy-700')}>
                {STAGE_LABEL.third}
              </div>
              <BracketMatch match={byCode.get(third.code)} dark={dark} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
