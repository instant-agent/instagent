#!/bin/sh
set +x
set -eu

fail() { printf '%s\n' "$*" >&2; exit 1; }

apply=0
phase=all
for option do
  case "$option" in
    --apply) apply=1 ;;
    --resources-only|--prepare-only)
      [ "$phase" = all ] || fail '只能选一个阶段参数'
      phase=$option ;;
    --help)
      printf '%s\n' '用法：sh setup.sh [--apply] [--resources-only|--prepare-only]'
      exit 0 ;;
    *) fail "未知参数：$option" ;;
  esac
done

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
schema=$here/../../../andbot-join/crawl-schema.sql
export CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44
export NO_COLOR=1
bucket=neurips-crawl
db=instagent-neurips-private-rnd
prod=andbot-join
staging=andbot-join-staging
staging_key_file=$HOME/.config/relink/join_reader_key_staging
prod_key_file=$HOME/.config/relink/join_reader_key_prod
cd "$HOME"

wrangler() { CI=true arch -arm64 npx -y wrangler@4 "$@"; }

plan() {
  printf '[dry-run] arch -arm64 npx -y wrangler@4'
  for arg do
    printf " '%s'" "$(printf '%s' "$arg" | sed "s/'/'\\\\''/g")"
  done
  printf '\n'
}

read_wrangler() { wrangler "$@" 2>/dev/null || fail "只读检查失败（$1 $2），请核对 Cloudflare 权限、目标资源和网络"; }
write_wrangler() { wrangler "$@" >/dev/null 2>&1 || fail "Wrangler 写入失败（$1 $2 $3），请核对权限、资源状态和网络"; }

ensure_bucket() {
  if [ "$apply" = 0 ]; then
    plan r2 bucket list
    printf '%s\n' '# 以下命令仅在桶缺失时执行'
    plan r2 bucket create "$bucket"
    return
  fi
  buckets=$(read_wrangler r2 bucket list)
  if printf '%s\n' "$buckets" | awk -v bucket="$bucket" '$1 == "name:" && $2 == bucket { found = 1 } END { exit !found }'; then
    printf 'R2 桶已存在：%s\n' "$bucket"
  else
    write_wrangler r2 bucket create "$bucket"
    printf '已创建 R2 桶：%s\n' "$bucket"
  fi
}

ensure_schema() {
  # This schema contains only CREATE statements and no semicolons inside literals. Comment lines are dropped first:
  # each statement is flattened onto one line, where a "--" comment would swallow the rest of it.
  statements=$(sed -e 's/--.*$//' "$schema" | awk 'BEGIN { RS = ";" } { gsub(/[[:space:]]+/, " "); sub(/^ /, ""); sub(/ $/, ""); if (length) print $0 ";" }')
  [ -n "$statements" ] || fail 'crawl-schema.sql 为空'
  printf '%s\n' "$statements" | while IFS= read -r sql; do
    read -r create kind if_word not_word exists name rest <<EOF
$sql
EOF
    [ "$create $if_word $not_word $exists" = 'CREATE IF NOT EXISTS' ] || fail 'crawl-schema.sql 只允许 CREATE ... IF NOT EXISTS'
    case "$kind:$name" in
      TABLE:person_social_text|TABLE:person_social_image|TABLE:person_social_status|INDEX:pst_person|INDEX:pss_run) ;;
      *) fail 'crawl-schema.sql 含未知的表或索引，请检查存在性查询' ;;
    esac
    check="SELECT name FROM sqlite_master WHERE type=lower('$kind') AND name='$name';"
    if [ "$apply" = 0 ]; then
      plan d1 execute "$db" --remote --yes --json --command "$check"
      printf '%s\n' '# 以下命令仅在表或索引缺失时执行'
      plan d1 execute "$db" --remote --yes --command "$sql"
    else
      rows=$(read_wrangler d1 execute "$db" --remote --yes --json --command "$check")
      count=$(printf '%s' "$rows" | node -e '
        const [result] = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
        if (result?.success !== true || !Array.isArray(result.results)) process.exit(1);
        process.stdout.write(String(result.results.length));
      ' 2>/dev/null) || fail "无法确认 D1 对象状态：$name"
      if [ "$count" = 0 ]; then
        write_wrangler d1 execute "$db" --remote --yes --command "$sql"
        printf '已创建 D1 对象：%s\n' "$name"
      else
        printf 'D1 对象已存在：%s\n' "$name"
      fi
    fi
  done
}

secret_names() {
  list=$(read_wrangler secret list --name "$1" --format json)
  printf '%s' "$list" | node -e '
    const entries = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    if (!Array.isArray(entries) || !entries.every((x) => /^[A-Za-z0-9_]+$/.test(x?.name ?? ""))) process.exit(1);
    for (const { name } of entries) console.log(name);
  ' 2>/dev/null || fail "无法确认 $1 的 secret 列表"
}

has_secret() { printf '%s\n' "$1" | grep -Fxq -- "$2"; }

put_github() (
  token=${GITHUB_TOKEN:-}
  if [ -z "$token" ]; then
    token=$(gh auth token 2>/dev/null) || fail '请设置 GITHUB_TOKEN 或先登录 gh'
  fi
  [ -n "$token" ] || fail 'GITHUB_TOKEN 为空'
  printf '%s' "$token" | write_wrangler secret put GITHUB_TOKEN --name "$1"
)

prepare_workers() {
  for worker in "$prod" "$staging"; do
    if [ "$apply" = 0 ]; then
      plan secret list --name "$worker" --format json
      printf '%s\n' '# 以下命令仅在 GITHUB_TOKEN 缺失时执行，stdin ← GITHUB_TOKEN 环境变量或 gh auth token'
      plan secret put GITHUB_TOKEN --name "$worker"
      continue
    fi
    names=$(secret_names "$worker")
    if has_secret "$names" GITHUB_TOKEN; then
      printf '%s 已有 GITHUB_TOKEN\n' "$worker"
    else
      put_github "$worker"
      printf '%s 已设置 GITHUB_TOKEN\n' "$worker"
    fi
  done
}

prepare_reader_key() (
  worker=$1
  key_file=$2
  if [ "$apply" = 0 ]; then
    printf '[dry-run] openssl rand -hex 32 → %s（权限 600）和 %s secret 的 stdin\n' "$key_file" "$worker"
    plan secret put READER_KEY --name "$worker"
    exit 0
  fi
  umask 077
  mkdir -p "$(dirname -- "$key_file")" || fail '无法创建 reader key 目录'
  pending=$(mktemp "$key_file.XXXXXXXX") || fail '无法创建 reader key 文件'
  if ! openssl rand -hex 32 > "$pending" 2>/dev/null; then
    rm -f -- "$pending"
    fail "无法生成 $worker READER_KEY"
  fi
  if ! wrangler secret put READER_KEY --name "$worker" < "$pending" >/dev/null 2>&1; then
    fail "无法确认 $worker READER_KEY 写入结果，待核对的本地文件：$pending"
  fi
  mv -f -- "$pending" "$key_file" || fail "已上传 $worker READER_KEY，本地文件仍在：$pending"
  printf '%s 已设置 READER_KEY，保存于 %s\n' "$worker" "$key_file"
)

if [ "$apply" = 0 ]; then
  printf '[dry-run] cd "%s"，CLOUDFLARE_ACCOUNT_ID=%s\n' "$HOME" "$CLOUDFLARE_ACCOUNT_ID"
fi
ensure_bucket
ensure_schema
[ "$phase" != --resources-only ] || exit 0
prepare_workers
prepare_reader_key "$staging" "$staging_key_file"
prepare_reader_key "$prod" "$prod_key_file"
