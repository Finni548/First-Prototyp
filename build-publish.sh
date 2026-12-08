#!/bin/bash
# Baut den Ordner "publish/" neu aus den aktuellen Projektdateien.
# Aufruf im Terminal (im Projektordner):   bash build-publish.sh
# Schriften (publish/fonts), README.md und preview.png in publish/ bleiben erhalten.
set -e
cd "$(dirname "$0")"
OUT="publish"
mkdir -p "$OUT/css" "$OUT/js/vendor" "$OUT/fonts"

# Stylesheet, Skripte und die lokale Three.js-Kopie
cp -f css/style.css "$OUT/css/style.css"
cp -f js/*.js "$OUT/js/"
cp -f js/vendor/three.min.js "$OUT/js/vendor/three.min.js"

# index.html: Google Fonts durch lokale Schrift ersetzen, Pfade mit ./ (relativ),
# nicht benötigtes Bild-Skript (img/berg-cutout.js) weglassen
perl -0pe '
  s#[ \t]*<link rel="preconnect" href="https://fonts\.g[^"]*"[^>]*>\n##g;
  s#<link href="https://fonts\.googleapis\.com[^>]*>#<link rel="icon" href="data:,">\n  <link rel="stylesheet" href="./fonts/fonts.css">#;
  s#[ \t]*<script src="img/berg-cutout\.js"></script>\n##;
  s#(src|href)="(css|js|fonts)/#$1="./$2/#g;
' index.html > "$OUT/index.html"

# Kontrolle: keine externen Ladeadressen und keine absoluten Pfade mehr
if grep -nE '(src|href)="(https?:)?//|(src|href)="/' "$OUT/index.html"; then
  echo "ACHTUNG: externe oder absolute Pfade in $OUT/index.html (siehe oben)"; exit 1
fi
echo "Fertig: $OUT/ ist aktuell."
