# B14a — ứng viên model AI nội bộ để duyệt (03/12/2026)

**Chỉ là đề xuất.** Không tải weights vào Compose, không bật `AI_ENABLED` hay
`AI_MODEL_APPROVED`; không suy từ metadata license rằng đã được pháp chế duyệt.
Kết quả Gateway ở [B14a-live-smoke-20261203.md](B14a-live-smoke-20261203.md)
không phải bài thử model.

| Vai trò | Ứng viên và revision bất biến | License công bố | Artifact/hash hiện biết | Còn phải kiểm |
| --- | --- | --- | --- | --- |
| Embedding | [Qwen3-Embedding-0.6B-GGUF](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/tree/370f27d7550e0def9b39c1f16d3fbaa13aa67728) @ `370f27d7550e0def9b39c1f16d3fbaa13aa67728`, file `Qwen3-Embedding-0.6B-Q8_0.gguf` | Model card của tác giả ghi `apache-2.0`; [model gốc](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B/tree/97b0c614be4d77ee51c0cef4e5f07c00f9eb65b3) cũng ghi `apache-2.0` | Header `X-Linked-ETag` của Hugging Face cho file tại revision trên: `06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439` (**chưa hash file đã tải**). Card ghi tối đa 1024 chiều. | Tải từ revision pin, kiểm SHA-256 cục bộ khớp LFS OID, giữ license/notices, đo tiếng Việt, kiểm API trả đúng 1024 chiều/đúng thứ tự batch. |
| Sinh câu trả lời | [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/tree/cdbee75f17c01a7cc42f958dc650907174af0554) @ `cdbee75f17c01a7cc42f958dc650907174af0554` | [LICENSE](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/blob/cdbee75f17c01a7cc42f958dc650907174af0554/LICENSE) Apache-2.0, Copyright 2024 Alibaba Cloud | Ba shard `safetensors`; **chưa có GGUF đã chọn hoặc SHA-256 artifact chạy**. | Pin toàn bộ shard/hash, chọn quantization, chuyển đổi có provenance hoặc chọn GGUF chính thức có license tương ứng; hash GGUF đã chạy, thử `/v1/chat/completions`, citation/safety và benchmark tiếng Việt. |
| Runtime đề xuất | [llama.cpp `b12952`](https://github.com/ggml-org/llama.cpp/tree/445d5f041cfa5b8259e4854bdf20680a42edaf67) @ `445d5f041cfa5b8259e4854bdf20680a42edaf67` | [MIT LICENSE](https://github.com/ggml-org/llama.cpp/blob/445d5f041cfa5b8259e4854bdf20680a42edaf67/LICENSE) | Chưa build/chọn image digest, SBOM và binary hash. | Hai `llama-server` riêng trên mạng nội bộ; embedding dùng `--embedding --pooling last` theo card GGUF; kiểm hợp đồng OpenAI `/v1/embeddings` và `/v1/chat/completions` với `LocalAiAdapter` thực tế. |

**Cấu hình dự kiến sau khi duyệt:** `AI_EMBEDDING_DIMENSIONS=1024` (khác mặc
định 384), model ID và server alias phải khớp request; index tạo trước đó phải
rebuild theo revision, không trộn vector cũ/mới. Repo chưa khai báo runtime
containers hay weights; không thêm URL ngoài vào allowlist của adapter.

**Nguồn lực:** máy thử hiện có RTX 3050 Laptop 4 GiB VRAM, nên không giả định
4B BF16 chạy vừa GPU. Thử GGUF lượng tử hóa với context/KV cache hạn chế và
CPU offload nếu cần; đo RSS/VRAM, thời gian indexing, latency và thông lượng.
Không tải nhiều GiB weights vào máy/stack chung trước khi chốt ngân sách.

## Cổng quyết định

1. Owner/pháp chế xác nhận quyền sử dụng nội bộ, thương mại, phân phối, nghĩa vụ
   giữ LICENSE/NOTICE của **đúng** weights, bản quantize và image runtime;
   lưu nguồn, revision, hash sau tải, image digest/SBOM.
2. Định tuyến API/worker tới hai endpoint nội bộ và **chặn outbound thật** cho
   workload AI. Gateway smoke ngày 03/12 cho thấy API container truy cập
   `https://example.com` HTTP 200; hostname allowlist trong code không đủ.
   Tách bước tải/refresh signature ClamAV và tải model ra khỏi mạng runtime.
   Chạy lại ca egress âm và ghi bằng chứng.
3. Kiểm embeddings tiếng Việt trên tập câu hỏi/đoạn văn ERP/CRM có nhãn,
   nhiễu/sai tenant, batch/dimensions; kiểm trả lời có trích nguồn, không lộ
   dữ liệu tenant khác và không bịa khi không có bằng chứng. Reviewer duyệt
   ngưỡng kết quả trước khi bật AI.
4. Chỉ khi ba cổng trên đạt mới bật cờ trên stack riêng và chạy E2E
   `TC-AI-01..05`; R04/R05 vẫn cần biên bản nghiệm thu riêng. Nếu không đạt,
   giữ AI tắt và đánh dấu **Chưa thử/Bị chặn**.
