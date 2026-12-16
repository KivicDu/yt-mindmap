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

Nguyên tắc: sản phẩm là công cụ học, không phải công cụ tóm tắt đa dụng. Từ ADR
0021, **học là mở, chia sẻ mới cần duyệt**: một nguồn công khai không nằm trong
danh sách chặn được mở để học, nhưng chỉ nguồn khớp allowlist mới được chia sẻ
công khai.

Sản phẩm **không phát video** — YouTube phát. Điều sản phẩm kiểm soát là việc
**đọc phụ đề, dựng map, lưu trữ và cho chia sẻ** nội dung đó.

### Hai tầng: học và chia sẻ

| Tầng | Ai thấy | Điều kiện |
|---|---|---|
| Học | chủ sở hữu và người được mời | nguồn công khai, không bị chặn, có phụ đề |
| Chia sẻ | bất kỳ ai có link | `content_verified=true` và `CONTENT_SHARE_REQUIRE_VERIFIED` bật |

- Nguồn ngoài allowlist vẫn mở, mang nhãn `unverified`, không có nút chia sẻ.
- `verified` chỉ đến từ một mục `allowlist:*`. Classifier, tiêu đề hay độ dài
  phụ đề không bao giờ tạo ra nó.
- `CONTENT_STUDY_REQUIRE_ALLOWLIST=false` là mặc định. Đặt `true` để quay lại
  cửa đóng của ADR 0019; `CONTENT_REQUIRE_ALLOWLIST` vẫn được đọc như alias cũ
  trong một phiên bản.
- Danh sách chặn chạy trước và luôn thắng: nguồn bị chặn không chạm tới phụ đề,
  cache hay AI.
- File `.srt/.vtt` vẫn là nguồn văn bản riêng tư; quét offline vẫn chạy, và chỉ
  chia sẻ được khi băm cue nằm trong allowlist.

### Allowlist là danh sách xuất bản

| Khoá allowlist | Khớp với |
|---|---|
| `CONTENT_ALLOW_CHANNEL_IDS` | ID kênh ổn định `UC…` — **khoá chính** |
| `CONTENT_ALLOW_CHANNELS` | Tên hiển thị của kênh — dự phòng cho cấu hình cũ |
| `CONTENT_ALLOW_VIDEO_IDS` | Một video 11 ký tự — ngoại lệ cho kênh hỗn hợp |
| `CONTENT_ALLOW_SUBTITLE_SHA256` | Băm SHA-256 của nội dung cue đã chuẩn hoá |

Kênh chỉ có một hai bài giảng **không cần** đưa cả kênh vào danh sách: thêm ID
của đúng video đó. Danh sách chặn (`CONTENT_BLOCK_*`) luôn được kiểm tra trước
và luôn thắng.

Allowlist rỗng **không phải** "cho phép tất cả": nó chỉ có nghĩa chưa có nguồn
nào được chia sẻ. Học vẫn mở.

### Ba điểm vào, một luật

1. **Dán link**: máy chủ lấy ID video, gọi oEmbed, và khi có Data API key thì
   tra ID kênh bằng một call `videos.list` (1 unit). Cổng chạy **trước**
   `fetch_transcript`, nên video bị chặn không chạm tới transcript, cache hay
   session. Nguồn ngoài allowlist vẫn tạo session, nhưng ở trạng thái
   `unverified`.
2. **Chọn từ tìm kiếm**: `/api/youtube/search` chạy đúng cổng đó trên từng kết
   quả, **bỏ kết quả bị chặn**, **bỏ video dưới 4 phút và mọi `#shorts`**, rồi
   trả mỗi kết quả với `fit: approved` hoặc `fit: unverified`. Quy tắc cũ
   "allowlist rỗng thì không tiêu unit nào" đã bị bỏ, vì allowlist không còn
   quyết định việc học. Ngưỡng 4 phút đổi được bằng
   `YOUTUBE_SEARCH_MIN_DURATION_SECONDS`; đặt `0` để tắt hẳn bộ lọc.
3. **Tải file `.srt/.vtt`**: file chỉ là văn bản, không có video để nhận diện và
   không có trình phát. Session lưu **không có video ID**; nội dung được quét
   bằng bộ quét offline cố định. File mặc định là riêng tư; chỉ chia sẻ được khi
   băm cue của nó nằm trong `CONTENT_ALLOW_SUBTITLE_SHA256`.

Mở lại một project đã lưu cũng là một lần qua cổng. Nếu nguồn bị bỏ khỏi
allowlist, project bị **demote** về `unverified`: chủ sở hữu vẫn học được, nhưng
link công khai trả 404. Project giữ provenance để duyệt lại sẽ khôi phục chia sẻ
mà không dựng lại map. Nhánh `allowlist:legacy` chỉ dành cho row cũ chưa có
provenance.

### Lớp 2 chỉ còn là tín hiệu từ chối

Classifier AI chạy khi `CONTENT_CLASSIFIER_ENABLED=true`, không chạy cho file tải
lên, và chỉ trên nguồn chưa `verified`. Nó có thể **từ chối** một video rõ ràng
không phải bài giảng, nhưng kết luận `lecture` không thể biến nguồn đó thành đã
xác nhận hay chia sẻ được.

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
| `content_not_lecture` | Ngoài allowlist **ở chế độ đóng** (`CONTENT_STUDY_REQUIRE_ALLOWLIST=true`) |
| `allowlist_not_configured` | Chế độ đóng và chưa duyệt nguồn nào |
| `subtitle_sensitive` | Bộ quét phụ đề từ chối nội dung tải lên |
| `content_sensitive` | AI đánh giá không an toàn — tín hiệu từ chối, không phải xác nhận |

### Cấu hình

Đặt trong `backend/.env` (hoặc biến môi trường).

| Biến | Ý nghĩa |
|---|---|
| `CONTENT_POLICY` | `enforce` (mặc định) hoặc `off` (tắt hoàn toàn, chỉ để tương thích cũ) |
| `CONTENT_STUDY_REQUIRE_ALLOWLIST` | `false` (mặc định); `true` = cửa đóng ADR 0019 |
| `CONTENT_REQUIRE_ALLOWLIST` | Alias cũ của biến trên; chỉ đọc khi biến mới không có |
| `CONTENT_ALLOW_CHANNEL_IDS` | ID kênh `UC…` được phép chia sẻ, phân cách bằng dấu phẩy |
| `CONTENT_ALLOW_CHANNELS` | Tên kênh được phép — dự phòng, dễ hỏng khi kênh đổi tên |
| `CONTENT_ALLOW_VIDEO_IDS` | ID video được phép chia sẻ (11 ký tự) |
| `CONTENT_ALLOW_SUBTITLE_SHA256` | Băm cue phụ đề được phép chia sẻ |
| `CONTENT_BLOCK_CHANNEL_IDS` | ID kênh bị chặn |
| `CONTENT_BLOCK_CHANNELS` | Tên kênh bị chặn |
| `CONTENT_BLOCK_VIDEO_IDS` | ID video bị chặn |
| `CONTENT_BLOCK_SUBTITLE_SHA256` | Băm cue phụ đề bị chặn |
| `CONTENT_SUBTITLE_SCAN_ENABLED` | `true` (mặc định); quét văn bản file tải lên, không gọi AI |
| `CONTENT_CLASSIFIER_ENABLED` | `true` (mặc định); tín hiệu từ chối, không xác nhận nguồn |
| `CONTENT_CLASSIFIER_CUES` | Số cue đầu đọc khi phân loại, mặc định `30` (tối đa 30) |
| `CONTENT_VISUAL_CHECK_ENABLED` | `false` (mặc định); thêm ảnh vào call classifier |
| `CONTENT_VISUAL_MAX_IMAGES` | Số ảnh tối đa, mặc định `6` (trần tuyệt đối `8`) |
| `YOUTUBE_SEARCH_ENABLED` | `false` (mặc định); cần cả key Data API mới bật tìm kiếm |
| `YOUTUBE_DATA_API_KEY` | Key Data API phía máy chủ; không bao giờ gửi xuống trình duyệt |
| `YOUTUBE_SEARCH_MIN_DURATION_SECONDS` | Ngưỡng tối thiểu của kết quả tìm kiếm, mặc định `240`; `0` = tắt lọc |
| `CONTENT_VISUAL_FETCH_TIMEOUT` | Timeout mỗi lần tải ảnh, mặc định `5` giây |
| `CONTENT_VISUAL_MAX_BYTES` | Giới hạn mỗi ảnh, mặc định `1_500_000` byte |
| `CONTENT_SHARE_REQUIRE_VERIFIED` | `true` (mặc định); chỉ để `false` tạm thời khi di chuyển dữ liệu cũ |

Ví dụ cho buổi demo — học mở, chỉ chia sẻ đúng kênh đã kiểm:

```env
CONTENT_POLICY=enforce
CONTENT_STUDY_REQUIRE_ALLOWLIST=false
CONTENT_ALLOW_CHANNEL_IDS=UCxxxxxxxxxxxxxxxxxxxxxx
CONTENT_ALLOW_VIDEO_IDS=<id-video-1>,<id-video-2>
```

### Giới hạn phải nói thẳng

- Allowlist chỉ quyết định **chia sẻ**. Chủ sở hữu vẫn phải tự duy trì danh sách
  và duyệt tay trước khi thêm một kênh.
- Học mở nghĩa là người học có thể gặp nguồn chưa được duyệt. Blocklist và bộ
  quét phụ đề là hai bộ lọc duy nhất; cả hai đều là lựa chọn rõ ràng.
- oEmbed **không có** ID kênh. Nếu chưa có Data API key, một link dán vào chỉ
  khớp được bằng ID video hoặc tên kênh cũ; nguồn vẫn học được nhưng không thể
  `verified` nếu không khớp.
- Bộ quét phụ đề là quy tắc từ vựng, không phải mô hình ngôn ngữ. Nó xử lý các
  câu tiếng Việt nhập nhằng đã biết, nhưng vẫn có thể bỏ sót cách nói lạ. Chủ sở
  hữu duyệt băm mới là quyết định cuối.
- File `.srt/.vtt` bị quét **văn bản**, không có khung hình để kiểm. Một file
  sạch chữ vẫn có thể mô tả nội dung không phù hợp; đừng chia sẻ băm của file
  chưa xem.
- Tín hiệu ảnh chỉ lấy mẫu rải rác; ảnh nhạy cảm ở đoạn không lấy mẫu vẫn có thể
  lọt. Đây chưa phải kiểm duyệt khung hình.
- Chặn không có nghĩa là kiểm duyệt mọi nội dung. Nghĩa là sản phẩm chỉ xử lý
  những gì nằm trong phạm vi đã cam kết ở trang này; phần còn lại là trách nhiệm
  của người học khi chọn nguồn.

## Bối cảnh một nhánh, chỉ khi có nguồn

Một nhánh như *Huế* có thể cần một câu giải thích mà bài giảng không nói. Tính năng
bật mặc định (`ENTITY_CONTEXT_ENABLED` có thể đặt thành `false` để tắt); chọn một
nhánh sẽ mở panel ngay dưới video:
tên nhánh, ô `Từ hoặc cụm từ` và nút `Tra cứu`. Người học tự gõ đúng từ mình chưa
hiểu — chỉ từ đó được gửi sang Wikipedia, không phải cả nhãn nhánh. Panel trượt
lên từ đáy cột video; đóng (nút ×, `Esc`, chọn lại nhánh, hoặc mở panel khác) thì
trượt xuống và chỉ còn video — không còn ô trống chờ nội dung. Nút `Chi tiết nhánh`
mở ngăn chi tiết để sửa nhãn, ghi chú và xem trích dẫn phụ đề.

- Chỉ nhận bài có **đúng tên** từ đã gửi (hoặc một trang đổi hướng từ đúng tên
  đó), thuộc không gian chính, không phải trang định hướng, phần mở đầu đủ dài.
- Dấu là một phần của tên: *Huế* là thành phố, *hue* không phải. Không có "ý bạn
  là", không đoán, không gọi AI.
- Thẻ chỉ có chữ, kèm `Nguồn: Wikipedia · CC BY-SA 4.0` và link bài gốc. Không
  ảnh, không lưu vào cơ sở dữ liệu, không trộn vào map, không có trong bản xuất
  markdown/PDF và không gửi lại cho mô hình.
- Không tìm thấy thì panel hiện một dòng nhỏ `Không tìm thấy bài Wikipedia cho
  “…”`; hết hạn mức hay lỗi mạng thì không hiện gì thêm: không khung rỗng, không
  báo lỗi.
- Vì người học tự gõ từ và bấm `Tra cứu`, chính từ đó là thứ được gửi — kể cả khi
  họ gõ lại một nhãn đã tự đổi tên. Đừng tra nếu từ đó là thông tin riêng.
- Phiên bản này chỉ tra hai ngôn ngữ `vi` và `en`: ưu tiên ngôn ngữ đầu ra của
  map, nếu không có thì theo ngôn ngữ phụ đề.
