# Lịch xe Cao Lãnh 24/11/2026

Áp dụng bảng CHUYẾN XE 🚚 B1:I31 đã được duyệt, giữ nguyên kho phụ trách Bình Dương của KH000221/KH000222 và giao bằng xe Cao Lãnh thứ 3.

- [x] Chụp bản dữ liệu đang chạy và kiểm tra 148 mã khách, 2 lệnh chuyển kho, phạm vi Bình Dương.
- [x] Tạo bản cập nhật có kiểm tra dữ liệu đồng thời, lưu audit và quy tắc kho giao riêng; giữ mọi dữ liệu ngoài phạm vi.
- [x] Điều chỉnh bộ tạo báo cáo GoClaw để phân nhóm theo tuyến giao nhưng tính tồn theo kho hàng.
- [x] Áp dụng database, đồng bộ knowledge Dashboard/GoClaw và các bản xuất.
- [x] Kiểm tra đối chiếu đủ 148 mục, ngoại lệ Phước Thiền, dữ liệu ngoài phạm vi, báo cáo giả lập và chất lượng mã.

Báo cáo cũ và lịch gửi Zalo giữ nguyên; báo cáo tiếp theo dùng lịch mới. Không kích hoạt gửi tin khi kiểm tra.

Đã áp dụng: 148 mục lịch khớp nguồn; thêm 6 bản ghi vào danh mục, ghi 145 audit (bao gồm cập nhật tên nguồn/vị trí ô); toàn bộ bản ghi database ngoài phạm vi giữ nguyên. Knowledge Dashboard v6 và GoClaw v12 cùng dùng lịch đã duyệt.

Kiểm tra: 4 unit tests; 2 tình huống chạy bộ tạo báo cáo thật với dữ liệu giả; tạo PNG trong thư mục tạm; Python compile cảnh báo thành lỗi; checksum các file đã cài. Bổ sung Pillow 13.0.0 vào scripts/.python-libs trong volume GoClaw để tạo ảnh. Không đổi schema hay mã giao diện, không triển khai các thay đổi ứng dụng khác đang có trong checkout.
