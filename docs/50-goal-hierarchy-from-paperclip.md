# 50 — Mục tiêu cho từng việc: lấy một khái niệm từ Paperclip, từ chối phần còn lại

> **Tài liệu sống:** `docs/50-goal-hierarchy-from-paperclip.md` — bản gốc ở đây.
> **Trạng thái:** `DONE` (vòng 39) · Không ADR mới (không đổi quyết định nào, chỉ thêm ràng buộc đo được)
> **Nguồn ngoài:** [`khanhlegood1/paperclip`](https://github.com/khanhlegood1/paperclip) — MIT, fork của `paperclipai/paperclip` (118.333★)
> **PO yêu cầu:** *"paperclip: áp dụng vào dự án"*

---

## 1. Vấn đề đo được trước khi viết gì

Yêu cầu là "áp dụng Paperclip vào dự án". Nhưng Paperclip là **một ứng dụng** — Node server,
React UI, Postgres, runner, ~370 MB, không có gì trong đó chạy offline được. Đưa nó vào đây
không phải là *áp dụng*, mà là *thay thế* bộ quản trị đang có bằng một bộ khác mà **25 cổng
hiện tại không kiểm được một dòng nào**.

Nên câu hỏi đúng không phải "chép Paperclip thế nào", mà là: **Paperclip có khái niệm nào
mà dự án này đang thiếu thật?**

Đo trước khi sửa:

```
$ grep -c 'goal\|"M0[0-9]"' pm/action-register.json
0
```

**13/13 việc không trỏ tới mục tiêu nào.** Trong khi đó `docs/06-implementation-roadmap.md` §1
đã định nghĩa **chín module** từ trước —`M01` Foundation/Auth/RLS/Ops · `M02` Dev Studio &
Secure ZIP · `M03` Isolated Edge Runtime & Game SDK · `M04` Poki Play Portal & Inspector ·
`M05` Poki 3-Stage Fit & Build Diff · `M06` Version Arena · `M07` Notcoin PoP/SPARK/Squads/SIWS ·
`M08` Solana Programs & Indexer · `M09` Launchpad UI, Rewards, Ads & CLI — **và không việc nào
trỏ vào chúng.**

Đây là một lỗ hổng hai chiều: việc bị mồ côi khỏi mục tiêu, mục tiêu bị mồ côi khỏi việc.
Hệ quả cụ thể, không trừu tượng: **không ai trả lời được "bỏ M08 đi thì mất gì"**, và sơ đồ
phụ thuộc trong `docs/06` (ví dụ `M08` chạy song song được sau `P03`) **không dùng để xếp
thứ tự việc được**, vì không có gì nối việc với module.

Paperclip gọi khái niệm này là **goal hierarchy** — việc phải nhìn thấy được nó phục vụ mục
tiêu lớn hơn nào. Đó là thứ duy nhất trong repo kia mà repo này thiếu **thật**, và thiếu
**đo được**.

## 2. Đã làm: một sổ mục tiêu, không phải một trường tự do

Không thêm cột `goal: "M08"` rồi thôi — ai cũng gõ được `M99`. Ba lớp:

**(a) Sổ mục tiêu** trong `pm/action-register.json`:

```json
"goals": { "M01": "Foundation, Auth, RLS & Ops", ... "M09": "..." },
"goals_source": "docs/06-implementation-roadmap.md §1 — sơ đồ M01→M09"
```

**(b) Mỗi việc** có `goal` **và** `goal_basis` — câu nói *vì sao* việc này thuộc module đó:

| Việc | Mục tiêu | Căn cứ (rút gọn) |
|---|---|---|
| P1 | `M08` | ràng buộc biên S_LP nằm trong `validate_launch` — chương trình on-chain |
| P2 | `M08` | root Merkle theo giờ là quyết định chi phí rent on-chain |
| P3 | `M01` | ghim phiên bản Python cho cổng CI = hạ tầng vận hành |
| P4 | `M01` | cổng là hạ tầng đo; M01 = Foundation & Ops |
| P5 | `M08` | biên (★) trên mô hình escrow là số học on-chain |
| P6 | `M01` | bốn bất biến chưa có mã kiểm = nợ hạ tầng kiểm chứng |
| P7 | `M01` | thống nhất tên cờ = vệ sinh công cụ CI |
| P8 | `M09` | thứ tự sản phẩm quyết định M09 hay dịch-vụ-kiểm-định đi trước |
| P9 | `M09` | Trust Stamp + báo cáo chẩn đoán = hai mục doanh thu của M09 |
| P10 | `M09` | cổng canh điểm công khai thuộc lớp phần thưởng |
| P11 | `M09` | điều kiện dừng 500 người chơi/tuần là tiêu chí sản phẩm |
| P12 | `M06` | KOL wave gắn với Arena |
| P13 | `M01` | kỷ luật ADR và chữ ký là quản trị dự án |

Phân bố: `M01`×5 · `M09`×4 · `M08`×3 · `M06`×1. Không việc nào bị gán vào `M02/M03/M04/M05/M07`
— và đó là **thông tin**, không phải lỗi: bốn module đó chưa có việc nào đang mở, nghĩa là
sổ việc **không phủ** toàn bộ lộ trình. Ghi ra thay vì ép cho đủ chín.

**(c) Bất biến 10** (`check_portal.py`) — không có nó thì (a) và (b) chỉ là lời hứa:

1. `docs/06` phải còn khai `M01→M09` (hết khai ⇒ không kiểm được mục tiêu ⇒ đỏ).
2. Mỗi `goal` trong sổ phải **có trong `docs/06`**.
3. Mỗi việc phải có `goal`, và `goal` đó phải nằm trong sổ.
4. Mỗi việc phải có `goal_basis` khác rỗng.

## 3. Heartbeat: trang phải nói được mình cũ bao nhiêu ngày

Khái niệm thứ hai lấy từ Paperclip. `as_of: "2026-11-23"` đứng yên trong khi commit vẫn chạy —
hôm nay **2026-11-30**, tức đã cũ **7 ngày**, và **không cổng nào đọc con số đó**. Đây đúng
loại lỗi của `*(chờ ký)*`: một con số trên màn hình có thể trôi đi mà không ai biết.

Trước: `Dữ liệu chốt ngày 23/11` — người đọc phải tự biết hôm nay là ngày nào rồi tự trừ.
Sau: `Dữ liệu chốt 23/11/2026 · cũ 7 ngày`, và khi quá 7 ngày thì `title` nói thẳng
*"con số trên trang có thể đã lạc hậu"*. `data.json` nay mang thêm `register_sha256` để biết
trang đang vẽ **bản nào** của sổ việc.

Kiểm bằng `check_portal_render.mjs`: nhãn ngày **buộc** phải khớp `cũ \d+ ngày|chốt hôm nay`,
và mỗi dòng việc **buộc** phải hiện `Mxx · <tên module lấy từ sổ>`. Chuỗi gõ tay trong
`app.js` không qua được cổng này.

**Một lỗi thật do cổng bắt được ngay:** `derive()` không trả `goals` xuống, nên nhãn vẽ ra
`M08 · M08` — app tự lấy mã làm tên. Nếu chỉ nhìn màn hình thì rất dễ cho qua ("có hiện
module là được"). Cổng so **chuỗi đầy đủ** nên đỏ ngay 10 dòng.

## 4. Đã từ chối gì, và vì sao

Một phần của "áp dụng" là nói rõ cái gì **không** áp dụng.

| Thành phần Paperclip | Quyết định | Lý do |
|---|---|---|
| Toàn bộ ứng dụng (370 MB, Node + React + Postgres) | **Từ chối** | Không cổng nào của repo này kiểm được nó offline; nó *thay* bộ quản trị chứ không *nuôi* bộ quản trị |
| `rules/*.mdc` (17 tệp luật văn xuôi) | **Từ chối** | Repo này đã có **25 cổng chạy được**, mạnh hơn luật văn xuôi: luật văn xuôi không có mã thoát |
| Ngân sách / "token salary" cho agent | **Từ chối** | Không có chi phí agent nào được theo dõi ở đây; thêm vào là bịa số |
| Trạng thái vòng đời agent (`pending_approval → preparing → verifying → ready → pausing → paused → terminating`) | **Từ chối (ghi nhận)** | `status` của sổ việc đã phủ cùng ý niệm; đổi sang bảy trạng thái kia là đổi từ vựng, không đổi năng lực |
| **Goal hierarchy** | **Nhận** | Thiếu thật, đo được (§1) |
| **Heartbeat / độ mới dữ liệu** | **Nhận** | `as_of` trôi 7 ngày mà không ai biết (§3) |
| Artifact phải đính kèm, không để trên đĩa | **Đã có tương đương** | Luật "một tuyên bố phải có tệp trên đĩa" + `check_claims` + bất biến "0 thiếu tệp" |

## 5. Kết quả

- `check_portal.py`: **PASS — 551 kiểm tra · 10 bất biến** (trước: 501 · 9)
- `check_portal.py --selftest`: **PASS — 13/13** (1 đối chứng + 12 phép phá; thêm P10 không mục
  tiêu, P11 mục tiêu bịa ngoài `docs/06`, P12 gán mà không có căn cứ)
- `check_portal_render.mjs`: **PASS** — có thêm kiểm nhãn mục tiêu và nhãn độ cũ
- `run_all_gates.sh`: **25/25 xanh**
- PDF md5 không đổi

**Điều KHÔNG thay đổi:** không ADR nào được ký, `needs_signature` vẫn **18**, 14 ADR `Accepted`
vẫn chưa ai ký. Gán mục tiêu cho việc **không** làm một việc trở thành đã xong, và **không**
làm một chữ ký xuất hiện. Mục tiêu là để trả lời "để làm gì" — không phải để trả lời "ai ký".
