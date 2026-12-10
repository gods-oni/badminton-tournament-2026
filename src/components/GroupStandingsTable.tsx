import type { GroupId } from '../logic/types';
import { useTeams, useRankings } from '../state/selectors';
import { useStore } from '../state/store';
import { isGroupComplete } from '../logic/ranking';
import { cx } from './ui';

export function GroupStandingsTable({ group, dark, compact }: { group: GroupId; dark?: boolean; compact?: boolean }) {
  const { state } = useStore();
  const teams = useTeams();
  const ranks = useRankings()[group];
  const complete = isGroupComplete(state.matches, group);
  const isA = group === 'A';
  return (
    <div className={cx('overflow-hidden border', dark ? 'border-navy-700 bg-navy-900 text-white' : 'border-slate-200 bg-white')}>
      <div
        className={cx(
          'flex items-center justify-between px-4 py-2.5 text-white',
          isA ? 'bg-group-a' : 'bg-group-b',
        )}
      >
        <h3 className="font-display text-xl font-bold uppercase tracking-wider">Bảng {group}</h3>
        <span className="text-[11px] font-semibold uppercase tracking-widest opacity-90">
          {complete ? 'Đã hoàn tất' : 'Đang thi đấu'}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="tabular w-full min-w-[560px] text-sm">
          <thead>
            <tr
              className={cx(
                'text-[11px] uppercase tracking-wider',
                dark ? 'bg-navy-800 text-slate-300' : isA ? 'bg-group-a-soft text-navy-700' : 'bg-group-b-soft text-navy-700',
              )}
            >
              <th className="w-10 px-2 py-2 text-center">#</th>
              <th className="px-2 py-2 text-left">Đội</th>
              <th className="px-1.5 py-2 text-center" title="Số trận">Tr</th>
              <th className="px-1.5 py-2 text-center" title="Thắng">T</th>
              <th className="px-1.5 py-2 text-center" title="Thua">B</th>
              {!compact && <th className="px-1.5 py-2 text-center" title="Điểm ghi được">Ghi</th>}
              {!compact && <th className="px-1.5 py-2 text-center" title="Điểm bị ghi">Thủng</th>}
              <th className="px-1.5 py-2 text-center" title="Hiệu số">HS</th>
              <th className="px-2 py-2 text-left">Vào vòng</th>
            </tr>
          </thead>
          <tbody>
            {ranks.map((r, i) => {
              const t = teams.get(r.teamId);
              const bye = r.qualification === 'bye';
              // Chỉ khẳng định vòng đi tiếp khi bảng đã đấu xong; trước đó là dự kiến (khi đội đã có trận)
              const final = complete && !r.unresolvedTie;
              const projected = !final && r.played > 0;
              const hl = final && bye;
              return (
                <tr
                  key={r.teamId}
                  className={cx(
                    'border-t',
                    dark ? 'border-navy-700' : 'border-slate-100',
                    hl && (dark ? 'bg-white/[0.04]' : isA ? 'bg-group-a-soft/50' : 'bg-group-b-soft/50'),
                    i === 2 && (dark ? 'border-t-navy-600' : 'border-t-slate-300'),
                  )}
                >
                  <td className="px-2 py-2 text-center">
                    <span
                      className={cx(
                        'inline-flex h-6 w-6 items-center justify-center font-display text-sm font-bold',
                        hl ? (isA ? 'bg-group-a text-white' : 'bg-group-b text-white') : dark ? 'bg-navy-700 text-slate-200' : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      {r.rank}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <div className="font-semibold">{t?.name}</div>
                    {!compact && (
                      <div className={cx('text-xs', dark ? 'text-slate-400' : 'text-slate-500')}>
                        {t?.players.map((p) => p || '—').join(' / ')}
                      </div>
                    )}
                  </td>
                  <td className="px-1.5 text-center">{r.played}</td>
                  <td className="px-1.5 text-center font-bold">{r.wins}</td>
                  <td className="px-1.5 text-center">{r.losses}</td>
                  {!compact && <td className="px-1.5 text-center">{r.pointsFor}</td>}
                  {!compact && <td className="px-1.5 text-center">{r.pointsAgainst}</td>}
                  <td className={cx('px-1.5 text-center font-semibold', r.diff > 0 && 'text-emerald-600', r.diff < 0 && 'text-red-600', dark && r.diff > 0 && 'text-lime-300', dark && r.diff < 0 && 'text-red-400')}>
                    {r.diff > 0 ? `+${r.diff}` : r.diff}
                  </td>
                  <td className="px-2 py-2">
                    {final ? (
                      <span
                        className={cx(
                          'whitespace-nowrap px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                          bye
                            ? dark
                              ? 'bg-lime-400 text-navy-950'
                              : 'bg-navy-900 text-lime-400'
                            : dark
                              ? 'bg-white/10 text-slate-200'
                              : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        {bye ? 'Tứ kết' : 'Play-in'}
                      </span>
                    ) : projected ? (
                      <span
                        className={cx('whitespace-nowrap text-[11px] italic', dark ? 'text-slate-400' : 'text-slate-500')}
                        title="Tạm tính theo thứ hạng hiện tại, chưa chính thức"
                      >
                        Dự kiến: {bye ? 'Tứ kết' : 'Play-in'}
                      </span>
                    ) : (
                      <span className={dark ? 'text-slate-500' : 'text-slate-400'}>—</span>
                    )}
                    {complete && r.unresolvedTie && (
                      <span className="ml-1 whitespace-nowrap bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                        Hòa – BTC quyết
                      </span>
                    )}
                    {!compact && r.tiebreak && r.tiebreak !== 'Số trận thắng' && (
                      <span className={cx('ml-1 text-[10px]', dark ? 'text-slate-400' : 'text-slate-500')}>
                        ({r.tiebreak})
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
