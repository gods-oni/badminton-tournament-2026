import { useStore } from '../state/store';
import { Button, Empty, Notice, PageTitle, Panel, StatCard } from '../components/ui';
import { MatchCard } from '../components/MatchCard';
import { GroupStandingsTable } from '../components/GroupStandingsTable';
import { ChampionBanner } from '../components/extras';
import { champion, groupsOf, runnerUp } from '../logic/tournament';
import { capacitySummary } from '../logic/schedule';
import { koStagesOf, STAGE_LABEL } from '../logic/knockout';
import { go } from '../state/route';
import { clockLabel } from '../logic/schedule';

export function Overview() {
  const { state } = useStore();
  const ms = state.matches;
  const completed = ms.filter((m) => m.status === 'completed');
  const live = ms.filter((m) => m.status === 'live');
  const upcoming = ms
    .filter((m) => m.status === 'scheduled' || m.status === 'ready')
    .sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999) || a.order - b.order);
  const champ = champion(state);
  const runner = runnerUp(state) ?? undefined;
  const cap = capacitySummary(ms, state.settings);
  const koStages = koStagesOf(ms);
  const groups = groupsOf(state);
  const athletes = state.teams.reduce((n, t) => n + t.players.length, 0);

  return (
    <div className="space-y-6">
      <PageTitle
        title="Tổng quan giải đấu"
        sub="Theo dõi toàn bộ tiến trình: số trận, trận đang diễn ra, bảng xếp hạng và nhánh knock-out."
        action={
          <>
            <Button variant="dark" onClick={() => go('/tran-dau')}>Quản lý trận</Button>
            <Button variant="lime" onClick={() => window.open('/', '_blank')}>Mở màn hình công khai</Button>
          </>
        }
      />

      {champ && <ChampionBanner team={champ} runnerUp={runner} />}

      {!state.fixturesGenerated && (
        <Notice tone="warn">
          Chưa tạo lịch thi đấu. Vào <a className="font-semibold underline" href="#/doi">Đội &amp; VĐV</a> để nhập đội, VĐV và chia bảng (thể thức chỉnh ở mục <a className="font-semibold underline" href="#/the-thuc">Thể thức</a>)
          rồi bấm “Tạo lịch thi đấu”.
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Tổng số đội" value={state.teams.length} tone="navy" />
        <StatCard label="Vận động viên" value={athletes} tone="navy" />
        <StatCard label="Trận vòng bảng" value={ms.filter((m) => m.stage === 'group').length} />
        <StatCard label="Trận knock-out" value={ms.filter((m) => m.stage !== 'group').length} />
        <StatCard label="Đã kết thúc" value={completed.length} hint={`trên ${ms.length} trận`} />
        <StatCard label="Đang diễn ra" value={live.length} tone="live" />
        <StatCard label="Sắp diễn ra" value={upcoming.length} />
      </div>

      {state.fixturesGenerated && !cap.feasible && (
        <Notice tone="warn">
          <strong>Cảnh báo công suất sân:</strong> lịch dự kiến cần {cap.requiredCourtMinutes} phút-sân, trong khi giờ thuê có{' '}
          {cap.availableCourtMinutes} phút-sân.
          {cap.projectedEnd !== null &&
            ` Dự kiến kết thúc lúc ${clockLabel(state.settings.startTime, cap.projectedEnd)}, sau giờ trả sân ${clockLabel(state.settings.startTime, cap.rentalEnd)}.`}{' '}
          <a href="#/lich" className="font-semibold underline">Xem lịch thi đấu</a>
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Panel title="Đang thi đấu" accent="navy">
          {live.length ? (
            <div className="grid gap-3 p-3 md:grid-cols-2">
              {live.map((m) => (
                <MatchCard key={m.id} match={m} big />
              ))}
            </div>
          ) : (
            <Empty>Hiện không có trận nào đang diễn ra.</Empty>
          )}
        </Panel>
        <Panel title="Trận sắp tới" action={<a href="#/lich" className="text-xs font-semibold text-electric-600">Xem lịch</a>}>
          {upcoming.length ? (
            <div className="grid gap-2 p-3 sm:grid-cols-2">
              {upcoming.slice(0, 6).map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
            </div>
          ) : (
            <Empty>Không còn trận sắp tới.</Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {groups.map((g) => (
          <GroupStandingsTable key={g} group={g} compact />
        ))}
      </div>

      <Panel title="Tiến độ knock-out" action={<a href="#/knockout" className="text-xs font-semibold text-electric-600">Xem nhánh đấu</a>}>
        <div className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-3 lg:grid-cols-6">
          <Progress label="Vòng bảng" done={ms.filter((m) => m.stage === 'group' && m.status === 'completed').length} total={ms.filter((m) => m.stage === 'group').length} />
          {koStages.map((st) => {
            const list = ms.filter((m) => m.stage === st);
            return (
              <Progress
                key={st}
                label={STAGE_LABEL[st]}
                done={list.filter((m) => m.status === 'completed').length}
                total={list.length}
              />
            );
          })}
        </div>
      </Panel>
    </div>
  );
}

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="bg-white px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="tabular font-display text-2xl font-bold">
        {done}
        <span className="text-base text-slate-400">/{total}</span>
      </div>
      <div className="mt-1.5 h-1.5 bg-slate-100">
        <div className={pct === 100 ? 'h-full bg-lime-500' : 'h-full bg-electric-500'} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
