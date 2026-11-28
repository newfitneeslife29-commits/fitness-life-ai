#!/usr/bin/env python3
"""Anuncio masajeador LED. Uso: python3 montaje-massager.py salida.mp4 voz.wav"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import base_montaje as m
B, XB, MED = m.BOLD, m.XB, m.MED
m.SCENES = [
    ("c0.mp4", 5.0, [
        ("My new favorite", B, 80, 1420, 0.2, 5.0, "big"),
        ("5 minutes of the day", B, 76, 1515, 0.5, 5.0, "big"),
    ]),
    ("c1.mp4", 5.0, [
        ("7 LED light colors", B, 80, 230, 0.2, 5.0, "big"),
        ("Gentle warmth + soft vibration", MED, 46, 335, 0.5, 5.0, "small"),
    ]),
    ("c2.mp4", 5.0, [
        ("Glide it after your cream", B, 70, 210, 0.2, 5.0, "big"),
        ("A spa moment at home", MED, 46, 305, 0.5, 5.0, "small"),
    ]),
    ("c3.mp4", 5.0, [
        ("The gift she'll", B, 80, 1480, 0.2, 5.0, "big"),
        ("actually use", B, 80, 1575, 0.4, 5.0, "big"),
    ]),
    ("c4.mp4", 5.0, [
        ("BUY 2, GET 1 FREE", XB, 44, 215, 0.1, 5.0, "pill"),
        ("1 massager  $39.83", B, 54, 305, 0.3, 5.0, "card"),
        ("3 massagers  $79.66", B, 64, 400, 0.5, 5.0, "hl"),
        ("Free shipping  ·  kavirostore.store", XB, 38, 505, 0.8, 5.0, "pill_accent"),
    ]),
]
m.main(*sys.argv[1:])
