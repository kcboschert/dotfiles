#!/usr/bin/env bash

set -euo pipefail

if [[ -z "${MISE_PROJECT_ROOT:-}" ]]; then
  echo "Error: MISE_PROJECT_ROOT is not set. Please run from the repository root." >&2
  exit 1
fi

CONF_DIR="$HOME/.config/mise/conf.d"
mkdir -p "$CONF_DIR"

module_srcs() {
  local module="$1" f
  for f in "$MISE_PROJECT_ROOT/$module/mise.toml" "$MISE_PROJECT_ROOT/$module/mise."*.toml; do
    if [[ -f "$f" ]]; then
      printf '%s\n' "$f"
    fi
  done
}

dst_for() {
  local module="$1" base
  base=$(basename "$2")
  printf '%s' "$CONF_DIR/$module.${base#mise.}"
}

activate() {
  local module="$1"
  if [[ -z "${module:-}" ]]; then
    echo "Error: Module name required for activate." >&2
    exit 1
  fi

  local srcs=() src dst
  mapfile -t srcs < <(module_srcs "$module")
  if [[ ${#srcs[@]} -eq 0 ]]; then
    echo "error: no mise.toml or mise.*.toml in $MISE_PROJECT_ROOT/$module" >&2
    exit 1
  fi

  for src in "${srcs[@]}"; do
    dst=$(dst_for "$module" "$src")
    ln -sfn "$src" "$dst"
    echo "activated: $src -> $dst"
  done
}

deactivate() {
  local module="$1"
  if [[ -z "${module:-}" ]]; then
    echo "Error: Module name required for deactivate." >&2
    exit 1
  fi

  local srcs=() src dst removed=0
  mapfile -t srcs < <(module_srcs "$module")

  for src in "${srcs[@]}"; do
    dst=$(dst_for "$module" "$src")
    if [[ -L "$dst" ]]; then
      rm "$dst"
      echo "Deactivated ${module}: removed ${dst}"
      removed=$((removed + 1))
    elif [[ -e "$dst" ]]; then
      echo "Cannot deactivate ${module}: ${dst} exists but is not a symlink" >&2
      exit 1
    fi
  done

  if [[ $removed -eq 0 ]]; then
    echo "${module} already inactive"
  fi
}

deactivate_all() {
  local dst target module
  for dst in "$CONF_DIR"/*.toml; do
    [[ -L "$dst" ]] || continue
    target=$(readlink "$dst")
    case "$target" in
    "$MISE_PROJECT_ROOT"/*)
      module=${target#"$MISE_PROJECT_ROOT"/}
      module=${module%%/*}
      deactivate "$module"
      ;;
    esac
  done
}

status() {
  local green=$'\033[32m' yellow=$'\033[33m' red=$'\033[31m' reset=$'\033[0m'
  local active=() partial=() inactive=()
  local dir module srcs=() src dst total linked

  for dir in "$MISE_PROJECT_ROOT"/*/; do
    [[ -f "${dir}mise.toml" ]] || continue
    module=$(basename "$dir")

    mapfile -t srcs < <(module_srcs "$module")
    total=${#srcs[@]}
    linked=0
    for src in "${srcs[@]}"; do
      dst=$(dst_for "$module" "$src")
      if [[ -L "$dst" && $(readlink "$dst") == "$src" ]]; then
        linked=$((linked + 1))
      fi
    done

    if [[ $linked -eq $total ]]; then
      active+=("$module")
    elif [[ $linked -gt 0 ]]; then
      partial+=("$module")
    else
      inactive+=("$module")
    fi
  done

  printf '\n%sActive:%s\n' "$green" "$reset"
  if [[ ${#active[@]} -gt 0 ]]; then
    printf '  %s\n' "${active[@]}"
  fi
  if [[ ${#partial[@]} -gt 0 ]]; then
    printf '\n%sPartially linked:%s\n' "$yellow" "$reset"
    printf '  %s\n' "${partial[@]}"
  fi
  printf '\n%sInactive:%s\n' "$red" "$reset"
  if [[ ${#inactive[@]} -gt 0 ]]; then
    printf '  %s\n' "${inactive[@]}"
  fi
}

case "${1:-}" in
activate_all)
  activate_all
  mise bootstrap
  ;;
activate)
  activate "${2:-}"
  mise bootstrap
  ;;
deactivate)
  deactivate "${2:-}"
  ;;
deactivate_all)
  deactivate_all
  ;;
status)
  status
  ;;
*)
  echo "Usage: $0 {activate|deactivate|activate_all|deactivate_all|status} [module]"
  exit 1
  ;;
esac
