#!/bin/bash
# unir.sh CUADROS SALIDA TOMA...: une los cuadros a 24 fps en 1080x1920. Si faltan los impares, los interpola.
c=$1; s=$2; shift 2; mkdir -p "$s"
for n in "$@"; do
  t=$(mktemp -d); m=(); i=0
  [ -f "$c/${n}_0001.png" ] && [ -f "$c/${n}_0061.png" ] && paso=1 || paso=2
  for f in "$c/${n}"_*.png; do
    k=$((10#$(basename "$f" .png | cut -d_ -f2)))
    [ $((k % paso)) = 0 ] && ln -s "$(realpath "$f")" "$t/$(printf %04d $i).png" && i=$((i + 1))
  done
  [ $paso = 2 ] && m="minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,"
  ffmpeg -v error -y -framerate $((24 / paso)) -i "$t/%04d.png" -vf "${m}scale=1080:1920:flags=lanczos,unsharp=5:5:.5,format=yuv420p" \
    -c:v libx264 -crf 12 -preset fast "$s/$(printf %02d "$n").mp4"
  rm -rf "$t"; echo "toma $n: $i cuadros, paso $paso"
done
