# CALL VIDEO AN TOÀN — bản khởi đầu

Website gọi video 1–1 bằng link, không yêu cầu tài khoản hoặc cài ứng dụng.

## Chạy thử trên máy tính

Cần cài Node.js 18 trở lên.

```bash
npm install
npm start
```

Mở `http://localhost:3000`. Để thử giữa hai điện thoại/máy khác nhau, website phải được triển khai công khai bằng HTTPS.

## Triển khai

Có thể triển khai project này lên một dịch vụ Node.js hỗ trợ WebSocket (ví dụ Render, Railway hoặc VPS):
1. Tải project lên GitHub.
2. Tạo Web Service từ repository.
3. Build command: `npm install`
4. Start command: `npm start`
5. Dùng URL HTTPS do dịch vụ cấp.

Không dùng máy chủ static-only vì ứng dụng cần Socket.IO để báo hiệu kết nối.

## Quan trọng về bảo mật và độ ổn định

- Trình duyệt cần HTTPS để cấp quyền camera/micro ngoài localhost.
- WebRTC mã hóa luồng media trong quá trình truyền (DTLS-SRTP). Máy chủ signaling trong project chỉ chuyển tiếp thông tin thiết lập kết nối, không nhận luồng video.
- Đây là bản mẫu khởi đầu, chưa được kiểm thử bảo mật độc lập và không nên quảng cáo là đã được chứng nhận an toàn.
- Link là dạng bearer link: bất kỳ ai có link đều có thể thử vào phòng; chỉ tối đa hai kết nối được chấp nhận. Không có mật khẩu theo yêu cầu.
- Phần máy chủ hiện lưu trạng thái phòng trong bộ nhớ và tự dọn phòng sau khi rời. Khi triển khai nhiều máy chủ hoặc cần giới hạn thời gian nghiêm ngặt, cần bổ sung kho trạng thái dùng chung và cơ chế hết hạn.
- STUN miễn phí không đảm bảo kết nối được trên mọi mạng. Để tăng độ tin cậy, cần cấu hình TURN server riêng; TURN có thể phát sinh chi phí.
- Không lưu hoặc ghi âm cuộc gọi trong mã mẫu này. Trình duyệt và hệ điều hành vẫn có thể có chỉ báo/quyền riêng tư riêng.

## Cấu trúc

- `server.js`: máy chủ web và signaling, giới hạn 2 người/phòng.
- `public/`: giao diện và mã WebRTC phía trình duyệt.
