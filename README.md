# Transcosmos Badminton Championship 2026

Ứng dụng quản lý giải cầu lông nội bộ Transcosmos × Kamioka (12/12/2026): 12 đội đôi, 2 bảng, play-in → tứ kết → bán kết → chung kết, chấm điểm trọng tài qua QR, mini-game Lucky Gift, xếp lịch sân, màn hình TV.

## Chạy

```bash
npm install
npm run dev      # phát triển
npm test         # test logic nghiệp vụ (Vitest)
npm run build    # bản build tĩnh trong dist/
```

Mỗi lần push lên `main`, GitHub Actions chạy test, build và triển khai lên GitHub Pages.

## Cấu trúc

- `src/logic/` – logic thuần, không phụ thuộc UI, có test:
  - `scoring.ts` – luật tính điểm (15/19 vòng bảng, 21/25 knock-out), hoàn tác, xác nhận, mở lại
  - `ranking.ts` – xếp hạng bảng (thắng → đối đầu / bảng phụ → hiệu số → tổng điểm → BTC)
  - `knockout.ts` – sơ đồ nhánh đấu và tự động điền đội
  - `schedule.ts` – xếp lịch sân theo khung thuê (4 sân → 2 sân), kiểm tra xung đột, cảnh báo công suất
  - `minigame.ts` – bốc quà ngẫu nhiên theo kho còn lại
  - `tournament.ts` – các thao tác trên trạng thái giải, mã QR/mã kết quả
- `src/components/`, `src/screens/` – giao diện (React + Tailwind CSS v4)

## Lưu trữ & đồng bộ

Không có máy chủ. Dữ liệu nằm trong `localStorage` của trình duyệt trên máy chủ trì của BTC và chỉ tự đồng bộ giữa các tab/cửa sổ trên cùng trình duyệt đó (ví dụ cửa sổ TV). Trọng tài chấm trên điện thoại riêng sẽ nhận **mã kết quả** có chữ ký khi xác nhận trận; BTC nhập mã đó ở mục “Quản lý trận”.
