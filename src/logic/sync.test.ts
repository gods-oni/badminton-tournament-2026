import { describe, expect, it } from 'vitest';
import { applyRemoteScore, publicState, tokenMap, type RemoteScore } from './sync';
import { demoState } from './demo';
import * as T from './tournament';

const pick = () => {
  const s = demoState();
  const m = s.matches.find((x) => x.status === 'ready')!;
  return { s, m };
};
const rs = (token: string, h: string, status: 'live' | 'completed' = 'live', t = 1000): RemoteScore => ({
  token,
  history: h.split('') as ('A' | 'B')[],
  scoreA: h.split('').filter((c) => c === 'A').length,
  scoreB: h.split('').filter((c) => c === 'B').length,
  status,
  updatedAt: t,
});

describe('Đồng bộ điểm từ điện thoại trọng tài', () => {
  it('áp dụng điểm hợp lệ, trận chuyển sang LIVE', () => {
    const { s, m } = pick();
    const r = applyRemoteScore(s, m.id, rs(m.token, 'AAB'));
    expect(r.applied && r.state.matches.find((x) => x.id === m.id)).toMatchObject({ scoreA: 2, scoreB: 1, status: 'live' });
  });
  it('từ chối sai mã truy cập', () => {
    const { s, m } = pick();
    expect(applyRemoteScore(s, m.id, rs('sai', 'A')).applied).toBe(false);
  });
  it('từ chối tỉ số không khớp lịch sử hoặc vượt luật', () => {
    const { s, m } = pick();
    expect(applyRemoteScore(s, m.id, { ...rs(m.token, 'AA'), scoreA: 9 }).applied).toBe(false);
    expect(applyRemoteScore(s, m.id, rs(m.token, 'A'.repeat(16))).applied).toBe(false);
  });
  it('kết thúc trận khi trọng tài xác nhận, cập nhật bảng xếp hạng', () => {
    const { s, m } = pick();
    const r = applyRemoteScore(s, m.id, rs(m.token, 'A'.repeat(15), 'completed'));
    if (!r.applied) throw new Error(r.reason);
    const mm = r.state.matches.find((x) => x.id === m.id)!;
    expect(mm).toMatchObject({ status: 'completed', winner: 'A' });
    const row = T.rankings(r.state)[mm.group!].find((x) => x.teamId === mm.teamA)!;
    const before = T.rankings(s)[mm.group!].find((x) => x.teamId === mm.teamA)!;
    expect(row.wins).toBe(before.wins + 1);
  });
  it('bỏ qua bản ghi cũ sau khi BTC mở lại trận', () => {
    const { s, m } = pick();
    const r1 = applyRemoteScore(s, m.id, rs(m.token, 'A'.repeat(15), 'completed', 1000));
    if (!r1.applied) throw new Error();
    const re = T.reopenMatch(r1.state, m.id);
    if (!re.ok) throw new Error();
    expect(applyRemoteScore(re.state, m.id, rs(m.token, 'A'.repeat(15), 'completed', 1000)).applied).toBe(false);
    expect(applyRemoteScore(re.state, m.id, rs(m.token, 'A'.repeat(14), 'live', 2000)).applied).toBe(true);
  });
  it('không ghi đè trận BTC đã kết thúc', () => {
    const s = demoState();
    const done = s.matches.find((x) => x.status === 'completed')!;
    expect(applyRemoteScore(s, done.id, rs(done.token, 'A', 'live', 5)).applied).toBe(false);
  });
  it('bản công khai không chứa mã truy cập', () => {
    const s = demoState();
    const p = publicState(s);
    expect(p.matches.every((m) => m.token === '')).toBe(true);
    expect(JSON.stringify(p)).not.toContain(s.matches[0].token);
    expect(Object.keys(tokenMap(s)).length).toBe(41);
  });
});
