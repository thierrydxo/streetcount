#!/bin/sh
# Build StreetCount.html: one self-contained file (styles, Leaflet, street map and app inlined).
# The folder itself (index.html + its files) is what gets published as a multi-file page.
# To refresh the street map: download OSM data (see tools/make-streets.pl), then
#   perl tools/make-streets.pl raw.json > streets.json
cd "$(dirname "$0")"
out=StreetCount.html
{
  sed -n '1,/vendor\/leaflet.min.css/p' index.html | sed '$d'
  printf '<style>\n'; cat vendor/leaflet.min.css; printf '\n</style>\n<style>\n'; cat styles.css; printf '</style>\n'
  sed -n '/<\/head>/,/<div id="toast"/p' index.html; printf '</div>\n'
  printf '<script>\n'; cat vendor/leaflet.min.js; printf '\n</script>\n'
  printf '<script>window.STREETS='; cat streets.json; printf ';</script>\n'
  for f in data.js icons.js app.js; do printf '<script>\n'; cat "$f"; printf '</script>\n'; done
  printf '</body>\n</html>\n'
} > "$out"
echo "built $out ($(wc -c < "$out") bytes)"
