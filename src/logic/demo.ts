import { emptyState, generateFixtures, setResult, addPoint, setStatus } from './tournament';
import type { Team, TournamentState } from './types';
import { registerAll } from './minigame';

const DEMO_TEAMS: Omit<Team, 'id'>[] = [
  { name: 'TCV Thunder', players: ['Nguyễn Minh Anh', 'Trần Quốc Bảo'], group: 'A', org: 'Transcosmos' },
  { name: 'Kamioka Falcons', players: ['Tanaka Hiroshi', 'Sato Yuki'], group: 'A', org: 'Kamioka' },
  { name: 'TCV Phoenix', players: ['Lê Thu Hà', 'Phạm Đức Huy'], group: 'A', org: 'Transcosmos' },
  { name: 'Sakura Smash', players: ['Suzuki Kenta', 'Đỗ Ngọc Lan'], group: 'A', org: 'Kamioka' },
  { name: 'TCV Lightning', players: ['Võ Thanh Tùng', 'Bùi Khánh Linh'], group: 'A', org: 'Transcosmos' },
  { name: 'Delta Drive', players: ['Hoàng Gia Khánh', 'Ngô Mỹ Duyên'], group: 'A', org: 'Transcosmos' },
  { name: 'Kamioka Hawks', players: ['Takahashi Ren', 'Watanabe Aoi'], group: 'B', org: 'Kamioka' },
  { name: 'TCV Storm', players: ['Đặng Văn Long', 'Huỳnh Bảo Ngọc'], group: 'B', org: 'Transcosmos' },
  { name: 'Saigon Shuttle', players: ['Phan Hữu Nghĩa', 'Trịnh Thảo Vy'], group: 'B', org: 'Transcosmos' },
  { name: 'Fuji Drop', players: ['Ito Daiki', 'Yamamoto Mei'], group: 'B', org: 'Kamioka' },
  { name: 'TCV Rocket', players: ['Lý Hoàng Nam', 'Dương Kim Chi'], group: 'B', org: 'Transcosmos' },
  { name: 'Hanoi Net', players: ['Cao Tiến Dũng', 'Mai Phương Thảo'], group: 'B', org: 'Transcosmos' },
];

/** RNG có hạt giống để dữ liệu mẫu ổn định */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function groupScore(rng: () => number): [number, number] {
  const r = rng();
  if (r < 0.15) return [19, 18];
  if (r < 0.3) {
    const w = 16 + Math.floor(rng() * 3);
    return [w, w - 2];
  }
  return [15, 5 + Math.floor(rng() * 9)];
}

/** Dữ liệu mẫu: đội có tên, 18/30 trận vòng bảng đã đánh, 2 trận đang diễn ra */
export function demoState(): TournamentState {
  const base = emptyState();
  const teams = DEMO_TEAMS.map((t, i) => ({ ...t, id: `t${i + 1}`, players: [...t.players] as [string, string] }));
  let state: TournamentState = { ...base, teams, minigame: registerAll(teams, []) };
  const gen = generateFixtures(state);
  if (!gen.ok) throw new Error(gen.error);
  state = gen.state;
  const rng = seeded(20261212);
  const groupMs = state.matches
    .filter((m) => m.stage === 'group')
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0) || (a.court ?? 0) - (b.court ?? 0));
  groupMs.slice(0, 18).forEach((m) => {
    const [w, l] = groupScore(rng);
    const aWins = rng() < 0.5;
    const r = setResult(state, m.id, aWins ? w : l, aWins ? l : w);
    if (r.ok) state = r.state;
  });
  // 2 trận đang đánh
  for (const [m, pts] of [
    [groupMs[18], 'AABABBAAABABBAAB'],
    [groupMs[19], 'BBABAABBBAB'],
  ] as const) {
    for (const p of pts) {
      const r = addPoint(state, m.id, p as 'A' | 'B');
      if (r.ok) state = r.state;
    }
  }
  for (const m of groupMs.slice(20, 22)) {
    const r = setStatus(state, m.id, 'ready');
    if (r.ok) state = r.state;
  }
  // Mini-game: vài VĐV đã tham gia
  const keys = state.minigame.map((e) => e.athleteKey);
  state = {
    ...state,
    minigame: state.minigame.map((e) => {
      const i = keys.indexOf(e.athleteKey);
      if (i === 0) return { ...e, participated: true, hit: true, prizeIds: ['pz-medium'] };
      if (i === 3) return { ...e, participated: true, hit: true, prizeIds: ['pz-small'] };
      if (i === 5) return { ...e, participated: true, hit: false };
      if (i === 8) return { ...e, participated: true, hit: true, prizeIds: ['pz-special'] };
      if (i === 13) return { ...e, participated: true, hit: false };
      return e;
    }),
  };
  return state;
}
