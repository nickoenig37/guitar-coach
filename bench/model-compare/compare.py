"""Basic Pitch against our small note model: same strums, same decision rule on top, fitted on players 0-3, tested on 4-5.

usage: python compare.py <folder with dump.ts output> <basic pitch nmp.onnx>    needs: numpy, scikit-learn, onnxruntime
"""
import json, sys, time, warnings
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import roc_auc_score

warnings.filterwarnings('ignore')
d, onnx = sys.argv[1], sys.argv[2]
meta = json.load(open(d + '/meta.json'))
audio = np.memmap(d + '/bp-in.f32', dtype=np.float32, mode='r').reshape(len(meta), 43844)
try:
    bp = np.load(d + '/bp-out.npy')
except FileNotFoundError:
    import onnxruntime as ort
    s = ort.InferenceSession(onnx, providers=['CPUExecutionProvider'])
    bp = np.zeros((len(meta), 3, 88), np.float32)
    t0 = time.time()
    for i in range(0, len(meta), 8):
        note, onset = s.run(['StatefulPartitionedCall:1', 'StatefulPartitionedCall:2'], {s.get_inputs()[0].name: audio[i:i + 8, :, None]})
        for j in range(len(note)):
            n = max(6, int((meta[i + j]['len'] - 0.08) * 86.1))  # frames from just after the strum to now
            bp[i + j] = note[j, -n:].mean(0), note[j, -n:].max(0), onset[j, -n - 10:].max(0)
    print('Basic Pitch ran in', round(time.time() - t0), 's')
    np.save(d + '/bp-out.npy', bp)

SHAPES = {'Em': [4, 7, 11], 'Am': [9, 0, 4], 'C': [0, 4, 7], 'G': [7, 11, 2], 'D': [2, 6, 9], 'E': [4, 8, 11], 'A': [9, 1, 4], 'Dm': [2, 5, 9], 'E7': [4, 8, 11, 2], 'A7': [9, 1, 4, 7],
          'D7': [2, 6, 9, 0], 'G7': [7, 11, 2, 5], 'C7': [0, 4, 7, 10], 'B7': [11, 3, 6, 9], 'Em7': [4, 7, 11, 2], 'Cadd9': [0, 4, 7, 2], 'Cmaj7': [0, 4, 7, 11], 'Am7': [9, 0, 4, 7], 'Dsus4': [2, 7, 9],
          'Dsus2': [2, 4, 9], 'Asus2': [9, 11, 4], 'Bm7': [11, 2, 6, 9], 'Fmaj7': [5, 9, 0, 4], 'F': [5, 9, 0], 'F#m': [6, 9, 1], 'Bm': [11, 2, 6]}


def feats(pcs, target):
    t = set(SHAPES[target]); inn = np.sort(pcs[list(t)]); out = np.sort(pcs[[c for c in range(12) if c not in t]])[::-1]
    lg = np.log(np.clip(pcs, .003, .997)); ln = np.log(1 - np.clip(pcs, .003, .997))
    ll = lambda q: sum(lg[c] if c in q else ln[c] for c in range(12))
    mine = ll(t); riv = max(ll(set(v)) for k, v in SHAPES.items() if not (set(v) >= t or set(v) <= t))
    return [inn[0], inn[1], inn.mean(), out[0], out[1], out[2], mine, mine - riv]


def pcs_of(name, i):
    if name == 'ours': v = np.array(meta[i]['p']); lo = 38
    else: v = bp[i][{'bp-mean': 0, 'bp-max': 1, 'bp-onset': 2}[name]][17:59]; lo = 38
    k = meta[i]['capo']; r = np.zeros(12)
    for j, x in enumerate(v): r[(j + lo - k) % 12] = max(r[(j + lo - k) % 12], x)
    return r


TG = ['Em', 'Am', 'C', 'G', 'D', 'E', 'A', 'Dm', 'F']
for i, m in enumerate(meta):
    m['targets'] = [t for t in m['targets'] if t['name'] in SHAPES]
# note level first: can it tell which notes are sounding?
for kd in ['strum', 'mixed']:
  sel = [i for i, m in enumerate(meta) if m['split'] == 'test' and m['kind'] == kd]
  Y = np.array([[int(38 + j in meta[i]['notes']) for j in range(42)] for i in sel])
  for n in ['ours', 'bp-mean', 'bp-max', 'bp-onset']:
    P = np.array([meta[i]['p'] if n == 'ours' else bp[i][{'bp-mean': 0, 'bp-max': 1, 'bp-onset': 2}[n]][17:59] for i in sel])
    print(f'{n:9s} per-note AUC on held-out {kd} {roc_auc_score(Y.ravel(), P.ravel()):.4f}')
for n in ['ours', 'bp-mean', 'bp-max', 'ours+bp']:
    parts = ['ours', 'bp-mean'] if n == 'ours+bp' else [n]
    X, y, info = [], [], []
    for i, m in enumerate(meta):
        q = [pcs_of(p, i) for p in parts]
        for t in m['targets'] if m['kind'] in ('strum', 'mixed') else [{'name': a, 'expect': False, 'near': False} for a in TG[i % 3::3]]:
            X.append(sum((feats(a, t['name']) for a in q), [])); y.append(t['expect']); info.append((m['split'], m['cond'], m['kind'], t['near'], i))
    X, y = np.array(X), np.array(y); tr = np.array([a[0] == 'train' for a in info])
    w = np.where(y, 1.0, np.where([a[3] for a in info], 1.0, .3))
    lr = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=500)).fit(X[tr], y[tr], logisticregression__sample_weight=w[tr])
    s = lr.decision_function(X)
    near = np.array([a[3] for a in info])
    thr = np.quantile(s[tr & ~y & near], .97)  # allow 3% of near-miss chords on the training players
    line = f'{n:8s} '
    for c in ['clean', 'hard']:
        kind = np.array([a[2] for a in info]); te0 = np.array([a[0] == 'test' and a[1] == c for a in info]); te = te0 & (kind != 'mixed'); mx = te0 & (kind == 'mixed')
        line += f'| {c}: right {100 * (s[te & y] > thr).mean():5.1f}%  near-wrong {100 * (s[te & ~y & near] > thr).mean():4.1f}%  far-wrong {100 * (s[te & ~y & ~near & (kind == "strum")] > thr).mean():5.2f}%  single {100 * (s[te & (kind == "single")] > thr).mean():4.1f}%  voice {100 * (s[te & (kind == "voice")] > thr).mean():4.1f}% AUC(near) {roc_auc_score(y[te & (y | near)], s[te & (y | near)]):.4f} || other guitars: right {100 * (s[mx & y] > thr).mean():5.1f}% near-wrong {100 * (s[mx & ~y & near] > thr).mean():4.1f}%'
    print(line)
