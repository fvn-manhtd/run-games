# Chạy Cùng Khủng Long

Game chạy 3D trên web cho trẻ em, điều khiển bằng cả người qua webcam: **nhảy** qua khủng long con và khúc gỗ, **cúi** né thằn lằn bay, **bước trái/phải** tránh khủng long lớn và chọn đáp án đúng.

Chơi ngay: https://fvn-manhtd.github.io/run-games/

## Chạy game trên máy

Cần Node.js 22 trở lên, trình duyệt Chrome hoặc Edge bản mới, và một webcam.

```bash
npm install
npm run dev
```

Mở http://localhost:5173, chọn độ khó rồi bấm **Chơi nào!** Nhớ cho phép trình duyệt dùng camera.

## Đặt camera

- Camera ngang ngực bé, máy đặt chắc chắn. Nối TV thì đặt laptop ngay dưới TV.
- Bé đứng cách 1,5 đến 2 m, camera thấy từ đầu tới đầu gối và còn khoảng trống trên đầu để nhảy.
- Phòng đủ sáng, đèn không chiếu từ sau lưng bé.
- Hai bé: Bé 1 bên trái, Bé 2 bên phải, cách nhau một sải tay.
- Chơi xong một lượt, bé giơ hai tay lên cao khoảng 1 giây để chơi tiếp, không cần chạm máy.

## Chỉnh cho hợp với bé

| Muốn đổi | Sửa ở đâu |
|---|---|
| Độ nhạy nhảy, cúi, bước ngang | `GESTURE` trong `src/input/gestures.ts` |
| Tốc độ, số tim, khoảng cách chướng ngại vật | `LEVELS` trong `src/config.ts` |
| Màn chơi, màu sắc, nhân vật, giá tiền | `STAGES`, `CHARACTERS` trong `src/config.ts` |
| Từ vựng, chữ cái | `src/learning/words.ts` |

Nhảy mà game không nhận: giảm `jumpLift` (ví dụ 0.18 xuống 0.14). Không nhảy mà game báo nhảy: tăng lên.
Phải bước quá xa mới đổi làn: giảm `laneOn`.

Mở http://localhost:5173/?debug=1 để xem số đo động tác trực tiếp và chơi thử bằng phím (A D W S hoặc mũi tên).

## Giọng đọc

Game dùng giọng đọc cài sẵn trên máy. Thiếu tiếng Việt, Anh hoặc Nhật thì câu hỏi vẫn hiện chữ và hình; mục **Phụ huynh** cho biết thiếu giọng nào. Thêm giọng trong phần cài đặt giọng nói của macOS hoặc Windows.

## Riêng tư

- Camera được xử lý ngay trên máy. Hình không được lưu và không gửi đi đâu; ảnh mặt bé cạnh điểm số mất khi đóng trang.
- Thư viện nhận diện MediaPipe mặc định gửi số liệu sử dụng (không phải hình ảnh) về Google. Dòng `Content-Security-Policy` trong `index.html` chặn việc này. **Đừng bỏ `connect-src 'self'`.**
- Tiền, kỷ lục và cài đặt chỉ lưu trong trình duyệt.

## Đưa lên mạng

Mỗi lần đẩy lên nhánh `main`, GitHub Actions chạy test, build rồi đưa lên GitHub Pages (`.github/workflows/pages.yml`). Nếu đặt ở địa chỉ khác, sửa `base` trong `vite.config.ts`. Phải dùng HTTPS thì trình duyệt mới cho mở camera.

## Kiểm thử

```bash
npm test           # logic: động tác, đường chạy, câu hỏi
npm run test:e2e   # chơi thử tự động trong Chrome
```

`e2e/camera.spec.ts` cần video giả làm webcam (`one.y4m`, `two.y4m`), đặt đường dẫn thư mục vào biến `CAM`; không có thì tự bỏ qua.
