#!/usr/bin/env bash
# Prueba de punta a punta con material sintético (no gasta créditos ni usa la red).
set -euo pipefail
aqui=$(cd "$(dirname "$0")" && pwd)
export DARK_WORLD_DIR=$(mktemp -d)
trap 'rm -rf "$DARK_WORLD_DIR"' EXIT
st() { python3 "$aqui/studio.py" "$@"; }
st revisar
P=$(st nuevo --titulo "Prueba del océano" --categoria dark-ocean)
if st montar "$P" 2>/dev/null; then echo "montó sin clips"; exit 1; fi
ffmpeg -v error -f lavfi -i "gradients=s=1080x1920:c0=0x102030:c1=0x90a0b0:n=2:d=1,noise=alls=30" -frames:v 1 "$DARK_WORLD_DIR/i.png"
ffmpeg -v error -f lavfi -i testsrc2=s=1280x720:r=30:d=6 -f lavfi -i sine=220:d=6 -shortest "$DARK_WORLD_DIR/v.mp4"
python3 - "$P/proyecto.json" <<'PY'
import json, sys
p = json.load(open(sys.argv[1]))
p["escenas"][2].update(usa="01", zoom=1.5, desde=2)
json.dump(p, open(sys.argv[1], "w"))
PY
for e in 01 06; do st traer "$P" $e "$DARK_WORLD_DIR/v.mp4" --herramienta prueba; done
for e in 02 04 05 07; do st traer "$P" $e "$DARK_WORLD_DIR/i.png" --herramienta prueba; done
python3 - "$P/proyecto.json" <<'PY'
import json, sys
p = json.load(open(sys.argv[1]))
e = p["escenas"]
for x, a in zip(e[1:5], ("lluvia", "nieve", "ceniza", "niebla")):
    x["atmosfera"] = a
e[2].update(audio_clip=-20, velocidad=1.3)
e[3].update(relampagos=[.5], sfx=[{"tipo": "trueno", "en": .5}], entrada="flash")
json.dump(p, open(sys.argv[1], "w"))
PY
st validar "$P"
st montar "$P" ${1:---borrador}
st control "$P"
if st publicar "$P" 2>/dev/null; then echo "publicó material de prueba"; exit 1; fi
[ -n "${COPIA:-}" ] && cp -r "$P" "$COPIA"
echo "PRUEBA SUPERADA"
