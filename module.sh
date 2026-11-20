#!/usr/bin/env bash

# Manages mise config modules for this dotfiles repo.
#
# A "module" is a top-level directory in the repo that holds a mise.toml
# or mise.*.toml file. Activating a module symlinks its config files into
# ~/.config/mise/conf.d so mise loads them. Deactivating removes those
# symlinks.
#
# Usage: module.sh {activate|deactivate|activate_all|deactivate_all|status} [module]

set -euo pipefail

if [[ -z "${MISE_PROJECT_ROOT:-}" ]]; then
  echo "Error: MISE_PROJECT_ROOT is not set. Please run from the repository root." >&2
  exit 1
fi

# mise reads modular config from conf.d dir: https://mise.jdx.dev/configuration.html#conf-d
CONF_DIR="$HOME/.config/mise/conf.d"
mkdir -p "$CONF_DIR"

# Print a module's mise config files, one path per line: mise.toml plus any
# mise.*.toml files. Prints nothing when the module has none.
# $1: module directory name (relative to the repo root)
module_srcs() {
  local module="$1" f
  for f in "$MISE_PROJECT_ROOT/$module/mise.toml" "$MISE_PROJECT_ROOT/$module/mise."*.toml; do
    if [[ -f "$f" ]]; then
      printf '%s\n' "$f"
    fi
  done
}

# Print the name of every module in the repo, one per line. A directory
# counts as a module when it holds any mise config file, so detection
# always matches what activate links. Only immediate children of the repo
# root count; deeper directories are ignored.
modules() {
  local dir module
  for dir in "$MISE_PROJECT_ROOT"/*/; do
    module=$(basename "$dir")
    if [[ -n $(module_srcs "$module") ]]; then
      printf '%s\n' "$module"
    fi
  done
}

# Print the conf.d path where a module's config file gets linked. The
# "mise." prefix is replace with the module name, so ruby/mise.rails.toml
# links to conf.d/ruby.rails.toml.
# $1: module directory name
# $2: source config file path
dst_for() {
  local module="$1" base
  base=$(basename "$2")
  printf '%s' "$CONF_DIR/$module.${base#mise.}"
}

# Link a module's config files into conf.d with ln -sfn, which replaces any
# existing link or file at the destination. Exit with an error when the
# module name is missing or the module has no config files.
# $1: module directory name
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

# Activate every module in the repo.
activate_all() {
  local module mods=()
  mapfile -t mods < <(modules)
  for module in "${mods[@]}"; do
    activate "$module"
  done
}

# Deactivate a module by removing its conf.d symlinks. Refuse to touch a
# destination that exists but is not a symlink (exit with an error). Print
# "already inactive" when there was nothing to remove.
# $1: module directory name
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

# Deactivate every module whose conf.d symlink points into this repo.
# Leaves symlinks that point elsewhere alone.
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

# Print every module grouped by state:
#   Active   - all of its config files are correctly linked
#   Partial  - only some of its config files are linked
#   Inactive - none of its config files are linked
# A module counts only if its directory has any mise config file.
status() {
  local green=$'\033[32m' yellow=$'\033[33m' red=$'\033[31m' reset=$'\033[0m'
  local active=() partial=() inactive=()
  local module mods=() srcs=() src dst total linked

  mapfile -t mods < <(modules)
  for module in "${mods[@]}"; do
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

# Command dispatch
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
