import { useState } from 'react';
import { useStore } from '../state/store';
import { useRankings, useTeams } from '../state/selectors';
import { Button, Notice, PageTitle, Panel } from '../components/ui';
import { GroupStandingsTable } from '../components/GroupStandingsTable';
import { MatchCard } from '../components/MatchCard';
import { isGroupComplete } from '../logic/ranking';
import { groupsOf, setManualOrder } from '../logic/tournament';
import { TIEBREAK_LABEL } from '../logic/ranking';
import { rulesLabel } from '../logic/scoring';
import { groupColor } from '../components/ui';
import type { GroupId } from '../logic/types';

function TieResolver({ group }: { group: GroupId }) {
  const { state, run } = useStore();
  const teams = useTeams();
  const ranks = useRankings()[group];
  const tied = ranks.filter((r) => r.unresolvedTie).map((r) => r.teamId);
  const manual = state.manualOrder[group] ?? [];
  const [order, setOrder] = useState<string[]>(tied);
  const complete = isGroupComplete(state.matches, group);
  if (!complete || (!tied.length && !manual.length)) return null;
  if (!tied.length) {
    return (
      <Notice>
        Bảng {group} đang dùng thứ tự do BTC quyết định cho các đội hòa tuyệt đối.{' '}
        <button className="font-semibold underline" onClick={() => run((s) => setManualOrder(s, group, []), 'Đã xóa thứ tự thủ công.')}>
          Xóa thứ tự thủ công
        </button>
      </Notice>
    );
  }
  const move = (i: number, d: number) => {
    const next = [...order];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };
  const list = order.length === tied.length && tied.every((t) => order.includes(t)) ? order : tied;
  return (
    <Notice tone="warn">
      <strong>Bảng {group}: các đội sau vẫn hòa sau mọi tiêu chí.</strong> Sắp xếp thứ tự (trên = hạng cao hơn) rồi xác nhận:
      <ol className="mt-2 space-y-1">
        {list.map((id, i) => (
          <li key={id} className="flex items-center gap-2">
            <span className="tabular w-5 font-bold">{i + 1}.</span>
            <span className="flex-1 font-semibold">{teams.get(id)?.name}</span>
            <Button size="sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Lên">↑</Button>
            <Button size="sm" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Xuống">↓</Button>
          </li>
        ))}
      </ol>
      <Button className="mt-2" size="sm" variant="primary" onClick={() => run((s) => setManualOrder(s, group, list), 'Đã phân định thứ hạng.')}>
        Xác nhận thứ hạng
      </Button>
    </Notice>
  );
}

export function GroupStage() {
  const { state } = useStore();
  const f = state.settings.format;
  const groups = groupsOf(state);
  const rounds = (g: string) =>
    [...new Set(state.matches.filter((m) => m.stage === 'group' && m.group === g).map((m) => m.round))].sort((x, y) => x - y);
  const crit = f.tiebreakers.map((c) => (c === 'h2h' ? 'đối đầu (2 đội) / bảng phụ (≥3 đội)' : TIEBREAK_LABEL[c].toLowerCase()));
  return (
    <div className="space-y-6">
      <PageTitle
        title="Vòng bảng"
        sub={`${f.legs === 2 ? 'Vòng tròn 2 lượt' : 'Vòng tròn một lượt'}, ${groups.length} bảng. ${rulesLabel(f.scoring.group)}. Xếp hạng: ${crit.join(' → ')} → BTC quyết định.`}
      />
      <div className={groups.length > 1 ? 'grid gap-6 lg:grid-cols-2' : 'grid gap-6'}>
        {groups.map((g) => (
          <div key={g} className="space-y-3">
            <GroupStandingsTable group={g} />
            <TieResolver group={g} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-navy-900" /> Vào thẳng vòng sau (chỉ chốt khi bảng đấu xong)</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-slate-200" /> Đánh vòng đầu knock-out (play-in)</span>
        <span>Tr: số trận · T: thắng · B: thua · Ghi/Thủng: điểm ghi/bị ghi · HS: hiệu số</span>
      </div>
      {state.fixturesGenerated && (
        <div className={groups.length > 1 ? 'grid gap-6 lg:grid-cols-2' : 'grid gap-6'}>
          {groups.map((g) => (
            <Panel key={g} title={`Lịch đấu bảng ${g}`} accent={{ color: groupColor(g).main }}>
              {rounds(g).map((r) => (
                <div key={r} className="border-b border-slate-100 p-3 last:border-0">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-widest text-slate-500">Lượt {r}</div>
                  <div className="grid gap-2">
                    {state.matches
                      .filter((m) => m.stage === 'group' && m.group === g && m.round === r)
                      .map((m) => (
                        <MatchCard key={m.id} match={m} />
                      ))}
                  </div>
                </div>
              ))}
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
