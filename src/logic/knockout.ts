import type { BracketSlot, GroupId, Match, SeedingMethod, Source, Stage } from './types';
import type { RankedTeam } from './ranking';

export type { BracketSlot, Source };

const seed = (group: GroupId, rank: number): Source => ({ kind: 'seed', group, rank });
const win = (code: string): Source => ({ kind: 'winner', code });

/**
 * Sơ đồ nhánh đấu của giải 12/12/2026 (11 trận, không có tranh hạng 3), dùng cho dữ liệu cũ
 * chưa lưu sơ đồ. Bắt cặp chéo bảng: play-in luôn là bảng A gặp bảng B; ở tứ kết,
 * đội hạt giống gặp đội thắng của cặp play-in có hạt giống cao hơn thuộc bảng kia.
 */
export const LEGACY_BRACKET: BracketSlot[] = [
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

/** @deprecated dùng bracketOf(state) */
export const BRACKET = LEGACY_BRACKET;

export function bracketOf(state: { bracket?: BracketSlot[] }): BracketSlot[] {
  return state.bracket ?? LEGACY_BRACKET;
}

export const GROUP_LETTERS = 'ABCDEFGH'.split('');

/** Thứ tự hạt giống chuẩn trong nhánh n suất: 1 gặp n, và hạt 1, 2 chỉ gặp nhau ở chung kết */
export function standardOrder(n: number): number[] {
  let order = [1];
  while (order.length < n) {
    const m = order.length * 2;
    order = order.flatMap((s) => [s, m + 1 - s]);
  }
  return order;
}

const STAGE_BY_SIZE: Record<number, Exclude<Stage, 'group' | 'playin' | 'third'>> = {
  2: 'final',
  4: 'sf',
  8: 'qf',
  16: 'r16',
  32: 'r32',
  64: 'r64',
};

const CODE_PREFIX: Record<string, string> = {
  playin: 'P',
  r64: 'R64.',
  r32: 'R32.',
  r16: 'R16.',
  qf: 'QF',
  sf: 'SF',
};

export interface BracketOptions {
  groups: GroupId[];
  qualifiersPerGroup: number;
  seeding: SeedingMethod;
  thirdPlace: boolean;
}

/** Danh sách nguồn hạt giống 1..N */
export function seedSources(o: BracketOptions): Source[] {
  const n = o.groups.length * o.qualifiersPerGroup;
  if (o.seeding === 'performance') return Array.from({ length: n }, (_, i) => ({ kind: 'overall', index: i + 1 }));
  const out: Source[] = [];
  for (let r = 1; r <= o.qualifiersPerGroup; r++) for (const g of o.groups) out.push(seed(g, r));
  return out;
}

const groupOfSeed = (s: Source | undefined) => (s && s.kind === 'seed' ? s.group : null);

/**
 * Vòng đầu tránh hai đội cùng bảng gặp nhau (xảy ra khi có từ 3 bảng): đổi chỗ đội hạt giống thấp
 * với đội hạt giống gần nhất ở cặp khác sao cho cả hai cặp đều khác bảng.
 */
function avoidSameGroup(seeds: Source[], order: number[], n: number) {
  const pairs: [number, number][] = [];
  for (let i = 0; i < order.length; i += 2) {
    const [x, y] = [order[i], order[i + 1]].sort((p, q) => p - q);
    if (y <= n) pairs.push([x, y]);
  }
  const clash = (x: number, y: number) => {
    const gx = groupOfSeed(seeds[x - 1]);
    return gx !== null && gx === groupOfSeed(seeds[y - 1]);
  };
  for (const p of pairs) {
    if (!clash(p[0], p[1])) continue;
    const options = pairs
      .filter((q) => q !== p)
      .filter((q) => {
        const swap = (k: number) => (k === p[1] ? q[1] : k === q[1] ? p[1] : k);
        const [a1, b1] = [seeds[swap(p[0]) - 1], seeds[q[1] - 1]];
        const [a2, b2] = [seeds[swap(q[0]) - 1], seeds[p[1] - 1]];
        return groupOfSeed(a1) !== groupOfSeed(b1) && groupOfSeed(a2) !== groupOfSeed(b2);
      })
      .sort((u, v) => Math.abs(u[1] - p[1]) - Math.abs(v[1] - p[1]));
    const q = options[0];
    if (!q) continue;
    [seeds[p[1] - 1], seeds[q[1] - 1]] = [seeds[q[1] - 1], seeds[p[1] - 1]];
  }
}

/**
 * Sinh sơ đồ knock-out chuẩn: N đội đi tiếp, nhánh lũy thừa 2 gần nhất, hạt giống cao được miễn
 * vòng đầu (vòng đó gọi là play-in). Xếp hạt giống xen kẽ (A1, B1, A2, B2…) giúp các đội
 * cùng bảng gặp nhau muộn nhất có thể. Với 2 bảng × 6 đội đi tiếp, kết quả trùng sơ đồ 12/12.
 */
export function generateBracket(o: BracketOptions): BracketSlot[] {
  const seeds = seedSources(o);
  const n = seeds.length;
  if (n < 2) return [];
  let size = 2;
  while (size < n) size *= 2;
  const order = standardOrder(size);
  const hasByes = n < size;
  avoidSameGroup(seeds, order, n);
  const slots: BracketSlot[] = [];

  // Mỗi vị trí của vòng hiện tại: nguồn (hạt giống hoặc thắng trận) – null là suất trống
  let current: (Source | null)[] = order.map((s) => (s <= n ? seeds[s - 1] : null));
  let roundSize = size;
  let first = true;
  while (current.length > 1) {
    const stage = first && hasByes ? 'playin' : STAGE_BY_SIZE[roundSize];
    const next: (Source | null)[] = [];
    const pairs: { a: Source; b: Source; pos: number; best: number }[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i];
      const b = current[i + 1];
      if (a && b) {
        pairs.push({ a, b, pos: next.length, best: Math.min(order[i], order[i + 1]) });
        next.push(null); // điền sau khi đặt mã
      } else next.push(a ?? b);
    }
    // Đặt mã: play-in theo hạt giống tốt nhất trong cặp, các vòng sau theo vị trí nhánh
    const coded = stage === 'playin' ? [...pairs].sort((x, y) => x.best - y.best) : pairs;
    coded.forEach((p, k) => {
      const code = stage === 'final' ? 'F' : `${CODE_PREFIX[stage]}${k + 1}`;
      slots.push({ code, stage, a: p.a, b: p.b });
      next[p.pos] = win(code);
    });
    current = next;
    roundSize /= 2;
    first = false;
  }
  // sắp theo thứ tự vòng, trong vòng theo mã
  const rank = (s: BracketSlot) => ['playin', 'r64', 'r32', 'r16', 'qf', 'sf', 'final'].indexOf(s.stage);
  slots.sort((x, y) => rank(x) - rank(y) || x.code.localeCompare(y.code, 'en', { numeric: true }));
  if (o.thirdPlace && slots.some((s) => s.stage === 'sf')) {
    const fIdx = slots.findIndex((s) => s.code === 'F');
    slots.splice(fIdx, 0, {
      code: 'T3',
      stage: 'third',
      a: { kind: 'loser', code: 'SF1' },
      b: { kind: 'loser', code: 'SF2' },
    });
  }
  return slots;
}

export function sourceLabel(s: Source): string {
  switch (s.kind) {
    case 'seed':
      return `${s.group}${s.rank}`;
    case 'overall':
      return `Hạt giống ${s.index}`;
    case 'winner':
      return `Thắng ${s.code}`;
    case 'loser':
      return `Thua ${s.code}`;
  }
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
  /** Hạt giống theo thành tích chung (chỉ có khi mọi bảng đã xong) */
  overall?: string[] | null;
}

function resolveSource(s: Source, byCode: Map<string, Match>, seeds: SeedInput): string | null {
  switch (s.kind) {
    case 'seed':
      if (!seeds.groupFinal[s.group]) return null;
      return seeds.rankings[s.group]?.[s.rank - 1]?.teamId ?? null;
    case 'overall':
      return seeds.overall?.[s.index - 1] ?? null;
    case 'winner':
      return winnerTeamId(byCode.get(s.code));
    case 'loser':
      return loserTeamId(byCode.get(s.code));
  }
}

function hasProgress(m: Match): boolean {
  return m.scoreA > 0 || m.scoreB > 0 || m.status === 'completed';
}

/**
 * Cập nhật đội tham gia của các trận knock-out dựa trên xếp hạng bảng và kết quả.
 * Trận đã có điểm được giữ nguyên đội và tỉ số, không bị đặt lại tự động.
 * Lặp theo thứ tự sơ đồ nên thay đổi lan truyền xuống các vòng sau.
 */
export function progressBracket(matches: Match[], seeds: SeedInput, bracket: BracketSlot[] = LEGACY_BRACKET): Match[] {
  const out = matches.map((m) => ({ ...m }));
  const byCode = new Map(out.map((m) => [m.code, m]));
  for (const slot of bracket) {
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

export const STAGE_ORDER: Stage[] = ['group', 'playin', 'r64', 'r32', 'r16', 'qf', 'sf', 'third', 'final'];

export const STAGE_LABEL: Record<Stage, string> = {
  group: 'Vòng bảng',
  playin: 'Play-in',
  r64: 'Vòng 1/32',
  r32: 'Vòng 1/16',
  r16: 'Vòng 1/8',
  qf: 'Tứ kết',
  sf: 'Bán kết',
  third: 'Tranh hạng 3',
  final: 'Chung kết',
};

/** Các vòng knock-out có trong danh sách trận, theo thứ tự */
export function koStagesOf(matches: Match[]): Stage[] {
  const present = new Set(matches.map((m) => m.stage));
  return STAGE_ORDER.filter((s) => s !== 'group' && present.has(s));
}
