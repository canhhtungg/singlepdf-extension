# SinglePDF — Lưu nhanh trang web thành file PDF

Tiện ích mở rộng trình duyệt (Chrome Extension) cá nhân của **canhtung**, giúp bạn lưu bất kỳ trang web nào đang xem thành file **PDF** gọn đẹp chỉ với 1–2 cú bấm — giữ nguyên hình ảnh, màu sắc và vẫn **bôi đen, copy, tìm kiếm chữ** được trong file PDF.

---

## Điểm nổi bật
- **Dễ dùng, không rườm rà:** Bấm icon là có ngay nút lưu PDF, tự động tải thẳng về thư mục **Downloads (Tải xuống)** — không cần bấm qua hộp thoại In phức tạp.
- **Giữ nguyên giao diện & bôi đen được chữ:** Xuất trực tiếp file PDF sắc nét, hoạt động tốt cả trên nhiều trang web hạn chế in hoặc chặn copy.
- **Linh hoạt khổ giấy:** Hỗ trợ **A4**, **Letter**, hoặc **1 trang dài** (liền mạch cả trang web, rất tiện đọc trên điện thoại/máy tính mà không bị cắt trang).
- **Tiện lợi trên cả Windows và macOS:** Hỗ trợ lưu nhanh bằng chuột phải hoặc phím tắt.
- **Tự động sáng/tối:** Giao diện tự đổi theo chế độ Light / Dark Mode của máy.

---

## Hướng dẫn cài đặt (Cho người không chuyên — chỉ mất 1 phút)

> Tiện ích này hoạt động trên **Google Chrome**, **Microsoft Edge**, **Brave**, **Cốc Cốc** và các trình duyệt nền Chromium trên cả **Windows** và **macOS**.

### Bước 1: Tải tiện ích về máy
- **Cách nhanh nhất:** Bấm vào đường link này để tải trực tiếp file nén `.zip`:
  👉 **[Tải SinglePDF (ZIP)](https://github.com/canhhtungg/singlepdf-extension/archive/refs/heads/main.zip)**
- *(Hoặc trên trang GitHub này, bấm nút màu xanh **`<> Code`** ở góc trên bên phải → chọn **`Download ZIP`**.)*

### Bước 2: Giải nén file vừa tải
- **Trên Windows:**
  1. Mở thư mục **Downloads (Tải xuống)**, bấm chuột phải vào file `singlepdf-extension-main.zip`.
  2. Chọn **Extract All...** *(Giải nén tất cả)* → bấm **Extract**.
- **Trên macOS:**
  1. Mở **Finder** → vào mục **Downloads (Tải về)**.
  2. Nhấp đúp (double-click) vào file `singlepdf-extension-main.zip`, macOS sẽ tự giải nén thành thư mục **`singlepdf-extension-main`**.

> 💡 **Mẹo nhỏ:** Hãy di chuyển thư mục `singlepdf-extension-main` vào một chỗ cố định (ví dụ thư mục **Documents / Tài liệu**) và **đừng xóa nó sau khi cài**, vì trình duyệt cần đọc tiện ích từ thư mục này mỗi lần bạn mở máy.

### Bước 3: Thêm vào trình duyệt
1. Mở trình duyệt **Chrome** (hoặc **Brave**, **Cốc Cốc**), gõ dòng sau vào thanh địa chỉ rồi nhấn **Enter**:
   ```text
   chrome://extensions
   ```
   *(Nếu bạn dùng **Microsoft Edge**, hãy gõ `edge://extensions`)*
2. Nhìn lên **góc trên bên phải**, gạt bật công tắc **Developer mode** *(Chế độ dành cho nhà phát triển)*.
3. Bấm nút **Load unpacked** *(Tải tiện ích đã giải nén)* ở **góc trên bên trái**.
4. Chọn thư mục **`singlepdf-extension-main`** bạn vừa giải nén ở Bước 2:
   - **Windows:** Bấm chọn thư mục → bấm **Select Folder**.
   - **macOS:** Bấm chọn thư mục → bấm **Select**.
   - *(Lưu ý: Nếu bên trong `singlepdf-extension-main` lại có thêm một thư mục con cùng tên, hãy mở vào đúng thư mục có chứa file `manifest.json`.)*
5. **Ghim icon ra ngoài cho dễ bấm:** Bấm biểu tượng mảnh ghép 🧩 ở góc trên bên phải trình duyệt → bấm biểu tượng chiếc ghim 📌 cạnh **SinglePDF**.

Vậy là cài xong! 🎉

---

## Cách sử dụng

### Cách 1: Dùng khung tùy chọn (Khuyên dùng)
1. Mở trang web bạn muốn lưu.
2. Bấm vào biểu tượng **SinglePDF** (màu đỏ) trên thanh công cụ trình duyệt.
3. Chọn khổ giấy bạn thích (**A4**, **Letter**, hoặc **1 trang dài**) rồi bấm **Lưu trang thành PDF**.
4. Chờ 1–2 giây, file PDF sẽ tự động tải về thư mục **Downloads (Tải xuống)** với tên trùng tiêu đề trang web.

### Cách 2: Lưu nhanh 1 chạm (không cần mở khung)
- **Chuột phải** vào bất kỳ đâu trên trang web → chọn **Lưu trang này thành PDF (SinglePDF)**.
- Hoặc bấm phím tắt:
  - **Windows:** `Ctrl` + `Shift` + `P`
  - **macOS:** `Command (⌘)` + `Shift` + `P`
  - *(Lưu ý: Trên một số máy, `Ctrl+Shift+P` / `⌘+Shift+P` bị trùng với lệnh in mặc định của Chrome nên trình duyệt không tự gán sẵn. Nếu bấm mà hiện hộp thoại In thay vì tải PDF, bạn chỉ cần vào `chrome://extensions/shortcuts`, tìm **SinglePDF** rồi gán lại phím tắt bạn thích.)*

---

## Giải đáp nhanh vài thắc mắc hay gặp

- **Vì sao lúc đang lưu có thanh thông báo *"SinglePDF started debugging this browser"* hiện ra?**
  Đây là thông báo mặc định của Chrome khi tiện ích dùng bộ tạo PDF tích hợp sẵn của trình duyệt. Thanh này chỉ hiện khoảng 1–2 giây rồi tự biến mất khi tải xong, hoàn toàn bình thường và an toàn (tiện ích chạy 100% trên máy bạn, không gửi dữ liệu đi đâu).
- **Muốn đọc liền mạch không bị ngắt trang giữa hình/chữ thì làm sao?**
  Trong khung popup của SinglePDF, chọn khổ giấy **1 trang dài** thay vì A4 — toàn bộ trang web sẽ nằm gọn trên 1 trang PDF liền mạch.
- **Bấm lưu mà báo lỗi DevTools (F12) đang mở?**
  Nếu bạn đang mở bảng kiểm tra phần tử (F12 / Inspect) trên tab đó, chỉ cần đóng bảng đó lại rồi bấm lưu là được.
- **Không dùng được trên trang Cài đặt của Chrome hoặc Chrome Web Store?**
  Đây là giới hạn bảo mật chung của Chrome áp dụng cho mọi tiện ích. Trên các trang web thông thường sẽ dùng bình thường.
- **Cách cập nhật lên bản mới sau này:**
  Tải lại file ZIP mới ở Bước 1, giải nén đè vào thư mục cũ, sau đó vào `chrome://extensions` bấm nút xoay tròn **⟳ (Reload)** ở ô **SinglePDF**.

---

<details>
<summary><strong>Dành cho lập trình viên (Git clone & kiểm thử)</strong></summary>

```bash
git clone https://github.com/canhhtungg/singlepdf-extension.git
cd singlepdf-extension
node --test tests/pdf-config.test.mjs
```

</details>

## Giấy phép
Phát hành theo giấy phép [MIT](LICENSE).
