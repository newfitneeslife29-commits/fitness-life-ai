#!/bin/bash
# render.sh PYTHON CARPETA: rinde todas las tomas por trozos, cuatro a la vez. Se puede cortar y repetir.
aqui=$(cd "$(dirname "$0")" && pwd)
for t in 1:72 2:72 3:86 4:84 5:70 6:108 7:142; do
  n=${t%:*}; fin=${t#*:}
  for ((a = 0; a < fin; a += 36)); do echo "$n $a $((a + 36 < fin ? a + 36 : fin))"; done
done | xargs -P4 -L1 bash -c 'OMP_NUM_THREADS=1 "$0" -W ignore "$1"/escenas.py "$2" $3 --muestras 11 --de $4 --a $5 2>&1 | grep -E "Error|line |cuadro"' "$1" "$aqui" "$2"
