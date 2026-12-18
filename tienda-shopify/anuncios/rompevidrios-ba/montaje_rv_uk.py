#!/usr/bin/env python3
"""Rompe vidrios UK (dic 18): mismos clips que BA, textos y voz en inglés (voz Alistair, Higgsfield).
Oferta real de la tienda: Buy 1 Get 1 Free — £28 (antes £24) (descuento automático BxGy, mercado Global), envío gratis.
Uso: python3 montaje_rv_uk.py [rv-uk-staklo | rv-uk-hook | rv-uk-1plus1]"""
import os, sys, copy, inspect
D = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, D)
import montaje_rv2 as m, reprecio
from montaje_rv import T
import importlib.util  # tarjeta original con "SHOP NOW" (montaje_rv la cambió a KUPI SADA)
_sp = importlib.util.spec_from_file_location("reprecio_en", reprecio.__file__); _r = importlib.util.module_from_spec(_sp); _sp.loader.exec_module(_r)
m.card_png = _r.card_png
m.VO = os.path.join(m.C, "vo_en.mp3"); m.VO2 = os.path.join(m.C, "vo_en_offer.mp3")
m.PH = [(0.0, 1.09), (1.64, 3.85), (4.34, 5.87), (6.39, 8.39), (8.86, 11.61), (0.0, 3.40)]
m.CARD = (("BUY 1 GET 1 FREE", "2 for the price of 1", "£28"), [("Buy 2, get 4 · family pack", "£56")], "g1")
_card = m.card
def card(k, dur):  # título de la tarjeta en inglés
    src = inspect.getsource(_card).replace('"BESPLATNA DOSTAVA"', '"FREE UK DELIVERY"')
    ns = dict(m.__dict__); exec(src, ns); return ns["card"](k, dur)
m.card = card

EN = {"Vrata se ne otvaraju?": "Door won't open?", "Jedan pritisak u ugao": "One press in the corner",
      "bočnog stakla": "of the side window", "...i staklo puca": "...and the glass shatters",
      "Za bočna stakla auta": "For car side windows", "Skriveni nož za pojas": "Hidden seat belt cutter",
      "Uvijek na dohvat ruke": "Always within reach", "Jedan pritisak...": "One press...",
      "Izađi kroz bočno staklo": "Get out through the side window", "1 + 1 GRATIS": "BUY 1 GET 1 FREE",
      "Platiš 1, dobiješ 2": "2 for the price of 1", "Jedan za tvoj auto": "One for your car",
      "Jedan za nekog": "One for someone", "koga voliš": "you love", "+ skriveni nož za pojas": "+ hidden seat belt cutter"}
SIZE = {"BUY 1 GET 1 FREE": 74, "...and the glass shatters": 64, "Hidden seat belt cutter": 64,
        "+ hidden seat belt cutter": 60, "One press in the corner": 64, "of the side window": 64}
def tr(cfg):
    c = copy.deepcopy(cfg)
    for i, (clip, ss, dur, nv, texts) in enumerate(c["segs"]):
        if texts:
            new = []
            for t in texts:
                t = list(t); t[0] = EN[t[0]]; t[2] = SIZE.get(t[0], t[2]); new.append(tuple(t))
            c["segs"][i] = (clip, ss, dur, nv, new)
    return c
m.VIDS = {"rv-uk-staklo": tr(m.VIDS["rv-staklo-puca"]), "rv-uk-hook": tr(m.VIDS["rv-hook-vrh"]),
          "rv-uk-1plus1": tr(m.VIDS["rv-1plus1-poklon"])}

def fotos():
    import montaje_rv as b
    src = (inspect.getsource(b.fotos).replace("FOTOS.items()", "FOTOS_UK.items()")
           .replace('"1 + 1 GRATIS · 55 KM"', '"Buy 1 Get 1 Free · £28"')
           .replace('"Platiš 1, dobiješ 2 · Besplatna dostava"', '"2 for the price of 1 · Free UK delivery"')
           .replace('"AKCIJA"', '"OFFER"').replace("kaviro-rv-foto-", "kaviro-rv-uk-foto-"))
    ns = dict(b.__dict__); ns["FOTOS_UK"] = {"shatter": ("g8", "One press. Glass shatters."), "gift": ("g7", "A gift for a new driver")}
    exec(src, ns); ns["fotos"]()

if __name__ == "__main__":
    for k in sys.argv[1:] or (list(m.VIDS) + ["fotos"]): fotos() if k == "fotos" else m.build(k)
