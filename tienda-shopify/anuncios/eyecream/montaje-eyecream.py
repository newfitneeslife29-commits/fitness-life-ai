#!/usr/bin/env python3
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import base_montaje as m
B, XB, MED = m.BOLD, m.XB, m.MED
m.SCENES = [
    ("c0.mp4", 4.6, [
        ("My 1-minute", B, 84, 1420, 0.2, 4.6, "big"),
        ("morning eye ritual", B, 80, 1515, 0.4, 4.6, "big"),
    ]),
    ("c1.mp4", 4.6, [
        ("Cooling metal roller", B, 78, 140, 0.2, 4.6, "big"),
        ("built right into the tube", MED, 46, 240, 0.5, 4.6, "small"),
    ]),
    ("c2.mp4", 4.6, [
        ("Glide under your eyes", B, 76, 95, 0.2, 4.6, "big"),
        ("Hydrating · refreshing · no mess", MED, 44, 190, 0.5, 4.6, "small"),
    ]),
    ("c3.mp4", 4.6, [
        ("Eyes that look", B, 84, 1440, 0.2, 4.6, "big"),
        ("more rested", B, 84, 1535, 0.4, 4.6, "big"),
    ]),
    ("c4.mp4", 5.0, [
        ("BUY 1, GET 1 FREE", XB, 46, 215, 0.1, 5.0, "pill"),
        ("2 eye creams  $34.83", B, 64, 305, 0.3, 5.0, "hl"),
        ("Buy 2, Get 2 FREE  ·  4 for $64.83", B, 44, 405, 0.6, 5.0, "card"),
        ("Free shipping  ·  kavirostore.store", XB, 38, 500, 0.9, 5.0, "pill_accent"),
    ]),
]
m.main(*sys.argv[1:])
