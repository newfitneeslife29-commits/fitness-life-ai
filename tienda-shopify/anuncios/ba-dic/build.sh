set -e
cd "$(dirname "$0")"
python3 montaje_ba.py
ffmpeg -v error -y -i ../ring/kaviro_ring_ad1.mp4 -vf "drawtext=fontfile=/usr/share/fonts/opentype/inter/Inter-Black.otf:text='112 KM':fontsize=110:fontcolor=0x0B1220:box=1:boxcolor=white:boxborderw=28:x=(w-text_w)/2:y=680:enable='gte(t,19.6)'" -c:v libx264 -crf 19 -preset medium -c:a copy -movflags +faststart kaviro-anillo-dia-completo.mp4
for f in kaviro-retinol-antes-ahora kaviro-retinol-manana-noche kaviro-retinol-voz kaviro-anillo-antes-ahora; do
  ffmpeg -v error -y -i $f.mp4 -c:v libx264 -preset medium -crf 22 -maxrate 7M -bufsize 14M -pix_fmt yuv420p -c:a copy -movflags +faststart tmp_$f.mp4 && mv tmp_$f.mp4 $f.mp4
done
for f in kaviro-*.mp4; do exiftool -overwrite_original -q -XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia $f; done
rm -rf tmp; echo DONE
