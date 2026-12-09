import { useStore } from '../state/store';
import { useTeams } from '../state/selectors';
import { Button, Notice, PageTitle, Panel } from '../components/ui';
import { importResult, parseResultCode, resultCode } from '../logic/tournament';
import { go } from '../state/route';

export function ImportResultScreen({ code }: { code: string }) {
  const { state, run } = useStore();
  const teams = useTeams();
  const p = parseResultCode(code);
  const m = p ? state.matches.find((x) => x.code === p.code) : undefined;
  const valid = !!(p && m && resultCode(m, p.a, p.b) === code.trim().toUpperCase());
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageTitle title="Nhận kết quả từ trọng tài" />
      {!p && <Notice tone="error">Mã kết quả không hợp lệ: “{code}”.</Notice>}
      {p && !m && <Notice tone="error">Không tìm thấy trận {p.code} trên thiết bị này. Hãy mở liên kết trên máy chủ trì của BTC.</Notice>}
      {p && m && (
        <Panel title={`Trận ${m.code}`} accent="navy">
          <div className="space-y-4 p-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
              <div className="font-semibold">{m.teamA ? teams.get(m.teamA)?.name : '—'}</div>
              <div className="tabular font-display text-5xl font-bold">
                {p.a}–{p.b}
              </div>
              <div className="font-semibold">{m.teamB ? teams.get(m.teamB)?.name : '—'}</div>
            </div>
            {!valid && <Notice tone="error">Mã xác thực không khớp với trận này. Có thể lịch đã được tạo lại – hãy kiểm tra với trọng tài.</Notice>}
            {m.status === 'completed' && (
              <Notice tone="warn">Trận đã có kết quả {m.scoreA}–{m.scoreB}. Nếu cần sửa, hãy mở lại trận ở mục Quản lý trận.</Notice>
            )}
            <Button
              className="w-full"
              variant="primary"
              size="lg"
              disabled={!valid || m.status === 'completed'}
              onClick={() => {
                const r = run((s) => importResult(s, code));
                if (r.ok) go('/tran-dau');
              }}
            >
              Ghi nhận kết quả
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}
