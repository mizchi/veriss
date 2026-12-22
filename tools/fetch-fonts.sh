#!/bin/bash
# The fonts models/text/linux-widths.json was recorded with, for a machine that is not the Ubuntu runner (a Mac): the
# same packages as tools/ci/install-fonts.sh, at the versions the CI installs from Ubuntu 26.04 (resolute), fetched from
# the Ubuntu archive, checked against their SHA-256 and unpacked under .cache/fonts (or $VERISS_FONT_ROOT), where the
# text-width tests read them (models/text/width.mjs). Nothing is installed into the system, and the fonts stay outside
# the repository.
# Inter is 4.0, as in install-fonts.sh: the record was made with it, and resolute's 4.1 differs.
set -euo pipefail
cd "$(dirname "$0")/.."
root=${VERISS_FONT_ROOT:-.cache/fonts}
archive=${UBUNTU_ARCHIVE:-https://archive.ubuntu.com/ubuntu}
# <path in the archive> <sha256>
packages=(
  "pool/main/f/fonts-dejavu/fonts-dejavu-core_2.37-8build1_all.deb f4606b12eb41ddf7932d3a1ebc2019f9bbf90d0824943a2dc0c77a00f43019f2"
  "pool/main/f/fonts-dejavu/fonts-dejavu-mono_2.37-8build1_all.deb bf5ad873961972ea8f1299ef99c1854715e68d9aa798830fb78c5b222ddeb4b9"
  "pool/main/f/fonts-liberation/fonts-liberation_2.1.5-3build1_all.deb 47f156bc945cfc69cf2f2a0c19b8c82b67a685738d3846673462de6a73266e1b"
  "pool/universe/f/fonts-crosextra-caladea/fonts-crosextra-caladea_20200211-2_all.deb 1a85651d71331a0e07dafa5d54e9aa54b445c29ae0dacb8c7cd224b1b7baaf82"
  "pool/universe/f/fonts-crosextra-carlito/fonts-crosextra-carlito_20230309-2_all.deb c238087a909a4f1d1c5c1a5e1ed42ab9cb522f09ea2715e8deab6ee2751b9a01"
  "pool/main/f/fonts-freefont/fonts-freefont-ttf_20211204+svn4273-4build1_all.deb 54b125be2f498461de5fb7b03d5cd295de7734f2ca5c2506c04ccb6f0d055f23"
  "pool/universe/f/fonts-ipafont/fonts-ipafont-gothic_00303-23ubuntu1_all.deb 357e3b66847d7f906d50044e977077b81d6c5453c4a3beda06a1fd5621952cf7"
  "pool/universe/f/fonts-jetbrains-mono/fonts-jetbrains-mono_2.304+ds-6_all.deb 18eb7a9cc0f5e0f9a7143a325e4530733905edf7dd80671e4dc76aa511f7008d"
  "pool/universe/f/fonts-tlwg/fonts-tlwg-loma-otf_0.7.3-1build1_all.deb 8e9013154bba1d0d329556b8126af87aa88e87d6825a8e2762f388876bdf0920"
  "pool/universe/u/unifont/fonts-unifont_16.0.04-1build1_all.deb f27b9f858353bd331d0b79783316d4706ea6c7282c6b77c1f80736318f2afa51"
  "pool/universe/f/fonts-inter/fonts-inter_4.0+ds-1_all.deb d1ca9cc3e26c347bd31977d4693bf6c371ee6b81a711e092923c8160c02e88ce"
)
sha256() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
mkdir -p "$root"
for entry in "${packages[@]}"; do
  read -r path sum <<<"$entry"
  deb="$work/$(basename "$path")"
  curl -fsSL --connect-timeout 10 --max-time 300 -o "$deb" "$archive/$path"
  [ "$(sha256 "$deb")" = "$sum" ] || { echo "$path: SHA-256 differs from the pinned one" >&2; exit 1; }
  # A .deb is an ar archive whose data.tar.* holds the files; only the fonts are kept. (bsdtar reads ar: the Mac's ar is
  # a shim that needs Xcode.)
  # data.tar.zst is unpacked with Node's zstd (the Mac's tar runs a zstd program, which a Mac does not have).
  (cd "$work" && { if command -v bsdtar >/dev/null; then bsdtar -xf "$deb"; else ar x "$deb"; fi; } &&
    if [ -f data.tar.zst ]; then node -e 'const fs = require("node:fs"); fs.writeFileSync("data.tar", require("node:zlib").zstdDecompressSync(fs.readFileSync("data.tar.zst"))); fs.rmSync("data.tar.zst")'; fi &&
    tar -xf "$(ls data.tar*)" -C "$OLDPWD/$root" ./usr/share/fonts && rm -f data.tar* control.tar.* debian-binary)
  echo "$(basename "$path")"
done
echo "fonts under $root/usr/share/fonts"
