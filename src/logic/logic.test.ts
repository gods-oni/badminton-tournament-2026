import { describe, expect, it } from 'vitest';
import * as sc from './scoring';
import { rankGroup } from './ranking';
import { BRACKET, championId } from './knockout';
import * as mg from './minigame';
import { autoSchedule, capacitySummary, courtsAt, validateSchedule } from './schedule';
import * as T from './tournament';
import { demoState } from './demo';
import type { Match, MinigameEntry, Settings, Side, Team, TournamentState } from './types';

function m(partial: Partial<Match> = {}): Match {
  return {
    id: 'X',
    code: 'X',
    stage: 'group',
    group: 'A',
    round: 1,
    order: 0,
    teamA: 'a',
    teamB: 'b',
    scoreA: 0,
    scoreB: 0,
    history: [],
    status: 'live',
    court: 1,
    start: 0,
    token: 'tok',
    winner: null,
    ...partial,
  };
}

function play(match: Match, seq: string): Match {
  let cur = match;
  for (const ch of seq) {
    const r = sc.addPoint(cur, ch as Side);
    if (!r.ok) throw new Error(r.error);
    cur = r.match;
  }
  return cur;
}

const rep = (s: string, n: number) => s.repeat(n);

// ======================= SCORING =======================
describe('Tính điểm – vòng bảng (chạm 15 là thắng)', () => {
  it('thắng hợp lệ 15–10', () => {
    expect(sc.isValidFinalScore(15, 10, sc.GROUP_RULES)).toBe(true);
    const x = play(m(), rep('AB', 10) + rep('A', 5));
    expect([x.scoreA, x.scoreB]).toEqual([15, 10]);
    expect(sc.finalizeMatch(x)).toMatchObject({ ok: true, match: { winner: 'A', status: 'completed' } });
  });
  it('15–14 hợp lệ (không cần cách 2 điểm)', () => {
    expect(sc.isValidFinalScore(15, 14, sc.GROUP_RULES)).toBe(true);
    const x = play(m(), rep('AB', 14) + 'A');
    expect(sc.isGameOver(x.scoreA, x.scoreB, sc.GROUP_RULES)).toBe(true);
    expect(sc.finalizeMatch(x)).toMatchObject({ ok: true, match: { winner: 'A' } });
    expect(sc.setResult(m(), 14, 15)).toMatchObject({ ok: true, match: { winner: 'B' } });
  });
  it('không vượt quá 15, chưa chạm 15 thì chưa kết thúc', () => {
    expect(sc.isValidFinalScore(16, 14, sc.GROUP_RULES)).toBe(false);
    expect(sc.isValidFinalScore(14, 10, sc.GROUP_RULES)).toBe(false);
    expect(sc.isValidFinalScore(15, 15, sc.GROUP_RULES)).toBe(false);
    expect(sc.setResult(m(), 17, 15).ok).toBe(false);
  });
  it('14–14: điểm tiếp theo thắng, sau đó không ghi thêm', () => {
    const x = play(m(), rep('AB', 14));
    const y = play(x, 'B');
    expect([y.scoreA, y.scoreB]).toEqual([14, 15]);
    expect(sc.winnerOf(14, 15, sc.GROUP_RULES)).toBe('B');
    expect(sc.addPoint(y, 'A').ok).toBe(false);
  });
});

describe('Tính điểm – knock-out (chạm 21 là thắng)', () => {
  const ko = m({ stage: 'qf' });
  it('thắng hợp lệ 21–18', () => {
    expect(sc.setResult(ko, 21, 18)).toMatchObject({ ok: true, match: { winner: 'A' } });
  });
  it('21–20 hợp lệ', () => {
    expect(sc.isValidFinalScore(21, 20, sc.KNOCKOUT_RULES)).toBe(true);
    const x = play(ko, rep('AB', 20) + 'A');
    expect(sc.finalizeMatch(x).ok).toBe(true);
  });
  it('không vượt quá 21', () => {
    expect(sc.isValidFinalScore(23, 21, sc.KNOCKOUT_RULES)).toBe(false);
    expect(sc.isValidFinalScore(25, 24, sc.KNOCKOUT_RULES)).toBe(false);
  });
  it('20–20: điểm tiếp theo thắng ở 21', () => {
    const x = play(ko, rep('AB', 20) + 'A');
    expect([x.scoreA, x.scoreB]).toEqual([21, 20]);
    expect(sc.addPoint(x, 'B').ok).toBe(false);
  });
});

describe('Tính điểm – thao tác', () => {
  it('hoàn tác điểm gần nhất', () => {
    const x = play(m(), 'AAB');
    const r = sc.undoPoint(x);
    expect(r.ok && [r.match.scoreA, r.match.scoreB]).toEqual([2, 0]);
  });
  it('-1 điểm cho một đội', () => {
    const x = play(m(), 'AAB');
    const r = sc.removePoint(x, 'A');
    expect(r.ok && [r.match.scoreA, r.match.scoreB]).toEqual([1, 1]);
  });
  it('không ghi điểm sau khi trận kết thúc', () => {
    const x = play(m(), rep('A', 15));
    expect(sc.addPoint(x, 'B').ok).toBe(false); // game over chưa xác nhận
    const f = sc.finalizeMatch(x);
    if (!f.ok) throw new Error();
    expect(sc.addPoint(f.match, 'A').ok).toBe(false);
    expect(sc.undoPoint(f.match).ok).toBe(false);
    const re = sc.reopenMatch(f.match);
    expect(re.ok && re.match.status).toBe('live');
  });
});

// ======================= RANKING =======================
function res(a: string, b: string, sa: number, sb: number, id = `${a}${b}`): Match {
  return m({ id, code: id, teamA: a, teamB: b, scoreA: sa, scoreB: sb, status: 'completed', winner: sa > sb ? 'A' : 'B' });
}

describe('Xếp hạng bảng', () => {
  it('theo số trận thắng', () => {
    const r = rankGroup(['a', 'b', 'c'], [res('a', 'b', 15, 3), res('a', 'c', 15, 3), res('b', 'c', 15, 3)]);
    expect(r.map((x) => x.teamId)).toEqual(['a', 'b', 'c']);
    expect(r[0]).toMatchObject({ played: 2, wins: 2, losses: 0, pointsFor: 30, pointsAgainst: 6, diff: 24 });
  });
  it('2 đội bằng thắng: đối đầu (kể cả khi hiệu số kém hơn)', () => {
    // a và b cùng 2 thắng; a thắng b; b có hiệu số tốt hơn
    const ms = [
      res('a', 'b', 15, 13),
      res('a', 'c', 15, 13),
      res('b', 'c', 15, 0),
      res('b', 'd', 15, 0),
      res('d', 'a', 15, 13),
      res('c', 'd', 15, 13),
    ];
    const r = rankGroup(['a', 'b', 'c', 'd'], ms);
    expect(r[0].wins).toBe(2);
    expect(r[1].wins).toBe(2);
    expect(r[0].teamId).toBe('a');
    expect(r[0].tiebreak).toBe('Đối đầu');
  });
  it('≥3 đội bằng thắng: bảng phụ', () => {
    // a,b,c đều 2 thắng tổng; trong bảng phụ a thắng 2? -> tạo vòng: a>b, b>c, c>a (hòa vòng phụ), rồi d thua hết, e...
    // Dùng 4 đội: a,b,c mỗi đội 2 thắng; bảng phụ: a thắng b và c => a nhất
    const ms = [
      res('a', 'b', 15, 10),
      res('a', 'c', 15, 10),
      res('b', 'c', 15, 10),
      res('d', 'a', 15, 10), // a: 2 thắng
      res('b', 'd', 15, 10), // b: 2 thắng
      res('c', 'd', 15, 10), // c: 1 thắng... cần c 2 thắng -> thêm e
      res('c', 'e', 15, 10),
      res('e', 'a', 15, 10),
      res('b', 'e', 15, 10),
      res('d', 'e', 15, 10),
    ];
    // a: thắng b,c ; thua d,e => 2 ; b: thắng c,d,e => 3. Điều chỉnh: kiểm tra bảng phụ tổng quát
    const r = rankGroup(['a', 'b', 'c', 'd', 'e'], ms);
    const wins = Object.fromEntries(r.map((x) => [x.teamId, x.wins]));
    expect(wins).toEqual({ a: 2, b: 3, c: 2, d: 2, e: 1 });
    // a, c, d hòa 2 thắng. Bảng phụ: a>c, c>d, d>a → vòng tròn, mỗi đội 1 thắng → hiệu số chung
    const tied = r.filter((x) => x.wins === 2).map((x) => x.teamId);
    expect(tied.length).toBe(3);
    // mini-table tách được khi không vòng tròn:
    const ms2 = [
      res('a', 'b', 15, 10),
      res('a', 'c', 15, 10),
      res('b', 'c', 15, 10),
      res('d', 'a', 15, 0),
      res('d', 'b', 15, 0),
      res('c', 'd', 15, 0),
    ];
    // a:2 (b,c) ; b:1 ; c:1 (d) ; d:2 (a,b) → a,d 2 thắng (hai đội) ; dùng 3 đội hòa:
    const ms3 = [
      res('a', 'b', 15, 13), res('a', 'c', 15, 13), res('b', 'c', 15, 0),
      res('a', 'x', 0, 15), res('b', 'x', 15, 0), res('c', 'x', 15, 0),
      res('b', 'y', 0, 15), res('c', 'y', 15, 0), res('a', 'y', 0, 15),
      res('x', 'y', 15, 0),
    ];
    // a: thắng b,c = 2 ; b: thắng c,x = 2 ; c: thắng x,y = 2 ; x: thắng a, y = 2?
    const r3 = rankGroup(['a', 'b', 'c', 'x', 'y'], ms3);
    const w3 = Object.fromEntries(r3.map((t) => [t.teamId, t.wins]));
    expect(w3).toEqual({ a: 2, b: 2, c: 2, x: 2, y: 2 });
    expect(rankGroup(['a', 'b', 'c', 'd'], ms2).length).toBe(4);
  });
  it('bảng phụ 3 đội tách được: a thắng cả b và c trong nhóm hòa', () => {
    // a,b,c mỗi đội 2 thắng; d 0 thắng. a thắng b,c; b thắng c; c thắng d; b thắng d? -> b 2, c 1... dựng cụ thể:
    // a: thắng b, c ; thua d          -> 2
    // b: thắng c, d ; thua a          -> 2
    // c: thắng d, e ; thua a, b       -> 2
    // d: thắng a ; thua b, c          -> 1
    const ms = [
      res('a', 'b', 15, 13), res('a', 'c', 15, 13), res('d', 'a', 15, 0),
      res('b', 'c', 15, 13), res('b', 'd', 15, 13),
      res('c', 'd', 15, 13), res('c', 'e', 15, 13),
    ];
    const r = rankGroup(['a', 'b', 'c', 'd', 'e'], ms);
    expect(r.slice(0, 3).map((x) => x.teamId)).toEqual(['a', 'b', 'c']);
    expect(r[0].tiebreak).toBe('Bảng phụ');
  });
  it('hiệu số khi bảng phụ vòng tròn', () => {
    // a>b, b>c, c>a ; mọi đội 1 thắng ; hiệu số khác nhau
    const ms = [res('a', 'b', 15, 0), res('b', 'c', 15, 10), res('c', 'a', 15, 12)];
    const r = rankGroup(['a', 'b', 'c'], ms);
    // a: +15 -3 = +12 ; b: -15 +5 = -10 ; c: -5 +3 = -2
    expect(r.map((x) => x.teamId)).toEqual(['a', 'c', 'b']);
    expect(r[0].tiebreak).toBe('Hiệu số');
  });
  it('tổng điểm ghi được khi hiệu số bằng nhau', () => {
    // vòng tròn, cùng hiệu số 0 nhưng tổng điểm khác
    const ms = [res('a', 'b', 15, 13), res('b', 'c', 15, 13), res('c', 'a', 17, 15)];
    // a: 15+15=30 ghi, 13+17=30 thua → 0 ; b: 13+15=28, 15+13=28 → 0 ; c: 13+17=30, 15+15=30 → 0
    const r = rankGroup(['a', 'b', 'c'], ms);
    expect(r[2].teamId).toBe('b');
    expect(r[0].tiebreak).toBeNull(); // a và c vẫn hòa tuyệt đối
    expect(r[0].unresolvedTie && r[1].unresolvedTie).toBe(true);
    expect(r[2].unresolvedTie).toBe(false);
  });
  it('BTC phân định thủ công khi vẫn hòa', () => {
    const ms = [res('a', 'b', 15, 13), res('b', 'c', 15, 13), res('c', 'a', 17, 15)];
    const r = rankGroup(['a', 'b', 'c'], ms, ['c', 'a']);
    expect(r.map((x) => x.teamId)).toEqual(['c', 'a', 'b']);
    expect(r[0].tiebreak).toBe('BTC quyết định');
    expect(r.some((x) => x.unresolvedTie)).toBe(false);
  });
});

// ======================= FULL WORKFLOW HELPERS =======================
function teams12(): Team[] {
  return Array.from({ length: 12 }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Đội ${i + 1}`,
    players: [`VĐV ${i * 2 + 1}`, `VĐV ${i * 2 + 2}`] as [string, string],
    group: (i < 6 ? 'A' : 'B') as 'A' | 'B',
    org: 'Transcosmos',
  }));
}

function must(r: T.OpResult): TournamentState {
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

function setup(): TournamentState {
  const s = T.emptyState();
  const teams = teams12();
  return must(T.generateFixtures({ ...s, teams, minigame: mg.registerAll(teams, []) }));
}

/** Đội có số nhỏ hơn luôn thắng, tỉ số khác nhau để không hòa */
function playGroups(s: TournamentState): TournamentState {
  let st = s;
  for (const match of st.matches.filter((x) => x.stage === 'group')) {
    const a = Number(match.teamA!.slice(1));
    const b = Number(match.teamB!.slice(1));
    const loserPts = Math.min(13, Math.abs(a - b));
    st = must(T.setResult(st, match.id, a < b ? 15 : loserPts, a < b ? loserPts : 15));
  }
  return st;
}

/** Dữ liệu cũ (giải 12/12) không lưu sơ đồ ⇒ dùng sơ đồ cố định */
function legacy(st: TournamentState): TournamentState {
  return T.recompute({ ...st, bracket: undefined });
}

describe('Knock-out (sơ đồ 12/12)', () => {
  const s = playGroups(legacy(setup()));
  const byCode = (st: TournamentState, c: string) => st.matches.find((x) => x.code === c)!;
  const r = T.rankings(s);
  const A = r.A.map((x) => x.teamId);
  const B = r.B.map((x) => x.teamId);

  it('xếp hạng đúng sau vòng bảng', () => {
    expect(A).toEqual(['t1', 't2', 't3', 't4', 't5', 't6']);
    expect(B).toEqual(['t7', 't8', 't9', 't10', 't11', 't12']);
    expect(r.A.every((x) => x.played === 5)).toBe(true);
  });
  it('cặp play-in đúng', () => {
    expect([byCode(s, 'P1').teamA, byCode(s, 'P1').teamB]).toEqual([A[2], B[5]]);
    expect([byCode(s, 'P2').teamA, byCode(s, 'P2').teamB]).toEqual([A[3], B[4]]);
    expect([byCode(s, 'P3').teamA, byCode(s, 'P3').teamB]).toEqual([B[2], A[5]]);
    expect([byCode(s, 'P4').teamA, byCode(s, 'P4').teamB]).toEqual([B[3], A[4]]);
    // play-in luôn chéo bảng
    for (const c of ['P1', 'P2', 'P3', 'P4']) {
      const g = (id: string | null) => s.teams.find((t) => t.id === id)!.group;
      expect(g(byCode(s, c).teamA)).not.toBe(g(byCode(s, c).teamB));
    }
  });
  it('hạt giống tứ kết đúng, đội thắng play-in đi tiếp', () => {
    let st = s;
    for (const c of ['P1', 'P2', 'P3', 'P4']) st = must(T.setResult(st, c, 21, 15)); // đội A thắng
    expect([byCode(st, 'QF1').teamA, byCode(st, 'QF1').teamB]).toEqual([A[0], B[3]]);
    expect([byCode(st, 'QF2').teamA, byCode(st, 'QF2').teamB]).toEqual([B[1], A[2]]);
    expect([byCode(st, 'QF3').teamA, byCode(st, 'QF3').teamB]).toEqual([B[0], A[3]]);
    expect([byCode(st, 'QF4').teamA, byCode(st, 'QF4').teamB]).toEqual([A[1], B[2]]);
    // hạt giống cao của play-in thắng → mọi cặp tứ kết đều chéo bảng
    for (const c of ['QF1', 'QF2', 'QF3', 'QF4']) {
      const g = (id: string | null) => st.teams.find((t) => t.id === id)!.group;
      expect(g(byCode(st, c).teamA)).not.toBe(g(byCode(st, c).teamB));
    }
    st = must(T.setResult(st, 'QF1', 21, 10));
    st = must(T.setResult(st, 'QF2', 18, 21));
    st = must(T.setResult(st, 'QF3', 21, 19));
    st = must(T.setResult(st, 'QF4', 21, 19));
    expect([byCode(st, 'SF1').teamA, byCode(st, 'SF1').teamB]).toEqual([A[0], A[2]]);
    expect([byCode(st, 'SF2').teamA, byCode(st, 'SF2').teamB]).toEqual([B[0], A[1]]);
    st = must(T.setResult(st, 'SF1', 21, 12));
    st = must(T.setResult(st, 'SF2', 14, 21));
    expect([byCode(st, 'F').teamA, byCode(st, 'F').teamB]).toEqual([A[0], A[1]]);
    expect(T.champion(st)).toBeNull();
    st = must(T.setResult(st, 'F', 21, 20));
    expect(championId(st.matches)).toBe(A[0]);
    expect(T.currentPhase(st)).toBe('finished');
  });
  it('không có trận tranh hạng 3; tổng 41 trận', () => {
    expect(BRACKET.length).toBe(11);
    expect(s.matches.length).toBe(41);
    expect(s.matches.filter((x) => x.stage === 'group').length).toBe(30);
    expect(s.matches.filter((x) => x.stage !== 'group').map((x) => x.code)).toEqual([
      'P1', 'P2', 'P3', 'P4', 'QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'F',
    ]);
    expect(s.matches.filter((x) => x.stage === 'final').length).toBe(1);
  });
  it('chưa xong vòng bảng thì knock-out là TBD', () => {
    const st = legacy(setup());
    expect(byCode(st, 'P1').teamA).toBeNull();
    expect(byCode(st, 'QF1').teamA).toBeNull();
  });
  it('trận đã có điểm không bị xóa khi mở lại trận trước đó', () => {
    let st = s;
    for (const c of ['P1', 'P2', 'P3', 'P4']) st = must(T.setResult(st, c, 21, 15));
    st = must(T.setResult(st, 'QF2', 21, 15));
    // mở lại một trận vòng bảng: bảng tạm chưa xong
    const g = st.matches.find((x) => x.stage === 'group')!;
    st = must(T.reopenMatch(st, g.id));
    expect(byCode(st, 'P1')).toMatchObject({ status: 'completed', scoreA: 21, scoreB: 15 });
    expect(byCode(st, 'QF2')).toMatchObject({ status: 'completed', scoreA: 21 });
    // sửa play-in chưa ảnh hưởng tứ kết đã đánh; tứ kết chưa đánh được điền lại
    st = must(T.reopenMatch(st, 'P2'));
    st = must(T.setResult(st, 'P2', 10, 21));
    expect(byCode(st, 'QF2').scoreA).toBe(21);
    expect(byCode(st, 'QF3').teamB).toBe(B[4]);
  });
});

// ======================= MINIGAME =======================
describe('Mini-game Lucky Gift', () => {
  const teams = teams12();
  const prizes = T.defaultPrizes();
  it('đăng ký đủ 24 VĐV', () => {
    const e = mg.registerAll(teams, []);
    expect(e.length).toBe(24);
    expect(new Set(e.map((x) => x.athleteKey)).size).toBe(24);
  });
  it('cập nhật trạng thái tham gia', () => {
    let e = mg.registerAll(teams, []);
    const r = mg.setParticipated(e, 't1:0', true);
    if (!r.ok) throw new Error();
    e = r.entries;
    expect(e.find((x) => x.athleteKey === 't1:0')!.participated).toBe(true);
    const h = mg.setHit(e, 't1:1', false);
    expect(h.ok && h.entries.find((x) => x.athleteKey === 't1:1')).toMatchObject({ participated: true, hit: false });
  });
  it('bốc quà ngẫu nhiên trong số quà còn lại', () => {
    const e = mg.registerAll(teams, []);
    const counts: Record<string, number> = {};
    for (let i = 0; i < 4000; i++) {
      const p = mg.pickPrize(prizes, e)!;
      counts[p.id] = (counts[p.id] ?? 0) + 1;
    }
    // tất cả loại đều xuất hiện, tỉ lệ ~ số lượng (8:4:2:2)
    expect(Object.keys(counts).sort()).toEqual(prizes.map((p) => p.id).sort());
    expect(counts['pz-small']).toBeGreaterThan(counts['pz-medium']);
    expect(counts['pz-medium']).toBeGreaterThan(counts['pz-special'] * 1.3);
    // rng cố định chọn đúng vị trí
    expect(mg.pickPrize(prizes, e, () => 0)!.id).toBe('pz-small');
    expect(mg.pickPrize(prizes, e, () => 0.999)!.id).toBe('pz-lucky');
  });
  it('kho quà giảm đúng và không chọn quà đã hết', () => {
    const few = [
      { id: 'x', name: 'X', tier: 'small' as const, quantity: 1 },
      { id: 'y', name: 'Y', tier: 'special' as const, quantity: 2 },
    ];
    let e: MinigameEntry[] = mg.registerAll(teams, []).map((x) => ({ ...x, participated: true, hit: true }));
    const keys = e.map((x) => x.athleteKey);
    const r1 = mg.assignPrize(e, few, keys[0], 'x', false);
    if (!r1.ok) throw new Error(r1.error);
    e = r1.entries;
    expect(mg.remainingOf(few[0], e)).toBe(0);
    expect(mg.assignPrize(e, few, keys[1], 'x', false).ok).toBe(false);
    for (let i = 0; i < 50; i++) expect(mg.pickPrize(few, e)!.id).toBe('y');
    let st = e;
    for (const k of keys.slice(1, 3)) {
      const r = mg.awardRandomPrize(st, few, k, false);
      if (!r.ok) throw new Error(r.error);
      st = r.entries;
    }
    expect(mg.totalRemaining(few, st)).toBe(0);
    const none = mg.awardRandomPrize(st, few, keys[5], false);
    expect(none.ok).toBe(false);
  });
  it('chặn trao nhiều quà cho 1 VĐV trừ khi được phép', () => {
    let e: MinigameEntry[] = mg.registerAll(teams, []).map((x) => ({ ...x, participated: true, hit: true }));
    const r = mg.awardRandomPrize(e, prizes, 't1:0', false);
    if (!r.ok) throw new Error();
    e = r.entries;
    expect(mg.awardRandomPrize(e, prizes, 't1:0', false).ok).toBe(false);
    expect(mg.awardRandomPrize(e, prizes, 't1:0', true).ok).toBe(true);
  });
  it('không trao quà khi chưa đánh trúng', () => {
    const e = mg.registerAll(teams, []);
    expect(mg.awardRandomPrize(e, prizes, 't1:0', false).ok).toBe(false);
  });
});

// ======================= SCHEDULING =======================
describe('Xếp lịch sân', () => {
  const settings: Settings = T.defaultSettings();
  it('4 sân trong 2 giờ đầu, sau đó còn 2 sân', () => {
    expect(courtsAt(0, settings.courtWindows)).toBe(4);
    expect(courtsAt(119, settings.courtWindows)).toBe(4);
    expect(courtsAt(120, settings.courtWindows)).toBe(2);
    expect(courtsAt(239, settings.courtWindows)).toBe(2);
    expect(courtsAt(240, settings.courtWindows)).toBe(0);
    const s = setup();
    const after = s.matches.filter((x) => x.start! >= 120 && x.start! < 240);
    expect(after.every((x) => x.court! <= 2)).toBe(true);
  });
  it('lịch tự động không trùng sân, không trùng đội, đủ nghỉ, đúng thứ tự', () => {
    const s = setup();
    const issues = validateSchedule(s.matches, s.settings);
    const kinds = issues.filter((i) => i.matchIds.length).map((i) => i.kind);
    expect(kinds.filter((k) => ['court', 'team', 'rest', 'dependency', 'availability', 'break'].includes(k))).toEqual([]);
    expect(s.matches.every((x) => x.start !== null && x.court !== null)).toBe(true);
  });
  it('phát hiện trùng sân và trùng đội', () => {
    const s = setup();
    const [a, b] = s.matches;
    const bad = s.matches.map((x) => (x.id === b.id ? { ...x, court: a.court, start: a.start } : x));
    const kinds = validateSchedule(bad, s.settings).map((i) => i.kind);
    expect(kinds).toContain('court');
    const g = s.matches.filter((x) => x.stage === 'group');
    const sameTeam = g.find((x) => x.id !== g[0].id && [x.teamA, x.teamB].includes(g[0].teamA))!;
    const bad2 = s.matches.map((x) => (x.id === sameTeam.id ? { ...x, court: 9, start: g[0].start } : x));
    expect(validateSchedule(bad2, s.settings).map((i) => i.kind)).toContain('team');
    expect(validateSchedule(bad2, s.settings).map((i) => i.kind)).toContain('availability');
  });
  it('cảnh báo nghỉ không đủ', () => {
    const s = setup();
    const g = s.matches.filter((x) => x.stage === 'group');
    const t = g[0].teamA;
    const next = g.find((x) => x.id !== g[0].id && [x.teamA, x.teamB].includes(t))!;
    const bad = s.matches.map((x) =>
      x.id === next.id ? { ...x, court: 3, start: g[0].start! + s.settings.groupMatchMinutes + 5 } : x,
    );
    const rest = validateSchedule(bad, s.settings).filter((i) => i.kind === 'rest');
    expect(rest.length).toBeGreaterThan(0);
  });
  it('cảnh báo vượt công suất khi không xếp đủ 41 trận trong 4 giờ', () => {
    const s = setup();
    const cap = capacitySummary(s.matches, s.settings);
    expect(cap.availableCourtMinutes).toBe(720 - 20);
    // 30×(15+5) + 11×(20+5) = 875 phút-sân > 700
    expect(cap.requiredCourtMinutes).toBe(875);
    expect(cap.feasible).toBe(false);
    expect(validateSchedule(s.matches, s.settings)[0]).toMatchObject({ kind: 'overtime', severity: 'error' });
  });
  it('khả thi khi thời lượng trận ngắn hơn', () => {
    const s = setup();
    const fast = { ...s.settings, groupMatchMinutes: 10, koMatchMinutes: 12, transitionMinutes: 2, minRestMinutes: 5, breaks: [] };
    const ms = autoSchedule(s.matches, fast);
    const cap = capacitySummary(ms, fast);
    expect(cap.requiredCourtMinutes).toBeLessThanOrEqual(cap.availableCourtMinutes);
    expect(cap.projectedEnd).not.toBeNull();
  });
});

// ======================= END-TO-END (logic) =======================
describe('Luồng đầy đủ', () => {
  it('từ cấu hình đến nhà vô địch và mini-game', () => {
    let s = T.emptyState();
    // 1. Chưa nhập VĐV thì không tạo lịch được
    expect(T.generateFixtures(s).ok).toBe(false);
    // 2. Nhập 12 đội, 24 VĐV
    for (const t of teams12()) s = must(T.updateTeam(s, t));
    expect(T.validateTeams(s.teams)).toEqual([]);
    // 3. Đổi bảng (trước khi bắt đầu) – bảng lệch thì bị chặn
    const moved = must(T.updateTeam(s, { ...s.teams[0], group: 'B' }));
    expect(T.generateFixtures(moved).ok).toBe(false);
    // 4. Tạo 30 trận vòng bảng + 11 knock-out
    s = must(T.generateFixtures(s));
    expect(s.matches.filter((x) => x.stage === 'group').length).toBe(30);
    for (const id of s.teams.map((t) => t.id)) {
      expect(s.matches.filter((x) => x.teamA === id || x.teamB === id).length).toBe(5);
    }
    // 5. Lịch đã có sân/giờ
    expect(s.matches.every((x) => x.court !== null)).toBe(true);
    // 6. Trọng tài mở trận qua mã QR (payload + token)
    const first = s.matches[0];
    const payload = T.decodePayload(
      T.encodePayload({
        id: first.id, code: first.code, stage: first.stage, court: first.court, time: '08:00',
        a: ['Đội 1', 'Nguyễn Văn Á', 'Trần Thị Ơ'], b: ['Đội 2', 'x', 'y'], token: first.token,
      }),
    )!;
    expect(payload.token).toBe(first.token);
    expect(payload.a[1]).toBe('Nguyễn Văn Á');
    // 7. Ghi điểm như trọng tài
    for (let i = 0; i < 15; i++) s = must(T.addPoint(s, first.id, 'A'));
    expect(T.addPoint(s, first.id, 'A').ok).toBe(false);
    s = must(T.finalizeMatch(s, first.id));
    expect(T.addPoint(s, first.id, 'B').ok).toBe(false);
    // 8. Bảng xếp hạng cập nhật
    const r = T.rankings(s)[first.group!];
    expect(r[0].teamId).toBe(first.teamA);
    expect(r[0].wins).toBe(1);
    // Đổi bảng sau khi bắt đầu bị chặn
    expect(T.updateTeam(s, { ...s.teams[0], group: 'B' }).ok).toBe(false);
    // 9. Mã kết quả từ thiết bị trọng tài khác
    const second = s.matches[1];
    const code = T.resultCode(second, 15, 12);
    expect(T.importResult(s, code.replace(/-[0-9A-Z]{3}$/, '-ZZZ')).ok).toBe(false);
    s = must(T.importResult(s, code));
    expect(s.matches[1]).toMatchObject({ status: 'completed', scoreA: 15, scoreB: 12 });
    // 10. Hoàn tất vòng bảng → cả 12 đội vào knock-out
    s = playGroups(s);
    const ko = s.matches.filter((x) => x.stage !== 'group');
    const koTeams = new Set(ko.filter((x) => x.stage === 'playin' || x.stage === 'qf').flatMap((x) => [x.teamA, x.teamB]).filter(Boolean));
    expect(koTeams.size).toBe(12);
    expect(T.currentPhase(s)).toBe('knockout');
    // 11. Đánh hết knock-out
    for (const code of ['P1', 'P2', 'P3', 'P4', 'QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'F']) {
      s = must(T.setResult(s, code, 21, 17));
    }
    expect(T.champion(s)?.id).toBe('t1');
    // 12. Mini-game
    expect(s.minigame.length).toBe(24);
    let mgS = must(T.mgHit(s, 't3:0', true));
    mgS = must(T.mgAwardRandom(mgS, 't3:0'));
    expect(mgS.minigame.find((x) => x.athleteKey === 't3:0')!.prizeIds.length).toBe(1);
    expect(T.mgAwardRandom(mgS, 't3:0').ok).toBe(false);
  });

  it('dữ liệu mẫu hợp lệ', () => {
    const d = demoState();
    expect(d.matches.length).toBe(41);
    expect(d.matches.filter((x) => x.status === 'completed').length).toBe(18);
    expect(d.matches.filter((x) => x.status === 'live').length).toBe(2);
    expect(d.matches.filter((x) => x.status === 'completed').every((x) => sc.isValidFinalScore(x.scoreA, x.scoreB, sc.GROUP_RULES))).toBe(true);
  });
});

// ======================= CẤU HÌNH THỂ THỨC =======================
import { generateBracket, sourceLabel, standardOrder } from './knockout';

function teamsN(n: number, groups: string[], players = 2): Team[] {
  const gs = T.distributeGroups(n, groups);
  return Array.from({ length: n }, (_, i) => ({
    id: `t${i + 1}`,
    name: `Đội ${i + 1}`,
    players: Array.from({ length: players }, (_, k) => `VĐV ${i}-${k}`),
    group: gs[i],
    org: '',
  }));
}

function withFormat(patch: Partial<import('./types').FormatConfig>, n: number, players = 2): TournamentState {
  let s = T.emptyState();
  s = must(T.updateFormat(s, patch));
  const teams = teamsN(n, T.groupsOf(s), players);
  return must(T.generateFixtures({ ...s, teams, minigame: mg.registerAll(teams, []) }));
}

describe('Thể thức tùy chỉnh', () => {
  it('thứ tự hạt giống chuẩn', () => {
    expect(standardOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });
  it('mặc định sinh đúng các cặp của sơ đồ 12/12', () => {
    const b = generateBracket({ groups: ['A', 'B'], qualifiersPerGroup: 6, seeding: 'interleave', thirdPlace: false });
    const legacyB = [...BRACKET];
    // so sánh theo cặp hạt giống (mã play-in có thể đánh số khác)
    const seedPairs = (x: typeof b) =>
      x.filter((y) => y.a.kind === 'seed' && y.b.kind === 'seed').map((y) => `${sourceLabel(y.a)}-${sourceLabel(y.b)}`).sort();
    expect(seedPairs(b)).toEqual(seedPairs(legacyB));
    expect(b.map((x) => x.stage)).toEqual(legacyB.map((x) => x.stage));
    const qf = b.filter((x) => x.stage === 'qf').map((x) => sourceLabel(x.a));
    expect(qf).toEqual(['A1', 'B2', 'B1', 'A2']);
  });
  it('4 bảng, top 2 vào tứ kết, có tranh hạng 3', () => {
    const b = generateBracket({ groups: ['A', 'B', 'C', 'D'], qualifiersPerGroup: 2, seeding: 'interleave', thirdPlace: true });
    expect(b.map((x) => x.code)).toEqual(['QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'T3', 'F']);
    for (const q of b.filter((x) => x.stage === 'qf')) {
      expect(q.a.kind === 'seed' && q.b.kind === 'seed' && q.a.group !== q.b.group).toBe(true);
    }
    expect(b.find((x) => x.code === 'T3')).toMatchObject({ a: { kind: 'loser', code: 'SF1' }, b: { kind: 'loser', code: 'SF2' } });
  });
  it('3 bảng: vòng đầu không có cặp cùng bảng', () => {
    for (const q of [2, 3, 4]) {
      const b = generateBracket({ groups: ['A', 'B', 'C'], qualifiersPerGroup: q, seeding: 'interleave', thirdPlace: false });
      const first = b.filter((x) => x.stage === b[0].stage && x.a.kind === 'seed' && x.b.kind === 'seed');
      expect(first.length).toBeGreaterThan(0);
      for (const x of first) expect(x.a.kind === 'seed' && x.b.kind === 'seed' && x.a.group !== x.b.group).toBe(true);
    }
  });
  it('giải 16 đội, 4 bảng × 4, top 2, đánh trọn đến vô địch + hạng 3', () => {
    let s = withFormat({ groupCount: 4, qualifiersPerGroup: 2, thirdPlace: true }, 16);
    expect(s.matches.filter((x) => x.stage === 'group').length).toBe(24);
    expect(s.matches.filter((x) => x.stage !== 'group').length).toBe(8);
    s = playGroups(s);
    const qf1 = s.matches.find((x) => x.code === 'QF1')!;
    expect(qf1.teamA).not.toBeNull();
    for (const c of ['QF1', 'QF2', 'QF3', 'QF4', 'SF1', 'SF2', 'T3', 'F']) s = must(T.setResult(s, c, 21, 10));
    expect(T.champion(s)).not.toBeNull();
    const t3 = s.matches.find((x) => x.code === 'T3')!;
    expect(t3.teamA).not.toBeNull();
    expect(t3.status).toBe('completed');
    expect(T.currentPhase(s)).toBe('finished');
  });
  it('vòng tròn 1 bảng không knock-out: đội đầu bảng vô địch', () => {
    let s = withFormat({ groupCount: 1, qualifiersPerGroup: 0 }, 5);
    expect(s.bracket).toEqual([]);
    expect(s.matches.length).toBe(10);
    expect(T.hasKnockout(s)).toBe(false);
    s = playGroups(s);
    expect(T.champion(s)?.id).toBe('t1');
    expect(T.runnerUp(s)?.id).toBe('t2');
  });
  it('1 bảng top 4: bán kết 1–4, 2–3', () => {
    const s = playGroups(withFormat({ groupCount: 1, qualifiersPerGroup: 4 }, 6));
    const sf = s.matches.filter((x) => x.stage === 'sf').map((x) => [x.teamA, x.teamB]);
    expect(sf).toEqual([
      ['t1', 't4'],
      ['t2', 't3'],
    ]);
  });
  it('vòng tròn 2 lượt và đánh đơn', () => {
    const s = withFormat({ groupCount: 2, qualifiersPerGroup: 2, legs: 2, playersPerTeam: 1 }, 8, 1);
    expect(s.matches.filter((x) => x.stage === 'group').length).toBe(24);
    expect(s.minigame.length).toBe(8);
    expect(T.validateTeams(s.teams, s.settings.format)).toEqual([]);
  });
  it('xếp hạt giống theo thành tích chung', () => {
    const s = playGroups(withFormat({ groupCount: 2, qualifiersPerGroup: 2, seeding: 'performance' }, 8));
    const sf = s.matches.filter((x) => x.stage === 'sf');
    expect(sf.every((x) => x.teamA && x.teamB)).toBe(true);
  });
  it('luật điểm theo cấu hình được gắn vào trận', () => {
    const bwf = { target: 21, cap: 30, winBy2: true };
    const s = withFormat({ scoring: { group: bwf, knockout: bwf, final: bwf } }, 12);
    const g = s.matches[0];
    expect(g.rules).toEqual(bwf);
    expect(must(T.setResult(s, g.id, 22, 20)).matches[0].winner).toBe('A');
    expect(T.setResult(s, g.id, 21, 20).ok).toBe(false);
    expect(must(T.setResult(s, g.id, 30, 29)).matches[0].winner).toBe('A');
    expect(sc.isValidFinalScore(21, 19, bwf)).toBe(true);
    expect(sc.isGameOver(20, 20, bwf)).toBe(false);
  });
  it('đổi luật điểm sau khi tạo lịch: chỉ áp cho trận chưa đánh', () => {
    let s = setup();
    const first = s.matches[0].id;
    s = must(T.setResult(s, first, 15, 3));
    s = must(T.updateFormat(s, { scoring: { ...s.settings.format.scoring, group: { target: 11, cap: 11, winBy2: false } } }));
    expect(s.matches[0].rules?.target ?? 15).toBe(15);
    expect(s.matches[1].rules?.target).toBe(11);
    // không đổi cấu trúc được khi đã có kết quả
    expect(T.updateFormat(s, { groupCount: 3 }).ok).toBe(false);
  });
  it('tiêu chí xếp hạng tùy chỉnh', () => {
    // a thắng b, b thắng c, c thắng a (vòng tròn), điểm ghi khác nhau
    const ms = [
      m({ id: '1', teamA: 'a', teamB: 'b', scoreA: 15, scoreB: 13, status: 'completed', winner: 'A' }),
      m({ id: '2', teamA: 'b', teamB: 'c', scoreA: 15, scoreB: 5, status: 'completed', winner: 'A' }),
      m({ id: '3', teamA: 'c', teamB: 'a', scoreA: 15, scoreB: 14, status: 'completed', winner: 'A' }),
    ];
    expect(rankGroup(['a', 'b', 'c'], ms, [], ['wins', 'h2h', 'diff', 'pointsFor']).map((x) => x.teamId)).toEqual(['b', 'a', 'c']);
    expect(rankGroup(['a', 'b', 'c'], ms, [], ['wins', 'pointsAgainst']).map((x) => x.teamId)).toEqual(['b', 'a', 'c']);
    expect(rankGroup(['a', 'b', 'c'], ms, [], ['pointsFor']).map((x) => x.teamId)).toEqual(['a', 'b', 'c']);
  });
  it('dữ liệu cũ được bổ sung thể thức mặc định, giữ sơ đồ 12/12', () => {
    const old = setup() as unknown as Record<string, unknown>;
    const settings = { ...(old.settings as Record<string, unknown>) };
    delete settings.format;
    delete settings.subtitle;
    delete settings.organizations;
    const n = T.normalizeState({ ...(old as unknown as TournamentState), settings: settings as unknown as Settings, bracket: undefined });
    expect(n.settings.format.groupCount).toBe(2);
    expect(n.settings.format.scoring.knockout.target).toBe(21);
    expect(n.settings.subtitle).toBe('Transcosmos × Kamioka');
    expect(n.bracket).toBeUndefined();
  });
  it('thêm/xóa đội và chia bảng', () => {
    let s = T.emptyState();
    s = must(T.updateFormat(s, { groupCount: 3, qualifiersPerGroup: 2 }));
    expect(new Set(s.teams.map((t) => t.group))).toEqual(new Set(['A', 'B', 'C']));
    s = must(T.addTeam(s));
    expect(s.teams.length).toBe(13);
    s = must(T.removeTeam(s, 't1'));
    expect(s.teams.length).toBe(12);
    expect(s.minigame.some((e) => e.athleteKey.startsWith('t1:'))).toBe(false);
  });
  it('mã kết quả cho mã trận có dấu chấm', () => {
    const code = T.resultCode({ code: 'R16.3', token: 'abc' }, 21, 18);
    expect(T.parseResultCode(code)).toMatchObject({ code: 'R16.3', a: 21, b: 18 });
  });
});
