import type { GroupId, Match } from './types';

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
  qualification: 'bye' | 'playin';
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

/**
 * Phân định các đội bằng số trận thắng:
 * 2 đội: đối đầu; ≥3 đội: bảng phụ (mini-table) giữa các đội hòa;
 * sau đó hiệu số, tổng điểm ghi được; cuối cùng thứ tự thủ công.
 */
function resolveTie(
  ids: string[],
  matches: Match[],
  all: Map<string, TeamStats>,
  manual: string[],
  unresolved: Set<string>,
): Bucket[] {
  if (ids.length === 1) return [{ ids, reason: null }];

  if (ids.length === 2) {
    const [x, y] = ids;
    let xw = 0;
    let yw = 0;
    for (const m of completedBetween(matches, new Set(ids))) {
      const winnerId = m.winner === 'A' ? m.teamA : m.teamB;
      if (winnerId === x) xw++;
      else if (winnerId === y) yw++;
    }
    if (xw !== yw) {
      return xw > yw
        ? [{ ids: [x], reason: 'Đối đầu' }, { ids: [y], reason: null }]
        : [{ ids: [y], reason: 'Đối đầu' }, { ids: [x], reason: null }];
    }
  } else {
    const mini = computeStats(ids, matches);
    const parts = splitBy(ids, (id) => mini.get(id)!.wins);
    if (parts.length > 1) {
      const out: Bucket[] = [];
      parts.forEach((p, i) => {
        const sub = resolveTie(p, matches, all, manual, unresolved);
        if (i < parts.length - 1) sub[sub.length - 1].reason ??= 'Bảng phụ';
        out.push(...sub);
      });
      return out;
    }
  }

  // Hiệu số rồi tổng điểm ghi được (toàn bảng), cuối cùng BTC quyết định
  const out: Bucket[] = [];
  const byDiff = splitBy(ids, (id) => all.get(id)!.diff);
  byDiff.forEach((d, i) => {
    const byPf = splitBy(d, (id) => all.get(id)!.pointsFor);
    byPf.forEach((p, j) => {
      const tailReason = j < byPf.length - 1 ? 'Tổng điểm' : i < byDiff.length - 1 ? 'Hiệu số' : null;
      const fullyManual = p.every((id) => manual.includes(id));
      const ordered = [...p].sort((u, v) => idx(manual, u) - idx(manual, v));
      if (p.length > 1 && !fullyManual) p.forEach((id) => unresolved.add(id));
      ordered.forEach((id, k) => {
        out.push({
          ids: [id],
          reason: k < ordered.length - 1 ? (fullyManual ? 'BTC quyết định' : null) : tailReason,
        });
      });
    });
  });
  return out;
}

function idx(arr: string[], id: string): number {
  const i = arr.indexOf(id);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

export function rankGroup(teamIds: string[], matches: Match[], manualOrder: string[] = []): RankedTeam[] {
  const stats = computeStats(teamIds, matches);
  const unresolved = new Set<string>();
  const byWins = splitBy(teamIds, (id) => stats.get(id)!.wins);
  const buckets: Bucket[] = [];
  byWins.forEach((group, i) => {
    const sub = resolveTie(group, matches, stats, manualOrder, unresolved);
    if (i < byWins.length - 1) sub[sub.length - 1].reason ??= 'Số trận thắng';
    buckets.push(...sub);
  });
  return buckets.map((b, i) => {
    const id = b.ids[0];
    return {
      ...stats.get(id)!,
      rank: i + 1,
      tiebreak: b.reason,
      unresolvedTie: unresolved.has(id),
      qualification: i < 2 ? 'bye' : 'playin',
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
