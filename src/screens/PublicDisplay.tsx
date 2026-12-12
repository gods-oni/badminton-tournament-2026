import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { useRoute, go, isManagePath } from '../state/route';
import { TournamentHeader } from '../components/TournamentHeader';
import { MatchCard } from '../components/MatchCard';
import { GroupStandingsTable } from '../components/GroupStandingsTable';
import { KnockoutBracket } from '../components/KnockoutBracket';
import { ChampionBanner, PrizeCard, TargetMark } from '../components/extras';
import { champion, groupsOf, hasKnockout, runnerUp } from '../logic/tournament';
import { athletesOf, remainingOf } from '../logic/minigame';
import { useMinigameStats } from './Minigame';
import { cx } from '../components/ui';
import { SyncBadge } from '../components/Account';

type PanelKey = 'live' | 'standings' | 'bracket' | 'results' | 'mg';
const ALL_PANELS: { key: PanelKey; label: string }[] = [
  { key: 'live', label: 'Trực tiếp' },
  { key: 'standings', label: 'Bảng xếp hạng' },
  { key: 'bracket', label: 'Nhánh đấu' },
  { key: 'results', label: 'Kết quả' },
  { key: 'mg', label: 'Lucky Gift' },
];
const ROTATE_MS = 20000;

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-3 font-display text-3xl font-bold uppercase tracking-wider text-white">
      <span className="h-7 w-1.5 bg-lime-400" />
      {children}
    </h2>
  );
}

function LivePanel() {
  const { state } = useStore();
  const live = state.matches.filter((m) => m.status === 'live');
  const upcoming = state.matches
    .filter((m) => m.status === 'ready' || m.status === 'scheduled')
    .sort((a, b) => (a.start ?? 9999) - (b.start ?? 9999) || a.order - b.order)
    .slice(0, 6);
  return (
    <div className="grid h-full gap-8 xl:grid-cols-[1.4fr_1fr]">
      <div>
        <Title>Đang thi đấu</Title>
        {live.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {live.map((m) => (
              <MatchCard key={m.id} match={m} dark big />
            ))}
          </div>
        ) : (
          <div className="border border-dashed border-navy-600 p-10 text-center text-2xl text-slate-400">Chưa có trận đang diễn ra</div>
        )}
      </div>
      <div>
        <Title>Trận tiếp theo</Title>
        <div className="grid gap-3">
          {upcoming.map((m) => (
            <MatchCard key={m.id} match={m} dark />
          ))}
          {!upcoming.length && <div className="text-xl text-slate-400">Không còn trận nào.</div>}
        </div>
      </div>
    </div>
  );
}

function ResultsPanel() {
  const { state } = useStore();
  const done = state.matches
    .filter((m) => m.status === 'completed')
    .sort((a, b) => (b.start ?? 0) - (a.start ?? 0) || b.order - a.order)
    .slice(0, 12);
  return (
    <div>
      <Title>Kết quả mới nhất</Title>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {done.map((m) => (
          <MatchCard key={m.id} match={m} dark />
        ))}
      </div>
      {!done.length && <div className="text-xl text-slate-400">Chưa có kết quả.</div>}
    </div>
  );
}

function MinigamePanel() {
  const { state } = useStore();
  const stats = useMinigameStats();
  const athletes = new Map(athletesOf(state.teams).map((a) => [a.key, a]));
  const winners = state.minigame.filter((e) => e.prizeIds.length).slice(-8).reverse();
  return (
    <div className="grid gap-8 xl:grid-cols-[1fr_1fr]">
      <div>
        <div className="relative mb-6 overflow-hidden border-2 border-lime-400 bg-navy-900 p-6">
          <TargetMark className="absolute -right-8 -top-8 h-48 w-48 text-lime-400/15" />
          <div className="relative font-display text-5xl font-extrabold uppercase text-lime-400">Lucky Gift Challenge</div>
          <div className="relative mt-1 text-xl text-slate-300">Đánh cầu trúng mục tiêu – nhận quà ngẫu nhiên</div>
          <div className="relative mt-6 grid grid-cols-4 gap-4 text-center">
            {[
              ['Tham gia', `${stats.participated}/${stats.total}`],
              ['Trúng đích', stats.hits],
              ['Đã trao', stats.awarded],
              ['Còn lại', stats.remaining],
            ].map(([l, v]) => (
              <div key={l as string}>
                <div className="tabular font-display text-5xl font-bold text-white">{v}</div>
                <div className="text-sm font-semibold uppercase tracking-widest text-slate-400">{l}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {state.prizes.map((p) => (
            <PrizeCard key={p.id} prize={p} remaining={remainingOf(p, state.minigame)} dark />
          ))}
        </div>
      </div>
      <div>
        <Title>Người may mắn</Title>
        <div className="grid gap-2">
          {winners.map((e) => {
            const a = athletes.get(e.athleteKey);
            const prize = state.prizes.find((p) => p.id === e.prizeIds[e.prizeIds.length - 1]);
            return (
              <div key={e.athleteKey} className={cx('flex items-center gap-4 border-l-4 bg-navy-900 px-4 py-3', prize?.tier === 'special' ? 'border-gold-400' : 'border-lime-400')}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-2xl font-semibold text-white">{a?.name}</div>
                  <div className="text-sm text-slate-400">{a?.teamName}</div>
                </div>
                <div className={cx('font-display text-2xl font-bold uppercase', prize?.tier === 'special' ? 'text-gold-300' : 'text-lime-300')}>
                  {prize?.name}
                </div>
              </div>
            );
          })}
          {!winners.length && <div className="text-xl text-slate-400">Chưa có phần quà nào được trao.</div>}
        </div>
      </div>
    </div>
  );
}

export function PublicDisplay() {
  const { state, loaded } = useStore();
  const PANELS = ALL_PANELS.filter(
    (p) => (p.key !== 'mg' || state.settings.format.minigameEnabled) && (p.key !== 'bracket' || hasKnockout(state)),
  );
  const route = useRoute();
  const fixed = route.query.get('p') as PanelKey | null;
  const [idx, setIdx] = useState(() => Math.max(0, PANELS.findIndex((p) => p.key === fixed)));
  const [auto, setAuto] = useState(!fixed);
  const champ = champion(state);
  const runner = runnerUp(state) ?? undefined;

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % PANELS.length), ROTATE_MS);
    return () => clearInterval(t);
  }, [auto, PANELS.length]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setIdx((i) => (i + 1) % PANELS.length);
      if (e.key === 'ArrowLeft') setIdx((i) => (i - 1 + PANELS.length) % PANELS.length);
      if (e.key === ' ') setAuto((a) => !a);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [PANELS.length]);

  const panel = PANELS[idx % PANELS.length].key;
  if (!loaded) {
    return <div className="flex min-h-screen items-center justify-center bg-navy-950 text-2xl text-slate-400">Đang tải dữ liệu giải…</div>;
  }
  return (
    <div className="flex min-h-screen flex-col bg-navy-950 text-white">
      <TournamentHeader big />
      <div className="flex items-center gap-1 border-b border-navy-800 bg-navy-900 px-4">
        {PANELS.map((p, i) => (
          <button
            key={p.key}
            onClick={() => setIdx(i)}
            className={cx(
              'border-b-4 px-4 py-2.5 font-display text-lg font-bold uppercase tracking-wider transition-colors',
              i === idx % PANELS.length ? 'border-lime-400 text-white' : 'border-transparent text-slate-500 hover:text-slate-200',
            )}
          >
            {p.label}
          </button>
        ))}
        <span className="ml-auto">
          <SyncBadge />
        </span>
        <button
          onClick={() => setAuto((a) => !a)}
          className=" px-3 py-2 text-xs font-semibold uppercase tracking-widest text-slate-500 hover:text-white"
        >
          {auto ? 'Tự chuyển: bật' : 'Tự chuyển: tắt'}
        </button>
        {isManagePath() && (
          <button onClick={() => go('/')} className="px-3 py-2 text-xs font-semibold uppercase tracking-widest text-slate-600 hover:text-white">
            Thoát
          </button>
        )}
      </div>
      <main className="flex-1 p-6 xl:p-8">
        {panel === 'live' && <LivePanel />}
        {panel === 'standings' && (
          <div>
            <Title>Bảng xếp hạng vòng bảng</Title>
            <div className="grid gap-6 xl:grid-cols-2 [&_table]:text-lg">
              {groupsOf(state).map((g) => (
                <GroupStandingsTable key={g} group={g} dark compact={groupsOf(state).length > 2} />
              ))}
            </div>
          </div>
        )}
        {panel === 'bracket' && (
          <div className="space-y-6">
            {champ && <ChampionBanner team={champ} runnerUp={runner} big />}
            <Title>Nhánh đấu knock-out</Title>
            <KnockoutBracket dark rowHeight={72} />
          </div>
        )}
        {panel === 'results' && <ResultsPanel />}
        {panel === 'mg' && <MinigamePanel />}
      </main>
      {auto && (
        <div className="h-1 bg-navy-800">
          <div key={idx} className="h-full bg-lime-400" style={{ animation: `grow ${ROTATE_MS}ms linear` }} />
        </div>
      )}
      <style>{'@keyframes grow{from{width:0}to{width:100%}}'}</style>
    </div>
  );
}
