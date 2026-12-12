import type { GroupId, Match, Stage } from './types';
import type { RankedTeam } from './ranking';

export type Source =
  | { kind: 'seed'; group: GroupId; rank: number }
  | { kind: 'winner'; code: string };

export interface BracketSlot {
  code: string;
  stage: Exclude<Stage, 'group'>;
  a: Source;
  b: Source;
}

const seed = (group: GroupId, rank: number): Source => ({ kind: 'seed', group, rank });
const win = (code: string): Source => ({ kind: 'winner', code });

/**
 * Sơ đồ nhánh đấu cố định của giải (11 trận, không có tranh hạng 3).
 * Bắt cặp chéo bảng (BTC chốt 12/12): play-in luôn là bảng A gặp bảng B; ở tứ kết,
 * đội hạt giống gặp đội thắng của cặp play-in có hạt giống cao hơn thuộc bảng kia.
 */
export const BRACKET: BracketSlot[] = [
  { code: 'P1', stage: 'playin', a: seed('A', 3), b: seed('B', 6) },
  { code: 'P2', stage: 'playin', a: seed('A', 4), b: seed('B', 5) },
  { code: 'P3', stage: 'playin', a: seed('B', 3), b: seed('A', 6) },
  { code: 'P4', stage: 'playin', a: seed('B', 4), b: seed('A', 5) },
  { code: 'QF1', stage: 'qf', a: seed('A', 1), b: win('P4') },
  { code: 'QF2', stage: 'qf', a: seed('B', 2), b: win('P1') },
  { code: 'QF3', stage: 'qf', a: seed('B', 1), b: win('P2') },
  { code: 'QF4', stage: 'qf', a: seed('A', 2), b: win('P3') },
  { code: 'SF1', stage: 'sf', a: win('QF1'), b: win('QF2') },
  { code: 'SF2', stage: 'sf', a: win('QF3'), b: win('QF4') },
  { code: 'F', stage: 'final', a: win('SF1'), b: win('SF2') },
];

export function sourceLabel(s: Source): string {
  return s.kind === 'seed' ? `${s.group}${s.rank}` : `Thắng ${s.code}`;
}

export function winnerTeamId(m: Match | undefined): string | null {
  if (!m || m.status !== 'completed' || !m.winner) return null;
  return m.winner === 'A' ? m.teamA : m.teamB;
}

export function loserTeamId(m: Match | undefined): string | null {
  if (!m || m.status !== 'completed' || !m.winner) return null;
  return m.winner === 'A' ? m.teamB : m.teamA;
}

export interface SeedInput {
  /** Bảng xếp hạng, chỉ dùng khi bảng đã đánh xong và không còn hòa chưa phân định */
  rankings: Record<GroupId, RankedTeam[]>;
  groupFinal: Record<GroupId, boolean>;
}

function resolveSource(s: Source, byCode: Map<string, Match>, seeds: SeedInput): string | null {
  if (s.kind === 'seed') {
    if (!seeds.groupFinal[s.group]) return null;
    return seeds.rankings[s.group][s.rank - 1]?.teamId ?? null;
  }
  return winnerTeamId(byCode.get(s.code));
}

function hasProgress(m: Match): boolean {
  return m.scoreA > 0 || m.scoreB > 0 || m.status === 'completed';
}

/**
 * Cập nhật đội tham gia của các trận knock-out dựa trên xếp hạng bảng và kết quả.
 * Trận đã có điểm được giữ nguyên đội và tỉ số, không bị đặt lại tự động.
 * Lặp theo thứ tự sơ đồ nên thay đổi lan truyền xuống các vòng sau.
 */
export function progressBracket(matches: Match[], seeds: SeedInput): Match[] {
  const out = matches.map((m) => ({ ...m }));
  const byCode = new Map(out.map((m) => [m.code, m]));
  for (const slot of BRACKET) {
    const m = byCode.get(slot.code);
    if (!m) continue;
    const a = resolveSource(slot.a, byCode, seeds);
    const b = resolveSource(slot.b, byCode, seeds);
    if (a !== m.teamA || b !== m.teamB) {
      // Không bao giờ tự xóa trận đã có điểm (vd khi BTC mở lại một trận vòng bảng,
      // bảng tạm thời "chưa xong" nhưng play-in đã đánh). Chỉ điền đội cho trận chưa đánh.
      if (hasProgress(m)) continue;
      m.teamA = a;
      m.teamB = b;
    }
  }
  return out;
}

export function championId(matches: Match[]): string | null {
  return winnerTeamId(matches.find((m) => m.code === 'F'));
}

export function runnerUpId(matches: Match[]): string | null {
  return loserTeamId(matches.find((m) => m.code === 'F'));
}

export const STAGE_LABEL: Record<Stage, string> = {
  group: 'Vòng bảng',
  playin: 'Play-in',
  qf: 'Tứ kết',
  sf: 'Bán kết',
  final: 'Chung kết',
};
