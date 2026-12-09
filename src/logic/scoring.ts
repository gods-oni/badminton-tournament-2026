import type { Match, MatchStatus, ScoreRules, Side, Stage } from './types';

export const GROUP_RULES: ScoreRules = { target: 15, cap: 19 };
export const KNOCKOUT_RULES: ScoreRules = { target: 21, cap: 25 };

export function rulesFor(stage: Stage): ScoreRules {
  return stage === 'group' ? GROUP_RULES : KNOCKOUT_RULES;
}

/**
 * Tỉ số kết thúc hợp lệ theo luật rally point:
 * - Đạt `target` khi đối thủ <= target-2, hoặc
 * - Vượt target thì phải hơn đúng 2 điểm (game dừng ngay khi cách 2), hoặc
 * - Đến `cap` (điểm vàng) khi hòa cap-1: cap–(cap-1).
 */
export function isValidFinalScore(a: number, b: number, rules: ScoreRules): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  if (w === rules.target && l <= rules.target - 2) return true;
  if (w > rules.target && w <= rules.cap && l === w - 2) return true;
  if (w === rules.cap && l === rules.cap - 1) return true;
  return false;
}

/** Tỉ số có thể xuất hiện trong lúc đang đánh (chưa kết thúc) */
export function isReachableInProgress(a: number, b: number, rules: ScoreRules): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  if (isValidFinalScore(a, b, rules)) return false;
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  if (w < rules.target) return true;
  // đã qua target: chỉ có thể đang dẫn 1 hoặc hòa, và chưa vượt cap
  return w < rules.cap && w - l <= 1;
}

export function isGameOver(a: number, b: number, rules: ScoreRules): boolean {
  return isValidFinalScore(a, b, rules);
}

export function winnerOf(a: number, b: number, rules: ScoreRules): Side | null {
  if (!isValidFinalScore(a, b, rules)) return null;
  return a > b ? 'A' : 'B';
}

export const SCORABLE: MatchStatus[] = ['scheduled', 'ready', 'live'];

export type ScoreResult = { ok: true; match: Match } | { ok: false; error: string };

export function canScore(match: Match): string | null {
  if (match.status === 'completed') return 'Trận đã kết thúc, không thể ghi thêm điểm.';
  if (match.status === 'cancelled') return 'Trận đã bị hủy.';
  if (match.status === 'suspended') return 'Trận đang tạm dừng.';
  if (!match.teamA || !match.teamB) return 'Trận chưa xác định đủ hai đội.';
  return null;
}

export function addPoint(match: Match, side: Side): ScoreResult {
  const blocked = canScore(match);
  if (blocked) return { ok: false, error: blocked };
  const rules = rulesFor(match.stage);
  if (isGameOver(match.scoreA, match.scoreB, rules)) {
    return { ok: false, error: 'Đã có đội thắng. Hãy xác nhận kết quả hoặc hoàn tác.' };
  }
  const scoreA = match.scoreA + (side === 'A' ? 1 : 0);
  const scoreB = match.scoreB + (side === 'B' ? 1 : 0);
  return {
    ok: true,
    match: { ...match, scoreA, scoreB, history: [...match.history, side], status: 'live' },
  };
}

/** Hoàn tác điểm gần nhất */
export function undoPoint(match: Match): ScoreResult {
  const blocked = canScore(match);
  if (blocked) return { ok: false, error: blocked };
  if (match.history.length === 0) return { ok: false, error: 'Không có điểm nào để hoàn tác.' };
  const last = match.history[match.history.length - 1];
  return {
    ok: true,
    match: {
      ...match,
      scoreA: match.scoreA - (last === 'A' ? 1 : 0),
      scoreB: match.scoreB - (last === 'B' ? 1 : 0),
      history: match.history.slice(0, -1),
    },
  };
}

/** Trừ 1 điểm của một đội (sửa nhầm). Chỉ cho phép nếu điểm gần nhất của đội đó có thể gỡ. */
export function removePoint(match: Match, side: Side): ScoreResult {
  const blocked = canScore(match);
  if (blocked) return { ok: false, error: blocked };
  const idx = match.history.lastIndexOf(side);
  if (idx < 0) return { ok: false, error: 'Đội này chưa có điểm.' };
  const history = [...match.history.slice(0, idx), ...match.history.slice(idx + 1)];
  return {
    ok: true,
    match: {
      ...match,
      history,
      scoreA: history.filter((s) => s === 'A').length,
      scoreB: history.filter((s) => s === 'B').length,
    },
  };
}

/** Xác nhận kết quả – chỉ khi tỉ số hợp lệ */
export function finalizeMatch(match: Match): ScoreResult {
  if (match.status === 'completed') return { ok: false, error: 'Trận đã được xác nhận.' };
  const rules = rulesFor(match.stage);
  const w = winnerOf(match.scoreA, match.scoreB, rules);
  if (!w) return { ok: false, error: 'Tỉ số chưa hợp lệ để kết thúc trận.' };
  return { ok: true, match: { ...match, status: 'completed', winner: w } };
}

/** Ban tổ chức nhập/sửa trực tiếp kết quả */
export function setResult(match: Match, a: number, b: number): ScoreResult {
  if (!match.teamA || !match.teamB) return { ok: false, error: 'Trận chưa xác định đủ hai đội.' };
  const rules = rulesFor(match.stage);
  const w = winnerOf(a, b, rules);
  if (!w) {
    return {
      ok: false,
      error: `Tỉ số ${a}–${b} không hợp lệ (chạm ${rules.target}, cách 2 điểm, tối đa ${rules.cap}).`,
    };
  }
  return {
    ok: true,
    match: { ...match, scoreA: a, scoreB: b, history: syntheticHistory(a, b), status: 'completed', winner: w },
  };
}

/** Mở lại trận đã kết thúc để sửa */
export function reopenMatch(match: Match): ScoreResult {
  if (match.status !== 'completed') return { ok: false, error: 'Chỉ mở lại được trận đã kết thúc.' };
  return { ok: true, match: { ...match, status: 'live', winner: null } };
}

function syntheticHistory(a: number, b: number): Side[] {
  // xen kẽ điểm, điểm cuối thuộc đội thắng
  const h: Side[] = [];
  let x = 0;
  let y = 0;
  const winner: Side = a > b ? 'A' : 'B';
  while (x + y < a + b - 1) {
    if (x < a - (winner === 'A' ? 1 : 0) && (x <= y || y >= b - (winner === 'B' ? 1 : 0))) {
      h.push('A');
      x++;
    } else {
      h.push('B');
      y++;
    }
  }
  h.push(winner);
  return h;
}
