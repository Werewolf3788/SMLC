#!/bin/sh
# Rebuilds the two download zips from the files in the repo, so they never go stale.
# Run from the repo root after changing gas-screen.html, smlc-stations.js or wordpress/smlc-connect/.
set -e
cd "$(dirname "$0")/.."
rm -f downloads/smlc-gas-screen.zip wordpress/smlc-connect.zip
zip -X -j -q downloads/smlc-gas-screen.zip gas-screen.html smlc-stations.js downloads/README-gas-screen.txt
(cd wordpress && zip -X -r -q smlc-connect.zip smlc-connect)
echo "Built downloads/smlc-gas-screen.zip and wordpress/smlc-connect.zip"
