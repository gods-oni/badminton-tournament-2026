import * as sc from './scoring';
import { recompute } from './tournament';
import type { Side, TournamentState } from './types';

/** Bản ghi điểm do điện thoại trọng tài gửi lên (collection `scores/{matchId}`) */
export interface RemoteScore {
  token: string;
  history: Side[];
  scoreA: number;
  scoreB: number;
  status: 'live' | 'completed';
  /** ms */
  updatedAt: number;
}

/** Bản công khai: bỏ mã truy cập trận để màn hình TV/khán giả không thấy được */
export function publicState(s: TournamentState): TournamentState {
  const { remoteApplied: _omit, ...rest } = s;
  void _omit;
  return { ...rest, matches: s.matches.map((m) => ({ ...m, token: '' })) };
}

export function tokenMap(s: TournamentState): Record<string, string> {
  return Object.fromEntries(s.matches.map((m) => [m.id, m.token]));
}

export type ApplyResult = { applied: true; state: TournamentState } | { applied: false; reason: string };

/**
 * Áp dụng điểm từ điện thoại trọng tài vào dữ liệu chính.
 * - Phải đúng mã truy cập của trận;
 * - Chỉ áp dụng bản ghi mới hơn lần áp dụng trước (để BTC mở lại trận không bị ghi đè bởi bản cũ);
 * - Không ghi đè trận BTC đã kết thúc / hủy / tạm dừng;
 * - Diễn lại từng điểm bằng luật tính điểm để kiểm tra hợp lệ.
 */
export function applyRemoteScore(s: TournamentState, matchId: string, r: RemoteScore): ApplyResult {
  const m = s.matches.find((x) => x.id === matchId);
  if (!m) return { applied: false, reason: 'Không có trận.' };
  if (!r || typeof r.token !== 'string' || r.token !== m.token) return { applied: false, reason: 'Sai mã truy cập.' };
  const last = s.remoteApplied?.[matchId] ?? 0;
  if (!(r.updatedAt > last)) return { applied: false, reason: 'Bản ghi cũ.' };
  const mark = (state: TournamentState): TournamentState => ({
    ...state,
    remoteApplied: { ...(state.remoteApplied ?? {}), [matchId]: r.updatedAt },
  });
  if (m.status === 'completed' || m.status === 'cancelled' || m.status === 'suspended') {
    return { applied: false, reason: 'Trận không nhận điểm.' };
  }
  if (!Array.isArray(r.history) || r.history.length > 60) return { applied: false, reason: 'Dữ liệu điểm không hợp lệ.' };
  let cur = { ...m, scoreA: 0, scoreB: 0, history: [] as Side[], status: 'live' as const, winner: null };
  for (const side of r.history) {
    if (side !== 'A' && side !== 'B') return { applied: false, reason: 'Dữ liệu điểm không hợp lệ.' };
    const res = sc.addPoint(cur, side);
    if (!res.ok) return { applied: false, reason: res.error };
    cur = res.match as typeof cur;
  }
  if (cur.scoreA !== r.scoreA || cur.scoreB !== r.scoreB) return { applied: false, reason: 'Tỉ số không khớp lịch sử điểm.' };
  let next = cur as typeof m;
  if (r.status === 'completed') {
    const f = sc.finalizeMatch(next);
    if (!f.ok) return { applied: false, reason: f.error };
    next = f.match;
  } else if (next.history.length === 0) {
    next = { ...next, status: m.status === 'scheduled' ? 'scheduled' : 'ready' };
  }
  const state = { ...s, matches: s.matches.map((x) => (x.id === matchId ? next : x)) };
  return { applied: true, state: mark(recompute(state)) };
}
