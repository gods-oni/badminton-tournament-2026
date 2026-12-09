import { useState } from 'react';
import { useStore } from '../state/store';
import { Button, Notice, PageTitle, Panel } from '../components/ui';
import { updateSettings } from '../logic/tournament';

export function SettingsScreen() {
  const { state, run, resetDemo, resetBlank } = useStore();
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
            Ứng dụng đang hiển thị <strong>dữ liệu mẫu</strong> để demo. Trước ngày thi đấu, hãy bấm “Tạo giải trống” rồi nhập 12 đội và 24 VĐV
            thật.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => confirm('Xóa toàn bộ dữ liệu và tạo giải trống?') && resetBlank()}>
              Tạo giải trống
            </Button>
            <Button onClick={() => confirm('Thay toàn bộ dữ liệu hiện tại bằng dữ liệu mẫu?') && resetDemo()}>Nạp lại dữ liệu mẫu</Button>
          </div>
        </div>
      </Panel>

      <Panel title="Lưu trữ & đồng bộ – cần biết">
        <div className="space-y-3 p-4 text-sm leading-relaxed">
          <Notice tone="warn">
            Ứng dụng không có máy chủ. Dữ liệu chỉ nằm trong trình duyệt của <strong>thiết bị này</strong> (localStorage) và
            <strong> không tự đồng bộ</strong> sang điện thoại hay máy tính khác.
          </Notice>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Máy chủ trì:</strong> dùng một laptop của BTC làm nơi lưu dữ liệu chính. Mở thêm cửa sổ “Màn hình công khai” trên chính
              laptop này (kéo sang TV/máy chiếu) – các tab cùng trình duyệt tự cập nhật theo nhau.
            </li>
            <li>
              <strong>Trọng tài dùng điện thoại riêng:</strong> quét QR của trận để chấm điểm. Khi xác nhận kết quả, điện thoại hiển thị
              <em> mã kết quả</em> (vd: A01-15-11-X7K). Trọng tài gửi mã cho BTC, BTC nhập ở mục “Quản lý trận”. Điểm trực tiếp trên điện
              thoại trọng tài sẽ không hiện lên TV cho tới khi mã được nhập.
            </li>
            <li>
              <strong>Trọng tài chấm ngay trên máy chủ trì</strong> (hoặc tablet đặt cạnh BTC): điểm cập nhật trực tiếp lên bảng xếp hạng và TV.
            </li>
            <li>Không xóa dữ liệu trình duyệt / không dùng chế độ ẩn danh trên máy chủ trì trong ngày thi đấu.</li>
          </ul>
        </div>
      </Panel>
    </div>
  );
}
