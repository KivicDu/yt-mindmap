# Phạm vi sản phẩm: yt-mindmap dạy cái gì

> Tài liệu này trả lời hai câu bị hỏi nhiều nhất: *"từ video sang mindmap rồi thì
> mindmap để làm gì?"* và *"video nào được phép?"*. Đây là cam kết về phạm vi,
> không phải danh sách tính năng.

## Câu trả lời ngắn

> **yt-mindmap giúp học cấu trúc lập luận của một bài giảng**: cái gì là ý chính,
> cái gì là chi tiết, và mỗi ý nằm ở phút nào — để lúc ôn không phải xem lại cả video.

Video là phương tiện tuyến tính: một bài 2 tiếng chứa 40 ý nhưng chỉ điều hướng
được bằng thanh tua. Mindmap trả lại **hình dạng** bị mất đó. Sản phẩm không dạy
"nội dung" nói chung; nó dạy **cấu trúc của nội dung**.

## Ba việc chỉ mindmap làm được

| Việc | Ý nghĩa |
|---|---|
| **Nén** | 40 ý trong 2 tiếng → 15 nhánh, liếc 10 giây thấy toàn cảnh |
| **Tổ chức** | Quan hệ cha–con, thứ mà danh sách chapter của YouTube không có |
| **Điều hướng** | Mỗi nhánh có `time`, bấm là tua đúng đoạn |

Nếu bỏ mindmap đi mà chỉ giữ transcript + timestamp + player thì mất đúng ba
việc trên. Đó là lý do tồn tại của sản phẩm.

## Mindmap KHÔNG dạy cái gì

Nói rõ để không bị hiểu nhầm:

- **Không dạy kiến thức chuyên môn** thay cho bài giảng; đây là bản đồ của bài
  giảng, không phải bài giảng khác.
- **Không luyện giải bài, không luyện tư duy toán, không thay bài tập.**
- **Không đảm bảo nhớ.** Nhớ hay không là do người học; sản phẩm chỉ tạo điều
  kiện để ôn lại và tự kiểm.
- **Không chấm điểm cho ai.** Kết quả tự kiểm là của riêng người học, không dùng
  để xếp hạng hay so sánh.

## Một bài học có ba chặng

| Chặng | Câu hỏi của người học | Vai trò của map | Tình trạng |
|---|---|---|---|
| **a. Khi nghe** | "Mình đang ở đâu trong bài?" | Bản đồ sống, đọc lướt, tự thu gọn | Có |
| **b. Khi ôn** | "Quên đoạn này thì nhảy tới đâu?" | Bản chỉ mục có timestamp | Có (kèm cảnh báo phút trống) |
| **c. Sau khi ôn** | "Mình nắm được bao nhiêu?" | Map bị che, người học dựng lại | Có (ADR 0014) |

Ba chặng dùng **cùng một map**. Chặng c không tạo map khác — nó che map đã có.
Kết quả tự kiểm là hai phân số đếm được (ví dụ *9/12 nhánh, 4/6 ý chính*), **không**
phải một phần trăm "hiểu" gộp, vì trọng số của một con số như vậy không có cơ sở.

## Video nào được phép

Nguyên tắc: sản phẩm là công cụ học, không phải công cụ tóm tắt đa dụng. Một
nguồn chỉ được xử lý khi **chủ sở hữu đã duyệt nó** và nó không nằm trong danh
sách bị chặn.

Sản phẩm **không phát video** — YouTube phát. Điều sản phẩm kiểm soát là việc
**đọc phụ đề, dựng map, lưu trữ và cho chia sẻ** nội dung đó.

### Allowlist là cổng, không phải gợi ý

Gate cũ đoán: tiêu đề giống bài giảng, phụ đề đủ dài → "có vẻ là bài giảng", rồi
một call AI xác nhận. Đoán không phải là cho phép. Từ ADR 0019, mặc định
`CONTENT_REQUIRE_ALLOWLIST=true` và chỉ nguồn nằm trong allowlist mới mở được.

| Khoá allowlist | Khớp với |
|---|---|
| `CONTENT_ALLOW_CHANNEL_IDS` | ID kênh ổn định `UC…` — **khoá chính** |
| `CONTENT_ALLOW_CHANNELS` | Tên hiển thị của kênh — dự phòng cho cấu hình cũ |
| `CONTENT_ALLOW_VIDEO_IDS` | Một video 11 ký tự — ngoại lệ cho kênh hỗn hợp |
| `CONTENT_ALLOW_SUBTITLE_SHA256` | Băm SHA-256 của nội dung cue đã chuẩn hoá |

Kênh chỉ có một hai bài giảng **không cần** đưa cả kênh vào danh sách: thêm ID
của đúng video đó. Danh sách chặn (`CONTENT_BLOCK_*`) luôn được kiểm tra trước
và luôn thắng.

Allowlist rỗng **không phải** "cho phép tất cả". Đó là danh sách đóng không có
gì, nên cổng từ chối với mã `allowlist_not_configured` trước khi tải phụ đề, ghi
cache hay gọi AI.

### Ba điểm vào, một luật

1. **Dán link**: máy chủ lấy ID video, gọi oEmbed, và khi có Data API key thì
   tra ID kênh bằng một call `videos.list` (1 unit). Cổng chạy **trước**
   `fetch_transcript`, nên video bị chặn không chạm tới transcript, cache hay
   session.
2. **Chọn từ tìm kiếm**: `/api/youtube/search` chạy đúng cổng đó trên từng kết
   quả và bỏ những video không mở được. Dữ liệu trả về chỉ còn `fit: approved`.
   Nếu chưa có allowlist cho video/kênh, endpoint trả `unavailable` mà **không
   tiêu một unit nào**.
3. **Tải file `.srt/.vtt`**: file chỉ là văn bản, không có video để nhận diện và
   không có trình phát. Session lưu **không có video ID**; nội dung được quét
   bằng bộ quét offline cố định. File mặc định là riêng tư; chỉ chia sẻ được khi
   băm cue của nó nằm trong `CONTENT_ALLOW_SUBTITLE_SHA256`.

Mở lại một project đã lưu cũng là một lần qua cổng. Nếu kênh bị bỏ khỏi
allowlist, map cũ không tiếp tục phát. Project lưu `video_author`,
`video_channel_id` và `subtitle_sha256` để lần mở sau kiểm tra lại được; project
cũ chưa có các cột này giữ kết quả cũ theo nhánh `allowlist:legacy` thay vì mất
map.

### Lớp 2 chỉ còn là ngoại lệ

Classifier AI chỉ chạy khi chủ sở hữu **chủ động** đặt
`CONTENT_REQUIRE_ALLOWLIST=false`, và không chạy cho file tải lên. Ở chế độ đó
nó vẫn có thể **từ chối** một video rõ ràng không phải bài giảng, nhưng một kết
luận `lecture` không thể biến nguồn đó thành đã xác nhận hay chia sẻ được.

### Bộ quét phụ đề tiếng Việt

`subtitle_guard` chuẩn hoá Unicode, chữ hoa/thường và leetspeak, rồi tách:

- **cụm cứng** — hành vi nguy hiểm rõ ràng;
- **cụm mềm** — từ có nghĩa đời thường: *giết thời gian*, *đá bóng*, *bom tấn*,
  *hack não*, *hiếp đáp*, *cai nghiện ma túy*.

Cụm mềm chỉ bị chặn khi cả cửa sổ câu đọc như một chỉ dẫn. Ngữ cảnh bảo vệ hoặc
phủ định (*phòng chống*, *không*, *luật về*) được miễn. Một chỉ dẫn nằm trong
câu có chữ "bài giảng" vẫn bị chặn. Kết quả chỉ chứa mã luật và vị trí cue,
không chứa nội dung nhạy cảm, nên log vẫn sạch.

Đây là mức sàn, không phải kiểm duyệt thông minh: chủ sở hữu vẫn duyệt băm.

### Chia sẻ vẫn đóng mặc định

`CONTENT_SHARE_REQUIRE_VERIFIED=true` và `shareable()` đọc `content_verified`.
Project chưa xác nhận trả 404 ở trang chia sẻ công khai và tiêu đề không xuất
hiện trong metadata. File tải lên bắt đầu ở trạng thái chưa xác nhận.

Lỗi trả về theo hợp đồng `{code, message}` hiện có:

| `code` | Nghĩa |
|---|---|
| `video_blocked` | Video/kênh/băm phụ đề nằm trong blocklist |
| `content_not_lecture` | Ngoài allowlist ở chế độ `enforce` |
| `allowlist_not_configured` | Chưa duyệt nguồn nào |
| `subtitle_sensitive` | Bộ quét phụ đề từ chối nội dung tải lên |
| `content_sensitive` | Chỉ ở chế độ bỏ allowlist: AI đánh giá không an toàn |

### Cấu hình

Đặt trong `backend/.env` (hoặc biến môi trường).

| Biến | Ý nghĩa |
|---|---|
| `CONTENT_POLICY` | `enforce` (mặc định) hoặc `off` (tắt hoàn toàn, chỉ để tương thích cũ) |
| `CONTENT_REQUIRE_ALLOWLIST` | `true` (mặc định); `false` là bỏ cổng allowlist, chỉ dùng khi thật cần |
| `CONTENT_ALLOW_CHANNEL_IDS` | ID kênh `UC…` được phép, phân cách bằng dấu phẩy |
| `CONTENT_ALLOW_CHANNELS` | Tên kênh được phép — dự phòng, dễ hỏng khi kênh đổi tên |
| `CONTENT_ALLOW_VIDEO_IDS` | ID video được phép (11 ký tự) |
| `CONTENT_ALLOW_SUBTITLE_SHA256` | Băm cue phụ đề được phép chia sẻ |
| `CONTENT_BLOCK_CHANNEL_IDS` | ID kênh bị chặn |
| `CONTENT_BLOCK_CHANNELS` | Tên kênh bị chặn |
| `CONTENT_BLOCK_VIDEO_IDS` | ID video bị chặn |
| `CONTENT_BLOCK_SUBTITLE_SHA256` | Băm cue phụ đề bị chặn |
| `CONTENT_SUBTITLE_SCAN_ENABLED` | `true` (mặc định); quét văn bản file tải lên, không gọi AI |
| `CONTENT_CLASSIFIER_ENABLED` | Chỉ có tác dụng khi allowlist bị bỏ; mặc định `true` |
| `CONTENT_CLASSIFIER_CUES` | Số cue đầu đọc khi phân loại, mặc định `30` (tối đa 30) |
| `CONTENT_VISUAL_CHECK_ENABLED` | `false` (mặc định); thêm ảnh vào call classifier ở chế độ ngoại lệ |
| `CONTENT_VISUAL_MAX_IMAGES` | Số ảnh tối đa, mặc định `6` (trần tuyệt đối `8`) |
| `CONTENT_VISUAL_FETCH_TIMEOUT` | Timeout mỗi lần tải ảnh, mặc định `5` giây |
| `CONTENT_VISUAL_MAX_BYTES` | Giới hạn mỗi ảnh, mặc định `1_500_000` byte |
| `CONTENT_SHARE_REQUIRE_VERIFIED` | `true` (mặc định); chỉ để `false` tạm thời khi di chuyển dữ liệu cũ |

Ví dụ cho buổi demo — chỉ cho phép đúng kênh và video đã kiểm:

```env
CONTENT_POLICY=enforce
CONTENT_REQUIRE_ALLOWLIST=true
CONTENT_ALLOW_CHANNEL_IDS=UCxxxxxxxxxxxxxxxxxxxxxx
CONTENT_ALLOW_VIDEO_IDS=<id-video-1>,<id-video-2>
```

### Giới hạn phải nói thẳng

- Chủ sở hữu phải tự duy trì allowlist. Đó là mục đích: quyền được cấp rõ ràng
  và kiểm tra được trong cấu hình, không suy đoán theo từng video.
- oEmbed **không có** ID kênh. Nếu chưa có Data API key, một link dán vào chỉ
  khớp được bằng ID video hoặc tên kênh cũ; cổng vẫn từ chối những gì nó không
  khớp, nhưng không tra được ID kênh.
- Bộ quét phụ đề là quy tắc từ vựng, không phải mô hình ngôn ngữ. Nó xử lý các
  câu tiếng Việt nhập nhằng đã biết, nhưng vẫn có thể bỏ sót cách nói lạ. Chủ sở
  hữu duyệt băm mới là quyết định cuối.
- File `.srt/.vtt` bị quét **văn bản**, không có khung hình để kiểm. Một file
  sạch chữ vẫn có thể mô tả nội dung không phù hợp; đừng chia sẻ băm của file
  chưa xem.
- Tín hiệu ảnh ở chế độ ngoại lệ chỉ lấy mẫu rải rác; ảnh nhạy cảm ở đoạn không
  lấy mẫu vẫn có thể lọt. Đây chưa phải kiểm duyệt khung hình.
- Chặn không có nghĩa là kiểm duyệt mọi nội dung. Nghĩa là sản phẩm chỉ xử lý
  những gì nằm trong phạm vi đã cam kết ở trang này.

## Bối cảnh một nhánh, chỉ khi có nguồn

Một nhánh như *Huế* có thể cần một câu giải thích mà bài giảng không nói. Khi chủ
sở hữu bật `ENTITY_CONTEXT_ENABLED`, cuối ngăn chi tiết có một nút
`Tra bối cảnh`; chỉ cú bấm đó mới gửi nhãn nhánh sang Wikipedia.

- Chỉ nhận bài có **đúng tên** nhãn (hoặc một trang đổi hướng từ đúng tên đó),
  thuộc không gian chính, không phải trang định hướng, phần mở đầu đủ dài.
- Dấu là một phần của tên: *Huế* là thành phố, *hue* không phải. Không có "ý bạn
  là", không đoán, không gọi AI.
- Thẻ chỉ có chữ, kèm `Nguồn: Wikipedia · CC BY-SA 4.0` và link bài gốc. Không
  ảnh, không lưu vào cơ sở dữ liệu, không trộn vào map, không có trong bản xuất
  markdown/PDF và không gửi lại cho mô hình.
- Không tìm thấy, hết hạn mức hay lỗi mạng thì không hiện gì: không khung rỗng,
  không báo lỗi.
- Vì nút là một cú bấm có chủ đích, nhãn người học tự đổi tên cũng được gửi khi
  họ bấm. Đừng bấm nếu tên nhánh là thông tin riêng.
- Phiên bản này chỉ tra hai ngôn ngữ `vi` và `en`: ưu tiên ngôn ngữ đầu ra của
  map, nếu không có thì theo ngôn ngữ phụ đề.
