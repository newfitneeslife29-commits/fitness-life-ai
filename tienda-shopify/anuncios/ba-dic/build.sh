set -e
cd "$(dirname "$0")"
python3 montaje_ba.py
for f in kaviro-*.mp4; do
  ffmpeg -v error -y -i $f -c:v libx264 -preset medium -crf 22 -maxrate 7M -bufsize 14M -pix_fmt yuv420p -c:a copy -movflags +faststart tmp_$f && mv tmp_$f $f
  exiftool -overwrite_original -q -XMP-iptcExt:DigitalSourceType=http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia $f
done
rm -rf tmp; echo DONE
