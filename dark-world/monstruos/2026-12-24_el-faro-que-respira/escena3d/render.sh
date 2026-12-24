#!/bin/bash
# render.sh PYTHON CARPETA [SALTO]: rinde las tomas una tras otra (Cycles ya usa todos los núcleos; en paralelo tarda el doble).
# Se puede cortar y repetir. Con SALTO 2 hace un cuadro de cada dos, para ver antes el resultado o interpolar los demás.
aqui=$(cd "$(dirname "$0")" && pwd)
for n in 1 2 3 4 5 6 7; do
  "$1" -W ignore "$aqui"/escenas.py "$2" $n --muestras 8 --salto "${3:-1}" 2>&1 | grep --line-buffered -E "Error|line |cuadro"
done
