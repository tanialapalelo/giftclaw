#!/usr/bin/env bash
# Stand-in for the `aws` command in tests: "R2" is a folder on disk. It
# understands exactly the calls scripts/backup.sh, restore.sh and
# restore-drill.sh make, and refuses anything else loudly, so a script that
# starts using another call fails the test instead of silently passing.
#
#   aws s3 cp <local> s3://bucket/key     upload
#   aws s3 cp s3://bucket/key <local>     download
#   aws s3api list-objects-v2 --bucket B --prefix P ...   the newest key under P, or None
#
# FAKE_R2_DIR is the folder that plays the bucket store (required).
set -euo pipefail
: "${FAKE_R2_DIR:?FAKE_R2_DIR is not set}"

die() {
  echo "fake-aws: unsupported call: $*" >&2
  exit 64
}

to_path() { printf '%s/%s' "$FAKE_R2_DIR" "${1#s3://}"; }

case "${1:-}" in
  s3)
    [ "${2:-}" = cp ] || die "$@"
    src="${3:-}"
    dst="${4:-}"
    [ -n "$src" ] && [ -n "$dst" ] || die "$@"
    if [[ "$src" == s3://* ]]; then
      [ -f "$(to_path "$src")" ] || {
        echo "fake-aws: no such object: $src" >&2
        exit 1
      }
      cp "$(to_path "$src")" "$dst"
    else
      mkdir -p "$(dirname "$(to_path "$dst")")"
      cp "$src" "$(to_path "$dst")"
    fi
    ;;
  s3api)
    [ "${2:-}" = list-objects-v2 ] || die "$@"
    shift 2
    bucket=""
    prefix=""
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --bucket) bucket="$2"; shift 2 ;;
        --prefix) prefix="$2"; shift 2 ;;
        --endpoint-url | --query | --output) shift 2 ;;
        *) die "s3api list-objects-v2 $1" ;;
      esac
    done
    [ -n "$bucket" ] || die "list-objects-v2 without --bucket"
    dir="$FAKE_R2_DIR/$bucket/$prefix"
    latest=""
    if [ -d "$dir" ]; then
      # Keys carry a UTC timestamp, so the last one by name is the newest.
      latest="$(find "$dir" -maxdepth 1 -type f -exec basename {} \; | sort | tail -n 1)"
    fi
    if [ -n "$latest" ]; then printf '%s%s\n' "$prefix" "$latest"; else echo None; fi
    ;;
  *)
    die "$@"
    ;;
esac
