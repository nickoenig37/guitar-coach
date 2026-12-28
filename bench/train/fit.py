"""Fits the small note model (one shared network looks at each candidate note) and writes src/audio/noteWeights.ts.

usage: python fit.py <folder with dump.ts output> <repo root>     needs: numpy, scikit-learn
"""
import sys, json
import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import roc_auc_score, average_precision_score

d, repo = sys.argv[1], sys.argv[2]
F = int(sys.argv[3]) if len(sys.argv) > 3 else 111
HID = (24, 12)


def load(split):
    y = np.fromfile(f'{d}/{split}-y.i8', dtype=np.int8)
    x = np.fromfile(f'{d}/{split}-x.f32', dtype=np.float32).reshape(len(y), F)
    s = np.repeat(np.fromfile(f'{d}/{split}-src.i8', dtype=np.int8), len(y) // len(np.fromfile(f'{d}/{split}-src.i8', dtype=np.int8)))
    return x, y, s


x, y, s = load('train')
rs = np.random.default_rng(1)
# every sounding note, and a share of the (far more common) silent ones, leaning towards the confusable ones:
# those with something at their own frequency
own = x[:, 2 * 5 * 2 + 4]  # raw level at the note's own pitch
keep = (y == 1) | ((y == 0) & (rs.random(len(y)) < np.where(own > 0.35, 1.0, 0.25)))
xt, yt, pt = x[keep], y[keep], np.where((y[keep] == 0) & (own[keep] <= 0.35), 0.25, 1.0)
print('training on', len(yt), 'notes, sounding', (yt == 1).mean())
m = MLPClassifier(HID, alpha=1e-3, batch_size=1024, learning_rate_init=2e-3, max_iter=1, warm_start=True, random_state=3)
xv, yv, sv = load('test')
best = (0, None)
import warnings; warnings.filterwarnings('ignore')
for ep in range(24):
    if ep == 12: m.learning_rate_init = 7e-4
    if ep == 19: m.learning_rate_init = 2e-4
    m.fit(xt, yt)
    if ep % 6 == 5 or ep == 23:
        p = m.predict_proba(xv)[:, 1]
        ok = yv >= 0
        print(ep, 'held-out AUC', *[f'{n}:{roc_auc_score(yv[ok & (sv == k)], p[ok & (sv == k)]):.4f}/AP {average_precision_score(yv[ok & (sv == k)], p[ok & (sv == k)]):.4f}' for k, n in enumerate(['strums', 'picking', 'mixed'])], 'voice p99', f'{np.quantile(p[sv == 3], .99):.3f}', flush=True)

out = {'w': [np.round(c, 4).tolist() for c in m.coefs_], 'b': [np.round(c, 4).tolist() for c in m.intercepts_]}
flat = np.concatenate([np.concatenate([w.T.ravel(), b]) for w, b in zip(m.coefs_, m.intercepts_)])
json.dump({'layers': [F, *HID, 1], 'v': [round(float(v), 3) for v in flat]}, open(f'{d}/weights.json', 'w'))
print('parameters', len(flat))
with open(f'{repo}/src/audio/noteWeights.ts', 'w') as f:
    f.write('// Made by bench/train/fit.py (see bench/README.md). Do not edit by hand.\n')
    f.write(f'export const LAYERS = {[F, *HID, 1]};\n')
    f.write('export const WEIGHTS = "' + ' '.join(f'{v:.3f}'.replace('0.', '.', 1) if abs(v) < 1 else f'{v:.3f}' for v in flat) + '";\n')
