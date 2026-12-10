import { useState } from 'react';
import { useStore } from '../state/store';
import { useRankings, useTeams } from '../state/selectors';
import { Button, Notice, PageTitle, Panel } from '../components/ui';
import { GroupStandingsTable } from '../components/GroupStandingsTable';
import { MatchCard } from '../components/MatchCard';
import { isGroupComplete } from '../logic/ranking';
import { setManualOrder } from '../logic/tournament';
import type { GroupId } from '../logic/types';

function TieResolver({ group }: { group: GroupId }) {
  const { state, run } = useStore();
  const teams = useTeams();
  const ranks = useRankings()[group];
  const tied = ranks.filter((r) => r.unresolvedTie).map((r) => r.teamId);
  const manual = state.manualOrder[group];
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
  return (
    <div className="space-y-6">
      <PageTitle
        title="Vòng bảng"
        sub="Vòng tròn một lượt: 6 đội/bảng, 5 trận/đội, 15 trận/bảng. Thắng → đối đầu (2 đội) / bảng phụ (≥3 đội) → hiệu số → tổng điểm → BTC quyết định."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {(['A', 'B'] as const).map((g) => (
          <div key={g} className="space-y-3">
            <GroupStandingsTable group={g} />
            <TieResolver group={g} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-navy-900" /> Hạng 1–2: vào thẳng tứ kết (chỉ chốt khi bảng đấu xong)</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-slate-200" /> Hạng 3–6: đá play-in</span>
        <span>Tr: số trận · T: thắng · B: thua · HS: hiệu số</span>
      </div>
      {state.fixturesGenerated && (
        <div className="grid gap-6 lg:grid-cols-2">
          {(['A', 'B'] as const).map((g) => (
            <Panel key={g} title={`Lịch đấu bảng ${g}`} accent={g === 'A' ? 'a' : 'b'}>
              {[1, 2, 3, 4, 5].map((r) => (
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
