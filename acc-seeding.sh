#!/usr/bin/env bash

# Copyright 2026 DigiX Lab
#
# SPDX-License-Identifier: AGPL-3.0-or-later

# Tạo tài khoản demo trên môi trường local. Mật khẩu lưu ngoài repo.
set -euo pipefail

cd "$(dirname "$0")"
[ -f compose.yaml ] && [ -f compose.dev.yaml ] || {
  echo "Không tìm thấy cấu hình Docker Compose ở gốc repo." >&2
  exit 1
}

export DEMO_USERS_ENABLED=true
export DEMO_USERS_SECRET_DIR="$HOME/.digix-demo-secrets"
mkdir -p "$DEMO_USERS_SECRET_DIR"
chmod 700 "$DEMO_USERS_SECRET_DIR"

echo "=== 1. Kiểm tra bản cập nhật main ==="
but pull --check
but pull

echo "=== 2. Khởi động stack dev ==="
# .next hiện là tmpfs, không cần xóa volume cũ hoặc xóa container thủ công.
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait

echo "=== 3. Tạo tài khoản demo (Keycloak + DB) ==="
docker compose -f compose.yaml -f compose.dev.yaml --profile demo build demo-users
make demo-users-seed

echo
echo "XONG. Mật khẩu nằm trong: $DEMO_USERS_SECRET_DIR/demo-users.json"
echo "Tiếp theo: đăng nhập admin.a/admin.b tại http://localhost:3000/ để tạo và xuất bản ứng dụng."
echo "Sau đó chạy: DEMO_USERS_ENABLED=true DEMO_USERS_SECRET_DIR=$DEMO_USERS_SECRET_DIR make demo-users-assign"
