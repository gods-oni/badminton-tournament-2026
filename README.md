# Transcosmos Badminton Championship 2026

Ứng dụng quản lý giải cầu lông nội bộ Transcosmos × Kamioka (12/12/2026): 12 đội đôi, 2 bảng, play-in → tứ kết → bán kết → chung kết, chấm điểm trọng tài qua QR, mini-game Lucky Gift, xếp lịch sân, màn hình TV.

## Chạy

```bash
npm install
npm run dev      # phát triển
npm test         # test logic nghiệp vụ (Vitest)
npm run build    # bản build tĩnh trong dist/
```

Trang chạy thật: https://badminton-tournament-202-bfcc2.web.app (Firebase Hosting).

Triển khai (cần quyền trên project Firebase):

```bash
npm run build
npx firebase-tools deploy --only hosting,firestore:rules
```

GitHub Actions chỉ chạy test và build cho mỗi lần push.

## Cấu trúc

- `src/logic/` – logic thuần, không phụ thuộc UI, có test:
  - `scoring.ts` – luật tính điểm (15/19 vòng bảng, 21/25 knock-out), hoàn tác, xác nhận, mở lại
  - `ranking.ts` – xếp hạng bảng (thắng → đối đầu / bảng phụ → hiệu số → tổng điểm → BTC)
  - `knockout.ts` – sơ đồ nhánh đấu và tự động điền đội
  - `schedule.ts` – xếp lịch sân theo khung thuê (4 sân → 2 sân), kiểm tra xung đột, cảnh báo công suất
  - `minigame.ts` – bốc quà ngẫu nhiên theo kho còn lại
  - `tournament.ts` – các thao tác trên trạng thái giải, mã QR/mã kết quả
- `src/components/`, `src/screens/` – giao diện (React + Tailwind CSS v4)

## Lưu trữ & đồng bộ (Firebase Firestore)

- `public/state` – bản công khai (không có mã truy cập trọng tài): ai cũng đọc được, dùng cho màn hình TV.
- `private/state`, `private/tokens` – dữ liệu đầy đủ và mã truy cập từng trận: chỉ tài khoản Ban tổ chức.
- `scores/{matchId}` – điện thoại trọng tài ghi điểm (không cần đăng nhập) nhưng luật bảo mật chỉ cho ghi khi đúng mã truy cập của trận; máy BTC kiểm tra lại bằng luật tính điểm rồi cập nhật dữ liệu chính.
- Luật bảo mật: `firestore.rules` (dán vào Firebase Console → Firestore → Rules).
- Không có mạng: BTC có thể chuyển sang chế độ ngoại tuyến (chỉ lưu trên máy), trọng tài vẫn có mã kết quả dự phòng.
- Kiểm thử với Firebase Emulator: build với `VITE_FIREBASE_EMULATOR=1`.
