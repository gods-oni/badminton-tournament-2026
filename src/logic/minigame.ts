import type { MinigameEntry, Prize, Team } from './types';

export type Rng = () => number;

export interface AthleteRef {
  key: string;
  name: string;
  teamId: string;
  teamName: string;
}

export function athletesOf(teams: Team[]): AthleteRef[] {
  return teams.flatMap((t) =>
    t.players.map((name, i) => ({ key: `${t.id}:${i}`, name, teamId: t.id, teamName: t.name })),
  );
}

/** Đăng ký đủ VĐV vào mini-game, giữ nguyên dữ liệu đã có */
export function registerAll(teams: Team[], entries: MinigameEntry[]): MinigameEntry[] {
  const existing = new Map(entries.map((e) => [e.athleteKey, e]));
  return athletesOf(teams).map(
    (a) => existing.get(a.key) ?? { athleteKey: a.key, participated: false, hit: null, prizeIds: [] },
  );
}

export function awardedCount(prizeId: string, entries: MinigameEntry[]): number {
  return entries.reduce((n, e) => n + e.prizeIds.filter((p) => p === prizeId).length, 0);
}

export function remainingOf(prize: Prize, entries: MinigameEntry[]): number {
  return Math.max(0, prize.quantity - awardedCount(prize.id, entries));
}

export function totalRemaining(prizes: Prize[], entries: MinigameEntry[]): number {
  return prizes.reduce((n, p) => n + remainingOf(p, entries), 0);
}

/**
 * Chọn ngẫu nhiên một phần quà còn lại. Mỗi món quà vật lý có xác suất như nhau,
 * nên loại quà còn nhiều có xác suất cao hơn. Loại đã hết không bao giờ được chọn.
 */
export function pickPrize(prizes: Prize[], entries: MinigameEntry[], rng: Rng = Math.random): Prize | null {
  const pool = prizes.map((p) => ({ p, left: remainingOf(p, entries) })).filter((x) => x.left > 0);
  const total = pool.reduce((n, x) => n + x.left, 0);
  if (total === 0) return null;
  let r = Math.floor(rng() * total);
  if (r >= total) r = total - 1;
  for (const x of pool) {
    if (r < x.left) return x.p;
    r -= x.left;
  }
  return pool[pool.length - 1].p;
}

export type MgResult = { ok: true; entries: MinigameEntry[]; prize?: Prize } | { ok: false; error: string };

function update(entries: MinigameEntry[], key: string, f: (e: MinigameEntry) => MinigameEntry): MinigameEntry[] {
  return entries.map((e) => (e.athleteKey === key ? f(e) : e));
}

export function setParticipated(entries: MinigameEntry[], key: string, value: boolean): MgResult {
  const e = entries.find((x) => x.athleteKey === key);
  if (!e) return { ok: false, error: 'Không tìm thấy VĐV.' };
  if (!value && e.prizeIds.length) return { ok: false, error: 'VĐV đã nhận quà, hãy thu hồi quà trước.' };
  return {
    ok: true,
    entries: update(entries, key, (x) => ({ ...x, participated: value, hit: value ? x.hit : null })),
  };
}

export function setHit(entries: MinigameEntry[], key: string, hit: boolean): MgResult {
  const e = entries.find((x) => x.athleteKey === key);
  if (!e) return { ok: false, error: 'Không tìm thấy VĐV.' };
  if (!hit && e.prizeIds.length) return { ok: false, error: 'VĐV đã nhận quà, hãy thu hồi quà trước.' };
  return { ok: true, entries: update(entries, key, (x) => ({ ...x, participated: true, hit })) };
}

export function awardRandomPrize(
  entries: MinigameEntry[],
  prizes: Prize[],
  key: string,
  allowMultiple: boolean,
  rng: Rng = Math.random,
): MgResult {
  const e = entries.find((x) => x.athleteKey === key);
  if (!e) return { ok: false, error: 'Không tìm thấy VĐV.' };
  if (!e.hit) return { ok: false, error: 'Chỉ VĐV đánh trúng mục tiêu mới được bốc quà.' };
  if (e.prizeIds.length && !allowMultiple) return { ok: false, error: 'VĐV này đã nhận quà.' };
  const prize = pickPrize(prizes, entries, rng);
  if (!prize) return { ok: false, error: 'Đã hết quà.' };
  return { ok: true, prize, entries: update(entries, key, (x) => ({ ...x, prizeIds: [...x.prizeIds, prize.id] })) };
}

export function assignPrize(
  entries: MinigameEntry[],
  prizes: Prize[],
  key: string,
  prizeId: string,
  allowMultiple: boolean,
): MgResult {
  const e = entries.find((x) => x.athleteKey === key);
  const prize = prizes.find((p) => p.id === prizeId);
  if (!e || !prize) return { ok: false, error: 'Dữ liệu không hợp lệ.' };
  if (!e.hit) return { ok: false, error: 'Chỉ VĐV đánh trúng mục tiêu mới được nhận quà.' };
  if (e.prizeIds.length && !allowMultiple) return { ok: false, error: 'VĐV này đã nhận quà.' };
  if (remainingOf(prize, entries) <= 0) return { ok: false, error: `"${prize.name}" đã hết.` };
  return { ok: true, prize, entries: update(entries, key, (x) => ({ ...x, prizeIds: [...x.prizeIds, prize.id] })) };
}

export function revokePrizes(entries: MinigameEntry[], key: string): MinigameEntry[] {
  return update(entries, key, (x) => ({ ...x, prizeIds: [] }));
}
