import { useStore } from '../state/store';
import { Notice, PageTitle, Panel } from '../components/ui';
import { KnockoutBracket } from '../components/KnockoutBracket';
import { ChampionBanner } from '../components/extras';
import { MatchCard } from '../components/MatchCard';
import { champion, groupFinal, groupsOf, runnerUp } from '../logic/tournament';
import { bracketOf, koStagesOf, sourceLabel, STAGE_LABEL } from '../logic/knockout';
import { rulesLabel } from '../logic/scoring';

export function KnockoutScreen() {
  const { state } = useStore();
  const f = state.settings.format;
  const champ = champion(state);
  const runner = runnerUp(state) ?? undefined;
  const gf = groupFinal(state);
  const groups = groupsOf(state);
  const stages = koStagesOf(state.matches);
  const bracket = bracketOf(state);
  const firstRound = bracket.filter((b) => b.stage === bracket[0]?.stage);
  const total = groups.length * f.qualifiersPerGroup;
  const sub = state.fixturesGenerated
    ? `${total} đội vào knock-out (${f.qualifiersPerGroup} đội/bảng). ${STAGE_LABEL[bracket[0]?.stage ?? 'final']}: ${firstRound
        .map((b) => `${sourceLabel(b.a)}–${sourceLabel(b.b)}`)
        .join(', ')}. Knock-out: ${rulesLabel(f.scoring.knockout).toLowerCase()}; chung kết: ${rulesLabel(f.scoring.final).toLowerCase()}. ${
        bracket.some((b) => b.stage === 'third') ? 'Có trận tranh hạng 3.' : 'Không có trận tranh hạng 3.'
      }`
    : 'Nhánh đấu được tạo cùng lịch thi đấu theo thể thức đã chọn.';
  const pending = groups.filter((g) => !gf[g]);
  return (
    <div className="space-y-6">
      <PageTitle title="Vòng knock-out" sub={sub} />
      {champ && <ChampionBanner team={champ} runnerUp={runner} />}
      {state.fixturesGenerated && pending.length > 0 && (
        <Notice>
          Nhánh đấu tự động điền đội khi từng bảng hoàn tất và không còn hòa chưa phân định (chưa xong: {pending.map((g) => `Bảng ${g}`).join(', ')}).
          {f.seeding === 'performance' && ' Xếp cặp theo thành tích chung nên cần tất cả các bảng xong.'}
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
