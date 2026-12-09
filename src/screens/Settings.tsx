import { useState } from 'react';
import { useStore } from '../state/store';
import { Button, Notice, PageTitle, Panel } from '../components/ui';
import { updateSettings } from '../logic/tournament';
import { SyncBadge } from '../components/Account';
import { logout } from '../cloud/firebase';

export function SettingsScreen() {
  const { state, run, resetDemo, resetBlank, role, user, syncError, setLocalMode } = useStore();
  const [name, setName] = useState(state.settings.tournamentName);
  const [date, setDate] = useState(state.settings.dateLabel);
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle title="Cài đặt" />
      <Panel title="Thông tin giải">
        <div className="grid gap-3 p-4">
          <label className="text-xs font-semibold text-slate-600">
            Tên giải
            <input className="mt-1 block w-full" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Ngày (hiển thị)
            <input className="mt-1 block w-full" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <div>
            <Button variant="primary" onClick={() => run((s) => updateSettings(s, { tournamentName: name, dateLabel: date }), 'Đã lưu.')}>
              Lưu
            </Button>
          </div>
        </div>
      </Panel>

      <Panel title="Dữ liệu">
        <div className="space-y-4 p-4 text-sm">
          <p>
            Giải mới bắt đầu trống. Có thể nạp <strong>dữ liệu mẫu</strong> để tập dượt, sau đó bấm “Tạo giải trống” để nhập 12 đội và 24 VĐV
            thật. Các thao tác này áp dụng cho mọi thiết bị đang đồng bộ.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => confirm('Xóa toàn bộ dữ liệu và tạo giải trống?') && resetBlank()}>
              Tạo giải trống
            </Button>
            <Button onClick={() => confirm('Thay toàn bộ dữ liệu hiện tại bằng dữ liệu mẫu?') && resetDemo()}>Nạp lại dữ liệu mẫu</Button>
          </div>
        </div>
      </Panel>

      <Panel title="Tài khoản & đồng bộ">
        <div className="space-y-3 p-4 text-sm leading-relaxed">
          <div className="flex flex-wrap items-center gap-3">
            <SyncBadge dark={false} />
            {role === 'admin' && user && (
              <>
                <span>
                  Đăng nhập: <strong>{user.email}</strong>
                </span>
                <Button size="sm" onClick={() => logout()}>Đăng xuất</Button>
              </>
            )}
            {role === 'local' && (
              <Button size="sm" variant="primary" onClick={() => setLocalMode(false)}>
                Chuyển sang đồng bộ cloud
              </Button>
            )}
          </div>
          {syncError && <Notice tone="error">{syncError}</Notice>}
          {role === 'local' && (
            <Notice tone="warn">
              Đang ở chế độ ngoại tuyến: dữ liệu chỉ nằm trên máy này, không đồng bộ. Khi chuyển sang cloud, dữ liệu trên cloud sẽ được dùng
              (nếu cloud còn trống, dữ liệu máy này sẽ được đưa lên).
            </Notice>
          )}
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              Dữ liệu chính lưu trên Firebase Firestore. Mọi máy BTC đã đăng nhập đều thấy cùng một dữ liệu và cập nhật ngay.
            </li>
            <li>
              <strong>Màn hình TV / khán giả</strong> (mục Màn hình công khai) không cần đăng nhập, tự cập nhật điểm trực tiếp và không thấy mã
              truy cập của trọng tài.
            </li>
            <li>
              <strong>Trọng tài</strong> quét QR của trận: điểm được gửi trực tiếp lên cloud và hiện ngay trên TV. QR chỉ ghi được điểm cho đúng
              trận đó. Nếu mất mạng, điện thoại tự gửi lại khi có mạng; mã kết quả vẫn dùng được để dự phòng.
            </li>
            <li>Cần ít nhất một máy BTC đang mở ứng dụng (đã đăng nhập) để nhận điểm từ trọng tài và cập nhật bảng xếp hạng.</li>
            <li>Gói Firebase miễn phí đủ cho giải này; không nên chia sẻ đường link màn hình công khai cho quá nhiều người cùng xem.</li>
          </ul>
          {role === 'admin' && (
            <button type="button" className="text-xs text-slate-500 underline" onClick={() => setLocalMode(true)}>
              Chuyển sang chế độ ngoại tuyến trên máy này
            </button>
          )}
        </div>
      </Panel>
    </div>
  );
}
