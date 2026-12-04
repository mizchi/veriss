#!/bin/bash
# The fonts models/text/linux-widths.json was recorded with (its "fonts" table), on an Ubuntu runner: the text-width tests
# read them from /usr/share/fonts, and the e2e compares the browsers' text against the record.
# Inter is pinned to 4.0 (Ubuntu 24.04's package), the version the record was made with: Ubuntu 26.04 ships 4.1, whose
# advances differ (a 16px "Pricing" is 0.09px narrower), and Playwright's WebKit does not run on 24.04.
set -euo pipefail
# On a runner as a user with sudo; in the Playwright container (e2e, eval) as root, where there is no sudo.
sudo=$(command -v sudo || true)
# curl and fontconfig are on the runner, not in the container.
packages=(curl ca-certificates fontconfig fonts-crosextra-caladea fonts-crosextra-carlito fonts-jetbrains-mono
  fonts-dejavu-core fonts-liberation fonts-freefont-ttf fonts-ipafont-gothic fonts-tlwg-loma-otf fonts-unifont fonts-opensymbol)
apt_install() { $sudo apt-get update -q && $sudo apt-get install -y -q --no-install-recommends "${packages[@]}"; }
# The runner's apt mirror (azure.archive.ubuntu.com) is sometimes unreachable or serves a suite without its Release file.
# apt-get update only warns when it cannot reach a mirror (then install finds no candidate), and the packages
# themselves may fail to download: so update and install together, and on failure retry both with the main archive,
# and with another mirror after that.
use_mirror() {
  for f in /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
    if [ -f "$f" ]; then $sudo sed -i -E "s#https?://[^ /]*(archive|security)\.ubuntu\.com/ubuntu/?|https?://ftp\.jaist\.ac\.jp/pub/Linux/ubuntu/?#$1#g" "$f"; fi
  done
}
installed=
if apt_install; then installed=1; else
  for mirror in http://archive.ubuntu.com/ubuntu/ http://ftp.jaist.ac.jp/pub/Linux/ubuntu/; do
    echo "apt failed; retrying with $mirror" >&2
    use_mirror "$mirror"
    if apt_install; then installed=1; break; fi
  done
fi
[ -n "$installed" ] || { echo "apt failed on every mirror" >&2; exit 1; }
deb=$(mktemp -d)/fonts-inter.deb
inter_path=pool/universe/f/fonts-inter/fonts-inter_4.0+ds-1_all.deb
fetch_inter() {
  curl -fsSL --connect-timeout 10 --max-time 60 -o "$deb" "$1/$inter_path"
}
fetch_inter https://archive.ubuntu.com/ubuntu || fetch_inter https://ftp.jaist.ac.jp/pub/Linux/ubuntu
echo "d1ca9cc3e26c347bd31977d4693bf6c371ee6b81a711e092923c8160c02e88ce  $deb" | sha256sum -c -
$sudo dpkg -i "$deb"
# Firefox and WebKit ask fontconfig for the generic families; the recording machine resolved sans-serif and system-ui to Inter.
$sudo cp "$(dirname "$0")/fonts.conf" /etc/fonts/local.conf
fc-cache -f >/dev/null
for f in sans-serif system-ui serif monospace; do echo "$f: $(fc-match "$f")"; done
dpkg -s fonts-inter | grep '^Version'
