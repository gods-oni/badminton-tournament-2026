import { useStore } from '../state/store';
import { Notice, PageTitle, Panel } from '../components/ui';
import { KnockoutBracket } from '../components/KnockoutBracket';
import { ChampionBanner } from '../components/extras';
import { MatchCard } from '../components/MatchCard';
import { champion, groupFinal } from '../logic/tournament';
import { runnerUpId, STAGE_LABEL } from '../logic/knockout';
import type { Stage } from '../logic/types';

export function KnockoutScreen() {
  const { state } = useStore();
  const champ = champion(state);
  const runner = state.teams.find((t) => t.id === runnerUpId(state.matches));
  const gf = groupFinal(state);
  const stages: Stage[] = ['playin', 'qf', 'sf', 'final'];
  return (
    <div className="space-y-6">
      <PageTitle
        title="Vòng knock-out"
        sub="Cả 12 đội đi tiếp. Hạng 1–2 mỗi bảng vào thẳng tứ kết; hạng 3–6 đá play-in chéo bảng (A3–B6, A4–B5, B3–A6, B4–A5). Chạm 21 điểm là thắng. Không có trận tranh hạng 3."
      />
      {champ && <ChampionBanner team={champ} runnerUp={runner} />}
      {(!gf.A || !gf.B) && (
        <Notice>
          Nhánh đấu tự động điền đội khi từng bảng hoàn tất và không còn hòa chưa phân định
          {` (Bảng A: ${gf.A ? 'đã xong' : 'chưa xong'}, Bảng B: ${gf.B ? 'đã xong' : 'chưa xong'}).`}
        </Notice>
      )}
      <Panel title="Sơ đồ nhánh đấu" accent="gold">
        <div className="p-4">
          <KnockoutBracket />
        </div>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        {stages.map((st) => (
          <Panel key={st} title={STAGE_LABEL[st]}>
            <div className="grid gap-2 p-3 sm:grid-cols-2">
              {state.matches
                .filter((m) => m.stage === st)
                .map((m) => (
                  <MatchCard key={m.id} match={m} />
                ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
