import type { Match, MatchStatus, ScoreRules, Side, Stage } from './types';

// Luật mặc định (giải 12/12/2026): chạm 15 (vòng bảng) / 21 (knock-out) là thắng, không cần cách 2 điểm.
export const GROUP_RULES: ScoreRules = { target: 15, cap: 15, winBy2: false };
export const KNOCKOUT_RULES: ScoreRules = { target: 21, cap: 21, winBy2: false };

/** Luật của một trận: theo cấu hình đã gắn vào trận, nếu không có thì theo vòng */
export function rulesFor(m: Pick<Match, 'stage' | 'rules'> | Stage): ScoreRules {
  if (typeof m === 'string') return m === 'group' ? GROUP_RULES : KNOCKOUT_RULES;
  return m.rules ?? (m.stage === 'group' ? GROUP_RULES : KNOCKOUT_RULES);
}

function deuce(r: ScoreRules): boolean {
  return !!r.winBy2 && r.cap > r.target;
}

/** Mô tả ngắn của luật, vd "Chạm 21, cách 2, tối đa 30" */
export function rulesLabel(r: ScoreRules): string {
  return deuce(r) ? `Chạm ${r.target}, cách 2 điểm, tối đa ${r.cap}` : `Chạm ${r.target} là thắng`;
}

/**
 * Tỉ số kết thúc hợp lệ.
 * - Không cần cách 2: đội thắng chạm đúng `target`, đội thua dưới `target`.
 * - Cần cách 2: đạt `target` khi hơn ≥2; quá `target` phải hơn đúng 2; đến `cap` là thắng.
 */
export function isValidFinalScore(a: number, b: number, rules: ScoreRules): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  if (!deuce(rules)) return w === rules.target && l < rules.target;
  if (w < rules.target || w > rules.cap) return false;
  if (w === rules.target) return l <= w - 2;
  if (w === rules.cap) return l === w - 1 || l === w - 2;
  return l === w - 2;
}

/** Tỉ số có thể xuất hiện trong lúc đang đánh (chưa kết thúc) */
export function isReachableInProgress(a: number, b: number, rules: ScoreRules): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return false;
  if (isValidFinalScore(a, b, rules)) return false;
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  if (!deuce(rules)) return w < rules.target;
  if (w < rules.target) return true;
  return w < rules.cap && w - l <= 1;
}

/** Hai đội cùng ở điểm mà điểm tiếp theo quyết định trận */
export function isGoldenPoint(a: number, b: number, rules: ScoreRules): boolean {
  const g = deuce(rules) ? rules.cap - 1 : rules.target - 1;
  return a === g && b === g;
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
  const rules = rulesFor(match);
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
  const rules = rulesFor(match);
  const w = winnerOf(match.scoreA, match.scoreB, rules);
  if (!w) return { ok: false, error: 'Tỉ số chưa hợp lệ để kết thúc trận.' };
  return { ok: true, match: { ...match, status: 'completed', winner: w } };
}

/** Ban tổ chức nhập/sửa trực tiếp kết quả */
export function setResult(match: Match, a: number, b: number): ScoreResult {
  if (!match.teamA || !match.teamB) return { ok: false, error: 'Trận chưa xác định đủ hai đội.' };
  const rules = rulesFor(match);
  const w = winnerOf(a, b, rules);
  if (!w) {
    return {
      ok: false,
      error: `Tỉ số ${a}–${b} không hợp lệ (${rulesLabel(rules)}).`,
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
