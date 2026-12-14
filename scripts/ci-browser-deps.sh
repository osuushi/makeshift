#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  chromium|webkit) browsers=("$1") ;;
  electron) browsers=(chromium) ;;
  web) browsers=(chromium webkit) ;;
  *) echo 'Choose chromium, webkit, electron or web' >&2; exit 1 ;;
esac

# A stalled runner mirror must not consume the entire UI job's time budget.
# Playwright invokes apt through sudo, so configure apt rather than Node's env.
sudo tee /etc/apt/apt.conf.d/99makeshift-ci-network >/dev/null <<'APT'
Acquire::http::Timeout "30";
Acquire::https::Timeout "30";
Acquire::Retries "2";
APT

# Browser libraries and ffmpeg come from Ubuntu. An unrelated 403 from the
# hosted image's Microsoft feed otherwise aborts Playwright's apt-get update.
if [[ "${RUNNER_ENVIRONMENT:-}" == github-hosted && -f /etc/apt/sources.list.d/ubuntu.sources ]]; then
  sudo tee -a /etc/apt/apt.conf.d/99makeshift-ci-network >/dev/null <<'APT'
Dir::Etc::sourcelist "/etc/apt/sources.list.d/ubuntu.sources";
Dir::Etc::sourceparts "-";
APT
fi

# Regional runner mirrors can trickle bytes without hitting apt's idle timeout.
# Use HTTPS directly: HTTP retries can exhaust the bounded installation budget.
if [[ -f /etc/apt/apt-mirrors.txt ]]; then
  sudo sed -i -E 's#https?://(azure\.|[[:alnum:]-]+\.ec2\.)?archive\.ubuntu\.com/ubuntu#https://archive.ubuntu.com/ubuntu#g' /etc/apt/apt-mirrors.txt
fi

# Keep Playwright's platform-specific dependency list authoritative.
npx --no-install playwright install-deps "${browsers[@]}"
