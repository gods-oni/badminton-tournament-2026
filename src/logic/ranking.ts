import type { GroupId, Match, TiebreakCriterion } from './types';

export interface TeamStats {
  teamId: string;
  played: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  diff: number;
}

export interface RankedTeam extends TeamStats {
  rank: number;
  /** Lý do tách hạng với đội liền sau (để hiển thị) */
  tiebreak: string | null;
  /** Còn hòa, chưa phân định được – cần BTC quyết định */
  unresolvedTie: boolean;
  /** bye: vào thẳng vòng sau play-in; playin: đánh vòng đầu knock-out; out: bị loại */
  qualification: 'bye' | 'playin' | 'out';
  /** Tên vòng đội bắt đầu ở knock-out (vd "Tứ kết"), null nếu bị loại */
  entryLabel?: string | null;
}

function emptyStats(teamId: string): TeamStats {
  return { teamId, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, diff: 0 };
}

export function completedBetween(matches: Match[], ids: Set<string>): Match[] {
  return matches.filter(
    (m) =>
      m.status === 'completed' &&
      m.winner &&
      m.teamA &&
      m.teamB &&
      ids.has(m.teamA) &&
      ids.has(m.teamB),
  );
}

export function computeStats(teamIds: string[], matches: Match[]): Map<string, TeamStats> {
  const map = new Map<string, TeamStats>();
  teamIds.forEach((id) => map.set(id, emptyStats(id)));
  for (const m of completedBetween(matches, new Set(teamIds))) {
    const a = map.get(m.teamA!)!;
    const b = map.get(m.teamB!)!;
    a.played++;
    b.played++;
    a.pointsFor += m.scoreA;
    a.pointsAgainst += m.scoreB;
    b.pointsFor += m.scoreB;
    b.pointsAgainst += m.scoreA;
    if (m.winner === 'A') {
      a.wins++;
      b.losses++;
    } else {
      b.wins++;
      a.losses++;
    }
  }
  map.forEach((s) => (s.diff = s.pointsFor - s.pointsAgainst));
  return map;
}

interface Bucket {
  ids: string[];
  reason: string | null;
}

export const DEFAULT_TIEBREAKERS: TiebreakCriterion[] = ['wins', 'h2h', 'diff', 'pointsFor'];

export const TIEBREAK_LABEL: Record<TiebreakCriterion, string> = {
  wins: 'Số trận thắng',
  h2h: 'Đối đầu',
  diff: 'Hiệu số',
  pointsFor: 'Tổng điểm',
  pointsAgainst: 'Ít điểm thua',
};

/** Tách một nhóm đội đang hòa theo một tiêu chí số (giảm dần) */
function splitBy(ids: string[], key: (id: string) => number): string[][] {
  const sorted = [...ids].sort((x, y) => key(y) - key(x));
  const out: string[][] = [];
  for (const id of sorted) {
    const last = out[out.length - 1];
    if (last && key(last[0]) === key(id)) last.push(id);
    else out.push([id]);
  }
  return out;
}

interface Ctx {
  matches: Match[];
  all: Map<string, TeamStats>;
  manual: string[];
  unresolved: Set<string>;
  criteria: TiebreakCriterion[];
}

/** Chia nhóm theo một tiêu chí; trả về các phần và nhãn lý do */
function applyCriterion(c: TiebreakCriterion, ids: string[], ctx: Ctx): { parts: string[][]; label: string } {
  if (c === 'h2h') {
    // 2 đội: đối đầu trực tiếp; ≥3 đội: bảng phụ (số trận thắng giữa các đội hòa)
    const mini = computeStats(ids, ctx.matches);
    return {
      parts: splitBy(ids, (id) => mini.get(id)!.wins),
      label: ids.length === 2 ? 'Đối đầu' : 'Bảng phụ',
    };
  }
  const key: Record<Exclude<TiebreakCriterion, 'h2h'>, (id: string) => number> = {
    wins: (id) => ctx.all.get(id)!.wins,
    diff: (id) => ctx.all.get(id)!.diff,
    pointsFor: (id) => ctx.all.get(id)!.pointsFor,
    pointsAgainst: (id) => -ctx.all.get(id)!.pointsAgainst,
  };
  return { parts: splitBy(ids, key[c]), label: TIEBREAK_LABEL[c] };
}

/**
 * Áp dụng lần lượt các tiêu chí phân định. Khi một tiêu chí tách được nhóm,
 * nhóm con còn hòa được xét tiếp (sau đối đầu thì xét lại từ đầu giữa các đội đó).
 * Không tách được bằng tiêu chí nào ⇒ thứ tự thủ công của BTC.
 */
function resolve(ids: string[], from: number, ctx: Ctx): Bucket[] {
  if (ids.length === 1) return [{ ids, reason: null }];
  for (let i = from; i < ctx.criteria.length; i++) {
    const { parts, label } = applyCriterion(ctx.criteria[i], ids, ctx);
    if (parts.length > 1) {
      const out: Bucket[] = [];
      parts.forEach((p, k) => {
        // Sau đối đầu/bảng phụ: nhóm con còn hòa xét lại đối đầu giữa chính họ;
        // sau các tiêu chí khác: tiếp tục với tiêu chí kế tiếp.
        const sub = resolve(p, ctx.criteria[i] === 'h2h' ? 0 : i + 1, ctx);
        if (k < parts.length - 1) sub[sub.length - 1].reason ??= label;
        out.push(...sub);
      });
      return out;
    }
  }
  const fullyManual = ids.every((id) => ctx.manual.includes(id));
  if (!fullyManual) ids.forEach((id) => ctx.unresolved.add(id));
  const ordered = [...ids].sort((u, v) => idx(ctx.manual, u) - idx(ctx.manual, v));
  return ordered.map((id, k) => ({
    ids: [id],
    reason: k < ordered.length - 1 && fullyManual ? 'BTC quyết định' : null,
  }));
}

function idx(arr: string[], id: string): number {
  const i = arr.indexOf(id);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

export function rankGroup(
  teamIds: string[],
  matches: Match[],
  manualOrder: string[] = [],
  tiebreakers: TiebreakCriterion[] = DEFAULT_TIEBREAKERS,
  /** Số đội vào thẳng vòng sau (không phải đánh play-in) */
  byes = 2,
): RankedTeam[] {
  const stats = computeStats(teamIds, matches);
  const ctx: Ctx = {
    matches,
    all: stats,
    manual: manualOrder,
    unresolved: new Set<string>(),
    criteria: tiebreakers.length ? tiebreakers : DEFAULT_TIEBREAKERS,
  };
  const buckets = resolve(teamIds, 0, ctx);
  return buckets.map((b, i) => {
    const id = b.ids[0];
    return {
      ...stats.get(id)!,
      rank: i + 1,
      tiebreak: b.reason,
      unresolvedTie: ctx.unresolved.has(id),
      qualification: i < byes ? 'bye' : 'playin',
    };
  });
}

export function groupMatches(matches: Match[], group: GroupId): Match[] {
  return matches.filter((m) => m.stage === 'group' && m.group === group);
}

export function isGroupComplete(matches: Match[], group: GroupId): boolean {
  const gm = groupMatches(matches, group);
  return gm.length > 0 && gm.every((m) => m.status === 'completed' || m.status === 'cancelled');
}
