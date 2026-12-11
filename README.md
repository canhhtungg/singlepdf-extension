# SinglePDF — Chrome Extension lưu trang web thành PDF

Chrome Extension (Manifest V3) cá nhân của **canhtung**, giúp lưu nhanh nội dung trang web đang xem thành file `.pdf` giữ nguyên giao diện và **chữ bôi đen/tìm kiếm được**.

## Tính năng nổi bật
- **Giao diện popup gọn gàng, dễ dùng** (tự động hỗ trợ Light & Dark mode).
- **Xử lý trang chặn in / chặn copy:**
  - Dùng `Page.printToPDF` kết hợp `Emulation.setEmulatedMedia('screen')` để xuất theo giao diện màn hình, bỏ qua các luật `@media print` cố tình ẩn nội dung hoặc chặn `window.print()`.
  - Tự động **mở khóa chọn chữ (`user-select`)**, **giữ màu/hình nền**, và **tải ảnh lazy-load** trước khi xuất, sau đó khôi phục trang nguyên trạng.
- **Linh hoạt bố cục PDF:**
  - Hỗ trợ khổ **A4**, **Letter**, hoặc **1 trang dài liên tục** (không bị cắt trang).
  - Tùy chọn **Chống cắt ngang chữ & ảnh** (gỡ khung bọc nguyên khối, hỗ trợ làm phẳng iframe và quét lại ở đúng độ rộng khổ in).
- **Tải nhanh 1 chạm:** Hỗ trợ phím tắt `Alt + Shift + P`, menu chuột phải (*"Lưu trang này thành PDF"*), và biểu tượng trạng thái (`...`, `✓`, `!`) trên icon.

## Cách cài đặt vào Chrome / Edge / Brave
1. Clone hoặc tải mã nguồn về máy:
   ```bash
   git clone https://github.com/canhhtungg/singlepdf-extension.git
   ```
2. Mở trình duyệt và truy cập `chrome://extensions/` (hoặc `edge://extensions/`).
3. Bật chế độ **Developer mode** (Chế độ cho nhà phát triển) ở góc trên bên phải.
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục `singlepdf-extension`.
5. (Khuyên dùng) Bấm biểu tượng mảnh ghép trên thanh công cụ và **ghim (Pin)** `SinglePDF` để dùng nhanh.

## Lưu ý khi sử dụng
- Khi đang xuất PDF (khoảng 1–2 giây), Chrome sẽ hiện thanh thông báo nhỏ *"SinglePDF started debugging this browser"* rồi tự tắt khi tải xong — đây là hành vi tiêu chuẩn của Chrome khi dùng API `Page.printToPDF`.
- Nếu bạn đang mở **DevTools (F12)** trên tab đó, hãy đóng DevTools trước khi bấm xuất PDF.
- Chrome không cho phép extension chạy trên các trang hệ thống như `chrome://...` hoặc Chrome Web Store.

## Kiểm thử đơn vị (Unit Tests)
```bash
node --test tests/pdf-config.test.mjs
```

## Giấy phép
Phát hành theo giấy phép [MIT](LICENSE).
