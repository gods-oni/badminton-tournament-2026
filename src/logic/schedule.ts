import { LEGACY_BRACKET } from './knockout';
import type { BracketSlot, BreakBlock, CourtWindow, Match, Settings, Source } from './types';

export interface ScheduleIssue {
  kind: 'court' | 'team' | 'rest' | 'availability' | 'overtime' | 'dependency' | 'unscheduled' | 'break';
  severity: 'error' | 'warning';
  matchIds: string[];
  message: string;
}

export interface CapacitySummary {
  requiredCourtMinutes: number;
  availableCourtMinutes: number;
  rentalEnd: number;
  projectedEnd: number | null;
  feasible: boolean;
}

export const STEP = 5;

export function rentalEnd(windows: CourtWindow[]): number {
  return windows.reduce((m, w) => Math.max(m, w.to), 0);
}

/** Số sân khả dụng tại phút t theo hợp đồng thuê */
export function courtsAt(t: number, windows: CourtWindow[]): number {
  let n = 0;
  for (const w of windows) if (t >= w.from && t < w.to) n = Math.max(n, w.courts);
  return n;
}

/** Số sân nếu cho phép đánh quá giờ (dùng số sân của khung cuối) */
function courtsWithOvertime(t: number, windows: CourtWindow[]): number {
  const end = rentalEnd(windows);
  if (t < end) return courtsAt(t, windows);
  const last = [...windows].sort((a, b) => b.to - a.to)[0];
  return last ? last.courts : 0;
}

export function courtAvailable(court: number, start: number, length: number, windows: CourtWindow[]): boolean {
  for (let t = start; t < start + length; t += 1) {
    if (courtsAt(t, windows) < court) return false;
  }
  return true;
}

export function availableCourtMinutes(windows: CourtWindow[]): number {
  const end = rentalEnd(windows);
  let total = 0;
  for (let t = 0; t < end; t++) total += courtsAt(t, windows);
  return total;
}

export function matchMinutes(m: Pick<Match, 'stage'>, s: Settings): number {
  return m.stage === 'group' ? s.groupMatchMinutes : s.koMatchMinutes;
}

/** Thời gian chiếm sân = thời lượng trận + thời gian chuyển trận */
export function slotMinutes(m: Pick<Match, 'stage'>, s: Settings): number {
  return matchMinutes(m, s) + s.transitionMinutes;
}

interface Booking {
  court: number;
  start: number;
  end: number; // gồm thời gian chuyển
  id: string;
}

function overlaps(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/** Các trận mà trận này phụ thuộc (để biết đội tham gia) */
export function dependencies(m: Match, all: Match[], bracket: BracketSlot[] = LEGACY_BRACKET): Match[] {
  if (m.stage === 'group') return [];
  const slot = bracket.find((b) => b.code === m.code);
  if (!slot) return [];
  const deps: Match[] = [];
  const add = (s: Source) => {
    if (s.kind === 'seed') deps.push(...all.filter((x) => x.stage === 'group' && x.group === s.group));
    else if (s.kind === 'overall') deps.push(...all.filter((x) => x.stage === 'group'));
    else {
      const d = all.find((x) => x.code === s.code);
      if (d) deps.push(d);
    }
  };
  add(slot.a);
  add(slot.b);
  return deps;
}

function breakBookings(breaks: BreakBlock[]): Booking[] {
  return breaks.map((b) => ({ court: b.court, start: b.start, end: b.start + b.duration, id: `break:${b.id}` }));
}

/**
 * Xếp lịch tự động (tham lam theo thứ tự ưu tiên):
 * - Không trùng sân, không trùng đội, đảm bảo nghỉ tối thiểu,
 * - Tôn trọng số sân thay đổi theo khung giờ, trận knock-out sau trận nguồn.
 * Trận đã kết thúc/đang đánh được giữ nguyên. Nếu vượt giờ thuê, vẫn xếp tiếp
 * (dùng số sân của khung cuối) và báo cảnh báo quá giờ.
 */
export function autoSchedule(matches: Match[], s: Settings, bracket?: BracketSlot[]): Match[] {
  const fixed = (m: Match) =>
    (m.status === 'completed' || m.status === 'live') && m.start !== null && m.court !== null;
  const out = matches.map((m) => (fixed(m) ? { ...m } : { ...m, start: null, court: null }));
  const bookings: Booking[] = [...breakBookings(s.breaks)];
  const teamBusy = new Map<string, { start: number; end: number }[]>();
  const endOf = (m: Match) => (m.start ?? 0) + matchMinutes(m, s);

  const reserve = (m: Match) => {
    bookings.push({ court: m.court!, start: m.start!, end: m.start! + slotMinutes(m, s), id: m.id });
    for (const t of [m.teamA, m.teamB]) {
      if (!t) continue;
      if (!teamBusy.has(t)) teamBusy.set(t, []);
      teamBusy.get(t)!.push({ start: m.start!, end: endOf(m) });
    }
  };
  out.filter(fixed).forEach(reserve);

  const pending = out
    .filter((m) => !fixed(m) && m.status !== 'cancelled')
    .sort((a, b) => a.order - b.order);
  const limit = 24 * 60;

  for (let t = 0; t < limit && pending.length; t += STEP) {
    const courts = courtsWithOvertime(t, s.courtWindows);
    for (let c = 1; c <= courts; c++) {
      const idx = pending.findIndex((m) => {
        const len = slotMinutes(m, s);
        if (bookings.some((b) => b.court === c && overlaps(t, t + len, b.start, b.end))) return false;
        const end = rentalEnd(s.courtWindows);
        if (t < end) {
          // trong giờ thuê: sân phải có trong suốt trận (trừ phần tràn quá giờ)
          const inside = Math.min(len, end - t);
          if (!courtAvailable(c, t, inside, s.courtWindows)) return false;
        }
        for (const team of [m.teamA, m.teamB]) {
          if (!team) continue;
          for (const busy of teamBusy.get(team) ?? []) {
            if (overlaps(t, t + matchMinutes(m, s), busy.start - s.minRestMinutes, busy.end + s.minRestMinutes))
              return false;
          }
        }
        for (const d of dependencies(m, out, bracket)) {
          if (d.status === 'cancelled') continue;
          if (d.start === null) return false;
          if (t < endOf(d) + s.minRestMinutes) return false;
        }
        return true;
      });
      if (idx >= 0) {
        const m = pending.splice(idx, 1)[0];
        m.court = c;
        m.start = t;
        reserve(m);
      }
    }
  }
  return out;
}

export function capacitySummary(matches: Match[], s: Settings): CapacitySummary {
  const active = matches.filter((m) => m.status !== 'cancelled');
  const required = active.reduce((sum, m) => sum + slotMinutes(m, s), 0);
  const available = availableCourtMinutes(s.courtWindows) - s.breaks.reduce((x, b) => x + b.duration, 0);
  const scheduled = active.filter((m) => m.start !== null);
  const projectedEnd =
    scheduled.length === active.length && active.length
      ? Math.max(...scheduled.map((m) => m.start! + matchMinutes(m, s)))
      : null;
  const end = rentalEnd(s.courtWindows);
  return {
    requiredCourtMinutes: required,
    availableCourtMinutes: available,
    rentalEnd: end,
    projectedEnd,
    feasible: required <= available && (projectedEnd === null || projectedEnd <= end),
  };
}

/** Kiểm tra toàn bộ lịch: trùng sân, trùng đội, nghỉ, khung sân, quá giờ, thứ tự knock-out */
export function validateSchedule(matches: Match[], s: Settings, bracket?: BracketSlot[]): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const active = matches.filter((m) => m.status !== 'cancelled');
  const placed = active.filter((m) => m.start !== null && m.court !== null);
  const end = rentalEnd(s.courtWindows);
  const unscheduled = active.filter((m) => m.start === null || m.court === null);
  if (unscheduled.length) {
    issues.push({
      kind: 'unscheduled',
      severity: 'warning',
      matchIds: unscheduled.map((m) => m.id),
      message: `${unscheduled.length} trận chưa được xếp sân/giờ.`,
    });
  }

  for (let i = 0; i < placed.length; i++) {
    const a = placed[i];
    const aEnd = a.start! + slotMinutes(a, s);
    const aPlay = a.start! + matchMinutes(a, s);
    if (!courtAvailable(a.court!, a.start!, Math.max(0, Math.min(slotMinutes(a, s), end - a.start!)), s.courtWindows)) {
      issues.push({
        kind: 'availability',
        severity: 'error',
        matchIds: [a.id],
        message: `${a.code}: sân ${a.court} không có trong khung thuê tại thời điểm này.`,
      });
    }
    if (aPlay > end) {
      issues.push({
        kind: 'overtime',
        severity: 'warning',
        matchIds: [a.id],
        message: `${a.code}: kết thúc sau giờ thuê sân.`,
      });
    }
    for (const b of breakBookings(s.breaks)) {
      if (b.court === a.court && overlaps(a.start!, aEnd, b.start, b.end)) {
        issues.push({
          kind: 'break',
          severity: 'error',
          matchIds: [a.id],
          message: `${a.code}: trùng sân ${a.court} với khung mini-game.`,
        });
      }
    }
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j];
      const bEnd = b.start! + slotMinutes(b, s);
      const bPlay = b.start! + matchMinutes(b, s);
      if (a.court === b.court && overlaps(a.start!, aEnd, b.start!, bEnd)) {
        issues.push({
          kind: 'court',
          severity: 'error',
          matchIds: [a.id, b.id],
          message: `${a.code} và ${b.code} trùng sân ${a.court}.`,
        });
      }
      const shared = [a.teamA, a.teamB].filter((t) => t && (t === b.teamA || t === b.teamB));
      if (shared.length) {
        if (overlaps(a.start!, aPlay, b.start!, bPlay)) {
          issues.push({
            kind: 'team',
            severity: 'error',
            matchIds: [a.id, b.id],
            message: `${a.code} và ${b.code}: một đội thi đấu hai trận cùng lúc.`,
          });
        } else {
          const gap = a.start! < b.start! ? b.start! - aPlay : a.start! - bPlay;
          if (gap < s.minRestMinutes) {
            issues.push({
              kind: 'rest',
              severity: 'warning',
              matchIds: [a.id, b.id],
              message: `${a.code} → ${b.code}: đội chỉ được nghỉ ${gap} phút (tối thiểu ${s.minRestMinutes}).`,
            });
          }
        }
      }
    }
    for (const d of dependencies(a, active, bracket)) {
      if (d.start === null) continue;
      if (a.start! < d.start + matchMinutes(d, s)) {
        issues.push({
          kind: 'dependency',
          severity: 'error',
          matchIds: [a.id, d.id],
          message: `${a.code} bắt đầu trước khi ${d.code} kết thúc.`,
        });
        break;
      }
    }
  }

  const cap = capacitySummary(matches, s);
  if (cap.requiredCourtMinutes > cap.availableCourtMinutes) {
    issues.unshift({
      kind: 'overtime',
      severity: 'error',
      matchIds: [],
      message: `Vượt công suất sân: cần ${cap.requiredCourtMinutes} phút-sân nhưng chỉ có ${cap.availableCourtMinutes} phút-sân trong giờ thuê.`,
    });
  } else if (cap.projectedEnd !== null && cap.projectedEnd > cap.rentalEnd) {
    issues.unshift({
      kind: 'overtime',
      severity: 'error',
      matchIds: [],
      message: `Lịch dự kiến kết thúc sau giờ thuê sân ${cap.projectedEnd - cap.rentalEnd} phút.`,
    });
  }
  return issues;
}

export function clockLabel(startTime: string, offset: number): string {
  const [h, m] = startTime.split(':').map(Number);
  const total = (h * 60 + m + offset + 24 * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function parseClock(startTime: string, clock: string): number | null {
  const re = /^(\d{1,2}):(\d{2})$/;
  const a = re.exec(startTime);
  const b = re.exec(clock);
  if (!a || !b) return null;
  return Number(b[1]) * 60 + Number(b[2]) - (Number(a[1]) * 60 + Number(a[2]));
}
