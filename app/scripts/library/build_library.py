#!/usr/bin/env python3
"""Builds the extended exercise library (src/data/library/source.json).

Sources:
  * Free Exercise DB (public domain, Unlicense): names, muscles, equipment,
    steps and two photos per exercise.  https://github.com/yuhonas/free-exercise-db
  * ExerciseDB v1 (free API): a small 180x180 animation, when an exercise of the
    same name and equipment exists there.  https://oss.exercisedb.dev

Usage:  python3 scripts/library/build_library.py <free-exercise-db exercises.json> <exercisedb all.json>
(exercisedb all.json = every item of GET /api/v1/exercises, paged with ?after=).
The Spanish text comes from scripts/library/translate.mjs (es.json).
"""
import difflib, json, re, sys
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
FEDB_SHA = '1932bd844ae839ec2d9bcdc95be43f49636ee0d4'

MUSCLE = {
    'chest': 'pecho', 'lats': 'espalda', 'middle back': 'espalda', 'lower back': 'espalda', 'traps': 'espalda',
    'shoulders': 'hombros', 'neck': 'hombros', 'biceps': 'biceps', 'forearms': 'biceps', 'triceps': 'triceps',
    'quadriceps': 'cuadriceps', 'adductors': 'cuadriceps', 'abductors': 'gluteos', 'hamstrings': 'isquios',
    'glutes': 'gluteos', 'calves': 'gemelos', 'abdominals': 'core',
}
EQUIPMENT = {
    'barbell': 'barra', 'e-z curl bar': 'barra', 'dumbbell': 'mancuernas', 'machine': 'maquina', 'cable': 'polea',
    'body only': 'peso corporal', None: 'peso corporal', 'kettlebells': 'kettlebell',
    'bands': 'otro', 'medicine ball': 'otro', 'exercise ball': 'otro', 'foam roll': 'otro', 'other': 'otro',
}
EDB_EQUIPMENT = {
    'barbell': 'barra', 'EZ bar': 'barra', 'olympic barbell': 'barra', 'trap bar': 'barra', 'dumbbell': 'mancuernas',
    'leverage machine': 'maquina', 'smith machine': 'maquina', 'sled machine': 'maquina', 'cable': 'polea', 'rope': 'polea',
    'kettlebell': 'kettlebell', 'bodyweight': 'peso corporal', 'assisted': 'peso corporal', 'weighted': 'peso corporal',
}
CATEGORIES = {'strength', 'powerlifting', 'olympic weightlifting', 'plyometrics', 'stretching'}

SYN = {'dumbbells': 'dumbbell', 'presses': 'press', 'curls': 'curl', 'raises': 'raise', 'rows': 'row', 'pullup': 'pull up',
       'pushup': 'push up', 'chinup': 'chin up', 'situp': 'sit up', 'flyes': 'fly', 'flys': 'fly', 'flye': 'fly',
       'extensions': 'extension', 'squats': 'squat', 'lunges': 'lunge', 'crunches': 'crunch', 'dips': 'dip',
       'shrugs': 'shrug', 'kickbacks': 'kickback', 'leverage': 'lever', 'machine': 'lever'}
STOP = {'with', 'the', 'a', 'on', 'to', 'and', 'of'}


def words(name):
    s = re.sub(r'[^a-z0-9 ]', ' ', name.lower().replace('-', ' ').replace('/', ' '))
    out = []
    for w in s.split():
        if w in STOP:
            continue
        out += SYN.get(w, w).split()
    return out


def score(a, b):
    A, B = set(a), set(b)
    if not A or not B:
        return 0.0
    return 0.6 * len(A & B) / len(A | B) + 0.4 * difflib.SequenceMatcher(None, ' '.join(a), ' '.join(b)).ratio()


def best_gif(name, equipment, edb):
    """The ExerciseDB animation of the same exercise, only when sure: a wrong
    animation is worse than none."""
    a = words(name)
    best, top = None, 0.0
    for e, b in edb:
        eq = {EDB_EQUIPMENT.get(x, 'otro') for x in e['equipments']}
        if equipment not in eq:
            continue
        s = score(a, b)
        # Every word of our name must be there (no "squat" -> "jump squat").
        if s > top and set(a) <= set(b) | {'barbell', 'dumbbell', 'cable', 'lever', 'standing', 'seated'}:
            best, top = e, s
    return best['exerciseId'] if best and top >= 0.8 else None


def curated():
    """The app's own exercises (id, English name, equipment)."""
    src = (APP / 'src/data/exercises.ts').read_text()
    q = r"""(['"])((?:\\.|(?!\1).)*)\1"""
    pat = re.compile(r'x\(\s*' + q + r',\s*' + q + r',\s*' + q + r',\s*' + q + r',\s*' + q + r',\s*' + q)
    return [(m.group(2), m.group(6), m.group(12)) for m in pat.finditer(src)]


def main(fedb_path, edb_path):
    fedb = json.load(open(fedb_path))
    edb = [(e, words(e['name'])) for e in json.load(open(edb_path))]
    ours = curated()
    our_words = [words(en) for _, en, _ in ours]

    gifs = {}
    for (cid, en, eq) in ours:
        g = best_gif(en, eq, edb)
        if g:
            gifs[cid] = g

    out, skipped = [], 0
    for x in fedb:
        if x['category'] not in CATEGORIES or x['level'] == 'expert' or len(x['images']) < 2:
            continue
        if not x['primaryMuscles'] or x['primaryMuscles'][0] not in MUSCLE:
            continue
        w = words(x['name'])
        if any(score(w, o) >= 0.85 for o in our_words):
            skipped += 1  # the app already has it
            continue
        equipment = EQUIPMENT.get(x['equipment'], 'otro')
        muscle = MUSCLE[x['primaryMuscles'][0]]
        secondary = sorted({MUSCLE[m] for m in x['secondaryMuscles'] if m in MUSCLE} - {muscle})
        out.append({
            'id': 'lib-' + re.sub(r'[^a-z0-9]+', '-', x['id'].lower()).strip('-'),
            'src': x['id'],
            'name': x['name'].strip(),
            'muscle': muscle,
            'secondary': secondary,
            'equipment': equipment,
            'category': x['category'],
            'level': x['level'],
            'images': x['images'],
            'gif': best_gif(x['name'], equipment, edb),
            'steps': [s.strip() for s in x['instructions'] if s.strip()],
        })
    out.sort(key=lambda e: e['id'])
    lib = APP / 'src/data/library'
    lib.mkdir(exist_ok=True)
    (lib / 'source.json').write_text(json.dumps({'fedbSha': FEDB_SHA, 'exercises': out}, ensure_ascii=False, indent=1) + '\n')
    (lib / 'gifs.json').write_text(json.dumps(dict(sorted(gifs.items())), indent=1) + '\n')
    print(f'{len(out)} exercises ({sum(1 for e in out if e["gif"])} with animation), {skipped} already in the app; '
          f'{len(gifs)} of the app\'s {len(ours)} exercises got an animation')


if __name__ == '__main__':
    main(*sys.argv[1:3])
