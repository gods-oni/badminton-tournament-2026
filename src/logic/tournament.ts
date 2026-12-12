import * as scoring from './scoring';
import { rankGroup, isGroupComplete, groupMatches, DEFAULT_TIEBREAKERS, type RankedTeam } from './ranking';
import {
  bracketOf,
  generateBracket,
  progressBracket,
  championId,
  GROUP_LETTERS,
  STAGE_LABEL,
  STAGE_ORDER,
} from './knockout';
import { autoSchedule } from './schedule';
import * as mg from './minigame';
import type {
  FormatConfig,
  GroupId,
  Match,
  MatchStatus,
  Prize,
  ScoreRules,
  Settings,
  Side,
  Team,
  TournamentState,
} from './types';

export type OpResult = { ok: true; state: TournamentState; info?: string } | { ok: false; error: string };

const ok = (state: TournamentState, info?: string): OpResult => ({ ok: true, state, info });
const fail = (error: string): OpResult => ({ ok: false, error });

export const MAX_GROUPS = GROUP_LETTERS.length;
export const MAX_TEAMS = 64;

export function randomToken(len = 8): string {
  const bytes = new Uint8Array(len);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}

export function defaultFormat(): FormatConfig {
  return {
    groupCount: 2,
    playersPerTeam: 2,
    legs: 1,
    qualifiersPerGroup: 6,
    seeding: 'interleave',
    thirdPlace: false,
    tiebreakers: [...DEFAULT_TIEBREAKERS],
    scoring: {
      group: { ...scoring.GROUP_RULES },
      knockout: { ...scoring.KNOCKOUT_RULES },
      final: { ...scoring.KNOCKOUT_RULES },
    },
    minigameEnabled: true,
  };
}

export function defaultSettings(): Settings {
  return {
    tournamentName: 'TRANSCOSMOS BADMINTON CHAMPIONSHIP 2026',
    dateLabel: '12 THÁNG 12, 2026',
    startTime: '08:00',
    groupMatchMinutes: 15,
    koMatchMinutes: 20,
    transitionMinutes: 5,
    minRestMinutes: 10,
    courtWindows: [
      { from: 0, to: 120, courts: 4 },
      { from: 120, to: 240, courts: 2 },
    ],
    breaks: [{ id: 'mg1', label: 'Lucky Gift Challenge', start: 60, duration: 20, court: 4 }],
    allowMultiplePrizes: false,
    subtitle: 'Transcosmos × Kamioka',
    organizations: ['Transcosmos', 'Kamioka'],
    format: defaultFormat(),
  };
}

export function defaultPrizes(): Prize[] {
  return [
    { id: 'pz-small', name: 'Quà nhỏ', tier: 'small', quantity: 8 },
    { id: 'pz-medium', name: 'Quà vừa', tier: 'medium', quantity: 4 },
    { id: 'pz-special', name: 'Quà đặc biệt', tier: 'special', quantity: 2 },
    { id: 'pz-lucky', name: 'Quà may mắn', tier: 'lucky', quantity: 2 },
  ];
}

export function groupsOf(state: { settings: Settings }): GroupId[] {
  return GROUP_LETTERS.slice(0, Math.max(1, Math.min(MAX_GROUPS, state.settings.format.groupCount)));
}

/** Chia đều đội vào các bảng theo thứ tự (1→A, 2→B…), kiểu rắn để bảng cân bằng hạt giống */
export function distributeGroups(count: number, groups: GroupId[]): GroupId[] {
  const out: GroupId[] = [];
  const g = groups.length;
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / g);
    const col = i % g;
    out.push(groups[row % 2 ? g - 1 - col : col]);
  }
  return out;
}

export function blankTeams(count = 12, groups: GroupId[] = ['A', 'B'], playersPerTeam = 2): Team[] {
  // Mặc định giữ cách chia cũ: 6 đội đầu bảng A, 6 đội sau bảng B
  const per = Math.ceil(count / groups.length);
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Đội ${i + 1}`,
    players: Array.from({ length: playersPerTeam }, () => ''),
    group: groups[Math.min(groups.length - 1, Math.floor(i / per))],
    org: '',
  }));
}

export function emptyState(): TournamentState {
  const teams = blankTeams();
  return {
    version: 1,
    teams,
    matches: [],
    prizes: defaultPrizes(),
    minigame: mg.registerAll(teams, []),
    settings: defaultSettings(),
    manualOrder: {},
    fixturesGenerated: false,
  };
}

/** Giải trống nhưng giữ nguyên thông tin & thể thức hiện tại */
export function blankFromSettings(settings: Settings, teamCount = 12): TournamentState {
  const groups = GROUP_LETTERS.slice(0, settings.format.groupCount);
  const teams = blankTeams(Math.max(2, teamCount), groups, settings.format.playersPerTeam);
  return { ...emptyState(), teams, minigame: mg.registerAll(teams, []), settings };
}

/**
 * Bổ sung các trường mới cho dữ liệu cũ (trước khi có cấu hình thể thức).
 * Dữ liệu cũ không có `bracket` ⇒ tiếp tục dùng sơ đồ cố định 12/12.
 */
export function normalizeState(s: TournamentState): TournamentState {
  const d = defaultSettings();
  const raw = (s.settings ?? {}) as Partial<Settings>;
  const f = (raw.format ?? {}) as Partial<FormatConfig>;
  const format: FormatConfig = {
    ...d.format,
    ...f,
    scoring: {
      group: { ...d.format.scoring.group, ...f.scoring?.group },
      knockout: { ...d.format.scoring.knockout, ...f.scoring?.knockout },
      final: { ...d.format.scoring.final, ...f.scoring?.final },
    },
    tiebreakers: f.tiebreakers?.length ? f.tiebreakers : d.format.tiebreakers,
  };
  const settings: Settings = {
    ...d,
    ...raw,
    subtitle: raw.subtitle ?? d.subtitle,
    organizations: raw.organizations ?? d.organizations,
    format,
  };
  return { ...s, settings, manualOrder: s.manualOrder ?? {} };
}

// ---------- Đội & VĐV ----------

export function validateTeams(teams: Team[], format: FormatConfig = defaultFormat()): string[] {
  const errors: string[] = [];
  const groups = GROUP_LETTERS.slice(0, format.groupCount);
  if (teams.length < 2) errors.push('Cần ít nhất 2 đội.');
  if (teams.length > MAX_TEAMS) errors.push(`Tối đa ${MAX_TEAMS} đội.`);
  for (const t of teams) {
    if (!groups.includes(t.group)) errors.push(`Đội "${t.name || t.id}" chưa được xếp vào bảng hợp lệ.`);
  }
  for (const g of groups) {
    const n = teams.filter((t) => t.group === g).length;
    if (n < 2) errors.push(`Bảng ${g} cần ít nhất 2 đội (hiện có ${n}).`);
    else if (format.qualifiersPerGroup > n)
      errors.push(`Bảng ${g} chỉ có ${n} đội, không đủ ${format.qualifiersPerGroup} suất đi tiếp.`);
  }
  if (groups.length > 1 && format.qualifiersPerGroup < 1) errors.push('Có nhiều bảng thì mỗi bảng cần ít nhất 1 đội đi tiếp.');
  const need = teams.length * format.playersPerTeam;
  const athletes = teams.flatMap((t) => t.players.slice(0, format.playersPerTeam).map((p) => p.trim())).filter(Boolean);
  if (athletes.length !== need) errors.push(`Cần đủ ${need} VĐV (đã nhập ${athletes.length}).`);
  teams.forEach((t) => {
    if (!t.name.trim()) errors.push(`Có đội chưa đặt tên.`);
  });
  const names = teams.map((t) => t.name.trim().toLowerCase()).filter(Boolean);
  if (new Set(names).size !== names.length) errors.push('Tên đội bị trùng.');
  return [...new Set(errors)];
}

export function hasStarted(state: TournamentState): boolean {
  return state.matches.some(
    (m) => m.scoreA > 0 || m.scoreB > 0 || m.status === 'live' || m.status === 'completed',
  );
}

function withTeams(state: TournamentState, teams: Team[], structural: boolean, info?: string): OpResult {
  const fixturesInvalid = structural && state.fixturesGenerated;
  return ok(
    {
      ...state,
      teams,
      minigame: mg.registerAll(teams, state.minigame),
      ...(fixturesInvalid ? { matches: [], fixturesGenerated: false, bracket: undefined } : {}),
    },
    fixturesInvalid ? 'Đã thay đổi đội/bảng – cần tạo lại lịch thi đấu.' : info,
  );
}

export function updateTeam(state: TournamentState, team: Team): OpResult {
  const prev = state.teams.find((t) => t.id === team.id);
  if (!prev) return fail('Không tìm thấy đội.');
  if (prev.group !== team.group && hasStarted(state)) return fail('Giải đã bắt đầu, không thể đổi bảng.');
  const teams = state.teams.map((t) => (t.id === team.id ? team : t));
  return withTeams(state, teams, prev.group !== team.group);
}

export function addTeam(state: TournamentState): OpResult {
  if (hasStarted(state)) return fail('Giải đã bắt đầu, không thể thêm đội.');
  if (state.teams.length >= MAX_TEAMS) return fail(`Tối đa ${MAX_TEAMS} đội.`);
  const groups = groupsOf(state);
  const counts = groups.map((g) => state.teams.filter((t) => t.group === g).length);
  const group = groups[counts.indexOf(Math.min(...counts))];
  let n = state.teams.length + 1;
  while (state.teams.some((t) => t.id === `t${n}`)) n++;
  const team: Team = {
    id: `t${n}`,
    name: `Đội ${state.teams.length + 1}`,
    players: Array.from({ length: state.settings.format.playersPerTeam }, () => ''),
    group,
    org: '',
  };
  return withTeams(state, [...state.teams, team], true);
}

export function removeTeam(state: TournamentState, id: string): OpResult {
  if (hasStarted(state)) return fail('Giải đã bắt đầu, không thể xóa đội.');
  if (state.teams.length <= 2) return fail('Cần ít nhất 2 đội.');
  return withTeams(
    { ...state, minigame: state.minigame.filter((e) => !e.athleteKey.startsWith(`${id}:`)) },
    state.teams.filter((t) => t.id !== id),
    true,
  );
}

/** Chia lại toàn bộ đội vào các bảng (theo thứ tự danh sách, kiểu rắn) */
export function redistributeTeams(state: TournamentState): OpResult {
  if (hasStarted(state)) return fail('Giải đã bắt đầu, không thể chia lại bảng.');
  const gs = distributeGroups(state.teams.length, groupsOf(state));
  return withTeams(state, state.teams.map((t, i) => ({ ...t, group: gs[i] })), true, 'Đã chia lại bảng.');
}

// ---------- Thể thức ----------

function rulesError(r: ScoreRules, label: string): string | null {
  if (!Number.isInteger(r.target) || r.target < 1 || r.target > 99) return `${label}: điểm thắng phải từ 1 đến 99.`;
  if (r.winBy2 && (!Number.isInteger(r.cap) || r.cap < r.target || r.cap > 99))
    return `${label}: điểm tối đa phải từ ${r.target} đến 99.`;
  return null;
}

function normRules(r: ScoreRules): ScoreRules {
  return r.winBy2 ? { target: r.target, cap: r.cap, winBy2: true } : { target: r.target, cap: r.target, winBy2: false };
}

/** Luật điểm áp dụng cho một vòng */
export function rulesForStage(format: FormatConfig, stage: Match['stage']): ScoreRules {
  if (stage === 'group') return normRules(format.scoring.group);
  if (stage === 'final') return normRules(format.scoring.final);
  return normRules(format.scoring.knockout);
}

const STRUCTURAL: (keyof FormatConfig)[] = ['groupCount', 'legs', 'qualifiersPerGroup', 'seeding', 'thirdPlace'];

export function updateFormat(state: TournamentState, patch: Partial<FormatConfig>): OpResult {
  const prev = state.settings.format;
  const next: FormatConfig = { ...prev, ...patch };
  if (!Number.isInteger(next.groupCount) || next.groupCount < 1 || next.groupCount > MAX_GROUPS)
    return fail(`Số bảng phải từ 1 đến ${MAX_GROUPS}.`);
  if (!Number.isInteger(next.qualifiersPerGroup) || next.qualifiersPerGroup < 0)
    return fail('Số đội đi tiếp không hợp lệ.');
  if (next.groupCount > 1 && next.qualifiersPerGroup < 1)
    return fail('Có nhiều bảng thì mỗi bảng cần ít nhất 1 đội đi tiếp.');
  if (next.groupCount * next.qualifiersPerGroup > 64) return fail('Tối đa 64 đội vào vòng knock-out.');
  if (!next.tiebreakers.length) return fail('Cần ít nhất một tiêu chí xếp hạng.');
  for (const [k, label] of [
    ['group', 'Vòng bảng'],
    ['knockout', 'Knock-out'],
    ['final', 'Chung kết'],
  ] as const) {
    const e = rulesError(next.scoring[k], label);
    if (e) return fail(e);
  }
  const structural = STRUCTURAL.some((k) => prev[k] !== next[k]);
  const playersChanged = prev.playersPerTeam !== next.playersPerTeam;
  if ((structural || playersChanged) && hasStarted(state))
    return fail('Giải đã có kết quả: không thể đổi số bảng, số lượt, số đội đi tiếp, cách xếp hạt giống hay số VĐV mỗi đội.');

  let s: TournamentState = { ...state, settings: { ...state.settings, format: next } };
  let info: string | undefined;
  if (playersChanged) {
    const teams = s.teams.map((t) => ({
      ...t,
      players: Array.from({ length: next.playersPerTeam }, (_, i) => t.players[i] ?? ''),
    }));
    s = { ...s, teams, minigame: mg.registerAll(teams, s.minigame.filter((e) => Number(e.athleteKey.split(':')[1]) < next.playersPerTeam)) };
  }
  if (prev.groupCount !== next.groupCount) {
    const gs = distributeGroups(s.teams.length, GROUP_LETTERS.slice(0, next.groupCount));
    s = { ...s, teams: s.teams.map((t, i) => ({ ...t, group: gs[i] })), manualOrder: {} };
    info = 'Đã chia lại các đội vào bảng mới.';
  }
  if (structural && s.fixturesGenerated) {
    s = { ...s, matches: [], fixturesGenerated: false, bracket: undefined };
    info = 'Thể thức thay đổi – hãy tạo lại lịch thi đấu.';
  } else if (s.fixturesGenerated) {
    // Áp luật điểm mới cho các trận chưa đánh
    s = {
      ...s,
      matches: s.matches.map((m) =>
        m.status === 'completed' || m.scoreA > 0 || m.scoreB > 0 ? m : { ...m, rules: rulesForStage(next, m.stage) },
      ),
    };
  }
  return ok(recompute(s), info);
}

// ---------- Lịch thi đấu ----------

/** Vòng tròn một lượt bằng phương pháp xoay vòng: n đội → n-1 lượt */
export function roundRobin(ids: string[]): [string, string][][] {
  const list = [...ids];
  if (list.length % 2) list.push('__bye__');
  const n = list.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a !== '__bye__' && b !== '__bye__') pairs.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

function newMatch(partial: Partial<Match> & Pick<Match, 'id' | 'code' | 'stage' | 'order'>): Match {
  return {
    group: null,
    round: 0,
    teamA: null,
    teamB: null,
    scoreA: 0,
    scoreB: 0,
    history: [],
    status: 'scheduled',
    court: null,
    start: null,
    token: randomToken(),
    winner: null,
    ...partial,
  };
}

export function generateFixtures(state: TournamentState): OpResult {
  const format = state.settings.format;
  const errors = validateTeams(state.teams, format);
  if (errors.length) return fail(errors.join(' '));
  if (hasStarted(state)) return fail('Giải đã có kết quả. Hãy đặt lại dữ liệu trước khi tạo lại lịch.');
  const groups = groupsOf(state);
  const rr: Record<GroupId, [string, string][][]> = {};
  for (const g of groups) {
    const one = roundRobin(state.teams.filter((t) => t.group === g).map((t) => t.id));
    rr[g] = format.legs === 2 ? [...one, ...one.map((r) => r.map(([a, b]) => [b, a] as [string, string]))] : one;
  }
  const matches: Match[] = [];
  let order = 0;
  const counters: Record<GroupId, number> = {};
  const total = groups.reduce((n, g) => n + rr[g].reduce((k, r) => k + r.length, 0), 0);
  const pad = total > 99 * groups.length ? 3 : 2;
  const maxRounds = Math.max(...groups.map((g) => rr[g].length));
  const groupRules = rulesForStage(format, 'group');
  for (let r = 0; r < maxRounds; r++) {
    const maxPairs = Math.max(...groups.map((g) => rr[g][r]?.length ?? 0));
    for (let i = 0; i < maxPairs; i++) {
      for (const g of groups) {
        const pair = rr[g][r]?.[i];
        if (!pair) continue;
        counters[g] = (counters[g] ?? 0) + 1;
        const code = `${g}${String(counters[g]).padStart(pad, '0')}`;
        matches.push(
          newMatch({
            id: code,
            code,
            stage: 'group',
            group: g,
            round: r + 1,
            order: order++,
            teamA: pair[0],
            teamB: pair[1],
            rules: groupRules,
          }),
        );
      }
    }
  }
  const bracket = generateBracket({
    groups,
    qualifiersPerGroup: format.qualifiersPerGroup,
    seeding: format.seeding,
    thirdPlace: format.thirdPlace,
  });
  for (const slot of bracket) {
    matches.push(
      newMatch({ id: slot.code, code: slot.code, stage: slot.stage, order: order++, rules: rulesForStage(format, slot.stage) }),
    );
  }
  const scheduled = autoSchedule(matches, state.settings, bracket);
  return ok(recompute({ ...state, matches: scheduled, fixturesGenerated: true, manualOrder: {}, bracket }));
}

// ---------- Xếp hạng & nhánh đấu ----------

/** Vòng mà đội hạng `rank` của bảng `g` bắt đầu ở knock-out (null = bị loại) */
function entryOf(state: TournamentState, g: GroupId, rank: number): { q: RankedTeam['qualification']; label: string | null } {
  const f = state.settings.format;
  if (rank > f.qualifiersPerGroup) return { q: 'out', label: null };
  const bracket = bracketOf(state);
  if (f.seeding === 'performance' && state.bracket) return { q: 'bye', label: 'Đi tiếp' };
  const slot = bracket.find(
    (b) => (b.a.kind === 'seed' && b.a.group === g && b.a.rank === rank) || (b.b.kind === 'seed' && b.b.group === g && b.b.rank === rank),
  );
  if (!slot) return bracket.length ? { q: 'out', label: null } : { q: 'bye', label: rank === 1 ? 'Vô địch' : null };
  return { q: slot.stage === 'playin' ? 'playin' : 'bye', label: STAGE_LABEL[slot.stage] };
}

export function rankings(state: TournamentState): Record<GroupId, RankedTeam[]> {
  const res = {} as Record<GroupId, RankedTeam[]>;
  const f = state.settings.format;
  for (const g of groupsOf(state)) {
    const ids = state.teams.filter((t) => t.group === g).map((t) => t.id);
    res[g] = rankGroup(ids, state.matches, state.manualOrder[g], f.tiebreakers).map((r) => {
      const e = entryOf(state, g, r.rank);
      return { ...r, qualification: e.q, entryLabel: e.label };
    });
  }
  return res;
}

export function groupFinal(state: TournamentState, r = rankings(state)): Record<GroupId, boolean> {
  const res: Record<GroupId, boolean> = {};
  for (const g of groupsOf(state)) {
    res[g] = isGroupComplete(state.matches, g) && !(r[g] ?? []).some((t) => t.unresolvedTie);
  }
  return res;
}

/** Hạt giống theo thành tích chung: hạng trong bảng, rồi thắng, hiệu số, điểm ghi */
export function overallSeeds(state: TournamentState, r = rankings(state)): string[] {
  const q = state.settings.format.qualifiersPerGroup;
  const groups = groupsOf(state);
  return groups
    .flatMap((g) => r[g].slice(0, q).map((t) => ({ t, g })))
    .sort(
      (x, y) =>
        x.t.rank - y.t.rank ||
        y.t.wins - x.t.wins ||
        y.t.diff - x.t.diff ||
        y.t.pointsFor - x.t.pointsFor ||
        groups.indexOf(x.g) - groups.indexOf(y.g),
    )
    .map((x) => x.t.teamId);
}

/** Cập nhật lại nhánh đấu sau mọi thay đổi kết quả */
export function recompute(state: TournamentState): TournamentState {
  if (!state.fixturesGenerated) return state;
  const r = rankings(state);
  const gf = groupFinal(state, r);
  const allFinal = Object.values(gf).every(Boolean);
  const matches = progressBracket(
    state.matches,
    { rankings: r, groupFinal: gf, overall: allFinal ? overallSeeds(state, r) : null },
    bracketOf(state),
  );
  return { ...state, matches };
}

function withMatch(state: TournamentState, id: string, f: (m: Match) => scoring.ScoreResult): OpResult {
  const m = state.matches.find((x) => x.id === id);
  if (!m) return fail('Không tìm thấy trận đấu.');
  const r = f(m);
  if (!r.ok) return fail(r.error);
  const next = { ...state, matches: state.matches.map((x) => (x.id === id ? r.match : x)) };
  return ok(recompute(next));
}

export const addPoint = (s: TournamentState, id: string, side: Side) => withMatch(s, id, (m) => scoring.addPoint(m, side));
export const removePoint = (s: TournamentState, id: string, side: Side) =>
  withMatch(s, id, (m) => scoring.removePoint(m, side));
export const undoPoint = (s: TournamentState, id: string) => withMatch(s, id, (m) => scoring.undoPoint(m));
export const finalizeMatch = (s: TournamentState, id: string) => withMatch(s, id, (m) => scoring.finalizeMatch(m));
export const setResult = (s: TournamentState, id: string, a: number, b: number) =>
  withMatch(s, id, (m) => scoring.setResult(m, a, b));
export const reopenMatch = (s: TournamentState, id: string) => withMatch(s, id, (m) => scoring.reopenMatch(m));

export function setStatus(s: TournamentState, id: string, status: MatchStatus): OpResult {
  return withMatch(s, id, (m) => {
    if (status === 'completed') return scoring.finalizeMatch(m);
    if (m.status === 'completed') return { ok: false, error: 'Hãy dùng "Mở lại trận" để sửa trận đã kết thúc.' };
    if (status === 'live' && (!m.teamA || !m.teamB)) return { ok: false, error: 'Trận chưa đủ hai đội.' };
    return { ok: true, match: { ...m, status } };
  });
}

export function setSchedule(s: TournamentState, id: string, court: number | null, start: number | null): OpResult {
  if (court !== null && (court < 1 || !Number.isInteger(court))) return fail('Số sân không hợp lệ.');
  return withMatch(s, id, (m) => ({ ok: true, match: { ...m, court, start } }));
}

export function runAutoSchedule(s: TournamentState): OpResult {
  return ok({ ...s, matches: autoSchedule(s.matches, s.settings, bracketOf(s)) });
}

export function setManualOrder(s: TournamentState, group: GroupId, order: string[]): OpResult {
  return ok(recompute({ ...s, manualOrder: { ...s.manualOrder, [group]: order } }));
}

/** Có vòng knock-out không (giải chỉ đấu vòng tròn một bảng thì không) */
export function hasKnockout(state: TournamentState): boolean {
  return state.fixturesGenerated ? state.matches.some((m) => m.stage !== 'group') : state.settings.format.qualifiersPerGroup * state.settings.format.groupCount >= 2;
}

export function champion(state: TournamentState): Team | null {
  let id = championId(state.matches);
  if (!id && state.fixturesGenerated && !hasKnockout(state)) {
    // Giải vòng tròn thuần: đội đầu bảng khi bảng đã xong
    const g = groupsOf(state)[0];
    const r = rankings(state);
    if (groupFinal(state, r)[g]) id = r[g][0]?.teamId ?? null;
  }
  return state.teams.find((t) => t.id === id) ?? null;
}

export function runnerUp(state: TournamentState): Team | null {
  const f = state.matches.find((m) => m.code === 'F');
  let id: string | null = null;
  if (f) id = f.status === 'completed' && f.winner ? (f.winner === 'A' ? f.teamB : f.teamA) : null;
  else if (champion(state)) id = rankings(state)[groupsOf(state)[0]][1]?.teamId ?? null;
  return state.teams.find((t) => t.id === id) ?? null;
}

export type Phase = 'setup' | 'group' | 'knockout' | 'finished';

export function currentPhase(state: TournamentState): Phase {
  if (!state.fixturesGenerated) return 'setup';
  if (champion(state)) return 'finished';
  const groupDone = groupsOf(state).every((g) => isGroupComplete(state.matches, g));
  return groupDone ? 'knockout' : 'group';
}

export function currentStageLabel(state: TournamentState): string {
  const phase = currentPhase(state);
  if (phase === 'setup') return 'Chuẩn bị';
  if (phase === 'group') return 'Vòng bảng';
  if (phase === 'finished') return 'Đã kết thúc';
  for (const stage of STAGE_ORDER) {
    if (stage === 'group') continue;
    if (state.matches.some((m) => m.stage === stage && m.status !== 'completed' && m.status !== 'cancelled'))
      return STAGE_LABEL[stage];
  }
  return 'Knock-out';
}

export { groupMatches };

// ---------- Mini-game ----------

function mgOp(s: TournamentState, r: mg.MgResult): OpResult {
  if (!r.ok) return fail(r.error);
  return ok({ ...s, minigame: r.entries }, r.prize ? r.prize.name : undefined);
}

export const mgParticipated = (s: TournamentState, key: string, v: boolean) =>
  mgOp(s, mg.setParticipated(s.minigame, key, v));
export const mgHit = (s: TournamentState, key: string, v: boolean) => mgOp(s, mg.setHit(s.minigame, key, v));
export const mgAwardRandom = (s: TournamentState, key: string, rng?: mg.Rng): OpResult => {
  // không trả về tên quà trong thông báo để màn hình bốc quà tự hé lộ
  const r = mgOp(s, mg.awardRandomPrize(s.minigame, s.prizes, key, s.settings.allowMultiplePrizes, rng));
  return r.ok ? { ok: true, state: r.state } : r;
};
export const mgAssign = (s: TournamentState, key: string, prizeId: string) =>
  mgOp(s, mg.assignPrize(s.minigame, s.prizes, key, prizeId, s.settings.allowMultiplePrizes));
export const mgRevoke = (s: TournamentState, key: string): OpResult =>
  ok({ ...s, minigame: mg.revokePrizes(s.minigame, key) });

export function updatePrizes(s: TournamentState, prizes: Prize[]): OpResult {
  for (const p of prizes) {
    if (!p.name.trim()) return fail('Tên quà không được để trống.');
    if (!Number.isInteger(p.quantity) || p.quantity < 0) return fail('Số lượng quà không hợp lệ.');
    const given = mg.awardedCount(p.id, s.minigame);
    if (p.quantity < given) return fail(`"${p.name}" đã trao ${given} phần, không thể giảm xuống ${p.quantity}.`);
  }
  const removed = s.prizes.filter((p) => !prizes.some((x) => x.id === p.id));
  if (removed.some((p) => mg.awardedCount(p.id, s.minigame) > 0)) return fail('Không thể xóa loại quà đã trao.');
  return ok({ ...s, prizes });
}

// ---------- Trọng tài trên thiết bị khác ----------

function fnv(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Mã kết quả ngắn, có chữ ký theo token của trận để chống nhập nhầm/giả */
export function resultCode(m: Pick<Match, 'code' | 'token'>, a: number, b: number): string {
  const sig = (fnv(`${m.token}|${a}|${b}`) % 46656).toString(36).toUpperCase().padStart(3, '0');
  return `${m.code}-${a}-${b}-${sig}`;
}

export function parseResultCode(code: string): { code: string; a: number; b: number; sig: string } | null {
  const r = /^([A-Z][A-Z0-9.]*)-(\d{1,2})-(\d{1,2})-([0-9A-Z]{3})$/.exec(code.trim().toUpperCase());
  if (!r) return null;
  return { code: r[1], a: Number(r[2]), b: Number(r[3]), sig: r[4] };
}

export function importResult(s: TournamentState, codeText: string): OpResult {
  const p = parseResultCode(codeText);
  if (!p) return fail('Mã kết quả không đúng định dạng (ví dụ: A01-15-11-X7K).');
  const m = s.matches.find((x) => x.code === p.code);
  if (!m) return fail(`Không có trận ${p.code}.`);
  if (resultCode(m, p.a, p.b) !== `${p.code}-${p.a}-${p.b}-${p.sig}`)
    return fail('Mã xác thực không khớp với trận này (có thể là trận đã tạo lại lịch).');
  if (m.status === 'completed' && m.scoreA === p.a && m.scoreB === p.b) return ok(s, 'Kết quả này đã được ghi nhận.');
  if (m.status === 'completed') return fail('Trận đã có kết quả khác. Hãy mở lại trận trước khi nhập.');
  const r = setResult(s, m.id, p.a, p.b);
  return r.ok ? ok(r.state, `Đã ghi nhận ${m.code}: ${p.a}–${p.b}`) : r;
}

export interface RefereePayload {
  id: string;
  code: string;
  stage: Match['stage'];
  court: number | null;
  time: string | null;
  /** [tên đội, VĐV 1, VĐV 2…] */
  a: string[];
  b: string[];
  token: string;
  /** Luật điểm của trận (QR cũ không có ⇒ mặc định theo vòng) */
  rules?: ScoreRules;
}

export function encodePayload(p: RefereePayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(p));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodePayload(s: string): RefereePayload | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const p = JSON.parse(new TextDecoder().decode(bytes));
    if (!p || typeof p.id !== 'string' || typeof p.token !== 'string') return null;
    return p as RefereePayload;
  } catch {
    return null;
  }
}

// ---------- Cài đặt ----------

export function updateSettings(s: TournamentState, patch: Partial<Settings>): OpResult {
  const next = { ...s.settings, ...patch };
  for (const n of [next.groupMatchMinutes, next.koMatchMinutes]) {
    if (!Number.isFinite(n) || n < 1) return fail('Thời lượng trận phải lớn hơn 0.');
  }
  if (next.transitionMinutes < 0 || next.minRestMinutes < 0) return fail('Thời gian không được âm.');
  if (!/^\d{1,2}:\d{2}$/.test(next.startTime)) return fail('Giờ bắt đầu không hợp lệ.');
  if (!next.tournamentName.trim()) return fail('Tên giải không được để trống.');
  for (const w of next.courtWindows) {
    if (w.to <= w.from || w.courts < 0) return fail('Khung giờ sân không hợp lệ.');
  }
  return ok({ ...s, settings: next });
}
