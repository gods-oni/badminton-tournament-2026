import * as scoring from './scoring';
import { rankGroup, isGroupComplete, groupMatches, type RankedTeam } from './ranking';
import { BRACKET, progressBracket, championId } from './knockout';
import { autoSchedule } from './schedule';
import * as mg from './minigame';
import type { GroupId, Match, MatchStatus, Prize, Settings, Side, Team, TournamentState } from './types';

export type OpResult = { ok: true; state: TournamentState; info?: string } | { ok: false; error: string };

const ok = (state: TournamentState, info?: string): OpResult => ({ ok: true, state, info });
const fail = (error: string): OpResult => ({ ok: false, error });

export const GROUPS: GroupId[] = ['A', 'B'];

export function randomToken(len = 8): string {
  const bytes = new Uint8Array(len);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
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

export function blankTeams(): Team[] {
  return Array.from({ length: 12 }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Đội ${i + 1}`,
    players: ['', ''],
    group: i < 6 ? 'A' : 'B',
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
    manualOrder: { A: [], B: [] },
    fixturesGenerated: false,
  };
}

// ---------- Đội & VĐV ----------

export function validateTeams(teams: Team[]): string[] {
  const errors: string[] = [];
  if (teams.length !== 12) errors.push(`Cần đúng 12 đội (hiện có ${teams.length}).`);
  for (const g of GROUPS) {
    const n = teams.filter((t) => t.group === g).length;
    if (n !== 6) errors.push(`Bảng ${g} cần đúng 6 đội (hiện có ${n}).`);
  }
  const athletes = teams.flatMap((t) => t.players.map((p) => p.trim())).filter(Boolean);
  if (athletes.length !== 24) errors.push(`Cần đủ 24 VĐV (đã nhập ${athletes.length}).`);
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

export function updateTeam(state: TournamentState, team: Team): OpResult {
  const prev = state.teams.find((t) => t.id === team.id);
  if (!prev) return fail('Không tìm thấy đội.');
  if (prev.group !== team.group && hasStarted(state)) return fail('Giải đã bắt đầu, không thể đổi bảng.');
  const teams = state.teams.map((t) => (t.id === team.id ? team : t));
  const fixturesInvalid = prev.group !== team.group && state.fixturesGenerated;
  return ok(
    {
      ...state,
      teams,
      minigame: mg.registerAll(teams, state.minigame),
      ...(fixturesInvalid ? { matches: [], fixturesGenerated: false } : {}),
    },
    fixturesInvalid ? 'Đã đổi bảng – cần tạo lại lịch thi đấu.' : undefined,
  );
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
  const errors = validateTeams(state.teams);
  if (errors.length) return fail(errors.join(' '));
  if (hasStarted(state)) return fail('Giải đã có kết quả. Hãy đặt lại dữ liệu trước khi tạo lại lịch.');
  const rr = {
    A: roundRobin(state.teams.filter((t) => t.group === 'A').map((t) => t.id)),
    B: roundRobin(state.teams.filter((t) => t.group === 'B').map((t) => t.id)),
  };
  const matches: Match[] = [];
  let order = 0;
  const counters = { A: 0, B: 0 };
  for (let r = 0; r < 5; r++) {
    for (let i = 0; i < 3; i++) {
      for (const g of GROUPS) {
        const [a, b] = rr[g][r][i];
        counters[g]++;
        matches.push(
          newMatch({
            id: `${g}${String(counters[g]).padStart(2, '0')}`,
            code: `${g}${String(counters[g]).padStart(2, '0')}`,
            stage: 'group',
            group: g,
            round: r + 1,
            order: order++,
            teamA: a,
            teamB: b,
          }),
        );
      }
    }
  }
  for (const slot of BRACKET) {
    matches.push(newMatch({ id: slot.code, code: slot.code, stage: slot.stage, order: order++ }));
  }
  const scheduled = autoSchedule(matches, state.settings);
  return ok({ ...state, matches: scheduled, fixturesGenerated: true, manualOrder: { A: [], B: [] } });
}

// ---------- Xếp hạng & nhánh đấu ----------

export function rankings(state: TournamentState): Record<GroupId, RankedTeam[]> {
  const res = {} as Record<GroupId, RankedTeam[]>;
  for (const g of GROUPS) {
    const ids = state.teams.filter((t) => t.group === g).map((t) => t.id);
    res[g] = rankGroup(ids, state.matches, state.manualOrder[g]);
  }
  return res;
}

export function groupFinal(state: TournamentState): Record<GroupId, boolean> {
  const r = rankings(state);
  return {
    A: isGroupComplete(state.matches, 'A') && !r.A.some((t) => t.unresolvedTie),
    B: isGroupComplete(state.matches, 'B') && !r.B.some((t) => t.unresolvedTie),
  };
}

/** Cập nhật lại nhánh đấu sau mọi thay đổi kết quả */
export function recompute(state: TournamentState): TournamentState {
  if (!state.fixturesGenerated) return state;
  const matches = progressBracket(state.matches, { rankings: rankings(state), groupFinal: groupFinal(state) });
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
  return ok({ ...s, matches: autoSchedule(s.matches, s.settings) });
}

export function setManualOrder(s: TournamentState, group: GroupId, order: string[]): OpResult {
  return ok(recompute({ ...s, manualOrder: { ...s.manualOrder, [group]: order } }));
}

export function champion(state: TournamentState): Team | null {
  const id = championId(state.matches);
  return state.teams.find((t) => t.id === id) ?? null;
}

export type Phase = 'setup' | 'group' | 'knockout' | 'finished';

export function currentPhase(state: TournamentState): Phase {
  if (!state.fixturesGenerated) return 'setup';
  if (champion(state)) return 'finished';
  const groupDone = GROUPS.every((g) => isGroupComplete(state.matches, g));
  return groupDone ? 'knockout' : 'group';
}

export function currentStageLabel(state: TournamentState): string {
  const phase = currentPhase(state);
  if (phase === 'setup') return 'Chuẩn bị';
  if (phase === 'group') return 'Vòng bảng';
  if (phase === 'finished') return 'Đã kết thúc';
  for (const [stage, label] of [
    ['playin', 'Play-in'],
    ['qf', 'Tứ kết'],
    ['sf', 'Bán kết'],
    ['final', 'Chung kết'],
  ] as const) {
    if (state.matches.some((m) => m.stage === stage && m.status !== 'completed' && m.status !== 'cancelled'))
      return label;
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
  const r = /^([A-Z]+\d*)-(\d{1,2})-(\d{1,2})-([0-9A-Z]{3})$/.exec(code.trim().toUpperCase());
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
  a: [string, string, string];
  b: [string, string, string];
  token: string;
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
  for (const w of next.courtWindows) {
    if (w.to <= w.from || w.courts < 0) return fail('Khung giờ sân không hợp lệ.');
  }
  return ok({ ...s, settings: next });
}
