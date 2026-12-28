"""Trains the listening model on dump.ts output and writes src/audio/noteWeights.ts.

  python fit.py <folder with dump.ts output> <repo root>        needs numpy and scikit-learn

Step 1: one small network looks at each candidate note's overtones and says how likely it is to be sounding.
Step 2: eleven numbers about "these notes against this chord" go into a logistic regression: is it that chord?
Both are fitted on GuitarSet players 0-3 and the "train" note banks; every number printed is for players 4-5 and the
"test" banks, which are never trained on.
"""
import base64, glob, sys, warnings
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings('ignore')
D, REPO = sys.argv[1], sys.argv[2]
ONLY = [int(a) for a in sys.argv[3].split(',')] if len(sys.argv) > 3 else None  # train on these sources only (experiments: nothing is written)
# --- the same numbers as src/audio/noteFeatures.ts ---
GRID_N, GRID_LO, PER, LO, N = 274, 24, 3, 38, 42
RATIOS = [1/4, 1/3, 2/5, 1/2, 3/5, 2/3, 3/4, 4/5, 1, 6/5, 5/4, 4/3, 3/2, 5/3, 2, 9/4, 5/2, 8/3, 3, 10/3, 7/2, 4, 5, 6, 7, 8]
SPREAD = 2
HIDDEN = (32, 16)


def load(split):
    xs, ys, ss = [], [], []
    for f in sorted(glob.glob(f'{D}/{split}-*-src.i8')):
        s = np.fromfile(f, np.int8)
        xs.append(np.fromfile(f.replace('src.i8', 'x.f32'), np.float32).reshape(len(s), 2, GRID_N))
        ys.append(np.fromfile(f.replace('src.i8', 'y.i8'), np.int8).reshape(len(s), N)); ss.append(s)
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(ss)


def features(x):
    pad = 90
    z = np.pad(x, ((0, 0), (0, 0), (pad, pad)))
    g0 = (np.arange(LO, LO + N) - GRID_LO) * PER + pad
    cols = [z[:, c][:, g0 + int(np.floor(12 * np.log2(r) * PER + 0.5)) + d] for r in RATIOS for d in range(-SPREAD, SPREAD + 1) for c in (0, 1)]
    return np.stack(cols + [np.broadcast_to((np.arange(LO, LO + N) - 58) / 20, (len(x), N))], -1).astype(np.float32)


# ---- step 2: chords (the TypeScript twin is chordEvidence in src/audio/chordCheck.ts) ----
KINDS = [[0, 4, 7], [0, 3, 7], [0, 4, 7, 10], [0, 3, 7, 10], [0, 4, 7, 11], [0, 2, 4, 7], [0, 5, 7], [0, 2, 7]]
# the notes that make each kind of chord what it is (its third, seventh, ninth...): without them it's a different chord
DEFINING = [[4], [3], [4, 10], [3, 10], [4, 11], [4, 2], [5], [2]]
ALL = [frozenset((r + a) % 12 for a in k) for r in range(12) for k in KINDS]
KEY = [[(r + a) % 12 for a in k] for r in range(12) for k in DEFINING]
ROOT = [r for r in range(12) for _ in KINDS]
RIVAL = np.array([[not (a >= b or a <= b) for b in ALL] for a in ALL])


def pairs(y, s, rs, per_window):
    """(window, chord, label, kind of wrong: 0 far, 1 shares all but one note, 2 not a chord at all, 3 the defining note is silent)"""
    out = []
    for i, (row, src) in enumerate(zip(y, s)):
        if (row < 0).any(): continue
        on = np.where(row == 1)[0] + LO
        pcs, near, far = frozenset((on % 12).tolist()), [], []
        for c, t in enumerate(ALL):
            missing, extra = len(t - pcs), len(pcs - t)
            if t == pcs and len(on) >= 4: out.append((i, c, 1, 0))
            elif len(on) < 3: far.append((i, c, 0, 2))
            elif pcs < t and missing == 1 and not set(KEY[c]) <= pcs: far.insert(0, (i, c, 0, 3)) if rs.random() < .5 else None
            elif (missing and extra) or extra >= 2: (near if missing <= 1 and extra <= 2 else far).append((i, c, 0, 1 if missing <= 1 and extra <= 2 else 0))
        rs.shuffle(near); rs.shuffle(far)
        out += near[:per_window] + far[:per_window // 2]
    return np.array(out)


def evidence(logit, pr):
    q = np.clip(1 / (1 + np.exp(-logit)), .003, .997)
    w = np.stack([q[:, [j for j in range(N) if (LO + j) % 12 == c]].max(1) for c in range(12)], 1)
    yes, no = np.log(w), np.log(1 - w)
    ll = np.stack([yes[:, list(t)].sum(1) + no.sum(1) - no[:, list(t)].sum(1) for t in ALL], 1)
    out = np.zeros((len(pr), 11), np.float32)
    for k, (i, c) in enumerate(pr[:, :2]):
        t = list(ALL[c]); a = np.sort(w[i][t]); b = np.sort(np.delete(w[i], t))[::-1]
        out[k] = a[0], a[1], a.mean(), b[0], b[1], b[2], ll[i, c], ll[i, c] - ll[i][RIVAL[c]].max(), q[i].sum(), w[i][ROOT[c]], w[i][KEY[c]].min()
    return out


x, y, s = load('train'); xv, yv, sv = load('test')
if ONLY: k = np.isin(s, ONLY); x, y, s = x[k], y[k], s[k]
print('windows', len(x), 'by source', np.bincount(s), '| held out', len(xv), np.bincount(sv))
rs = np.random.default_rng(1)
f, fv = features(x), features(xv).reshape(-1, len(RATIOS) * (2 * SPREAD + 1) * 2 + 1)
own = x[:, 0][:, (np.arange(LO, LO + N) - GRID_LO) * PER]
keep = (y == 1) | ((y == 0) & (rs.random(y.shape) < np.where(own > .35, 1, .25)))  # most silent notes are easy: a quarter will do
xt, yt = f[keep], y[keep]
net = MLPClassifier(HIDDEN, alpha=1e-3, batch_size=1024, learning_rate_init=2e-3, max_iter=1, warm_start=True, random_state=3)
for epoch in range(14):
    if epoch in (8, 12): net._optimizer.learning_rate_init = 7e-4 if epoch == 8 else 2e-4
    net.fit(xt, yt)
p = net.predict_proba(fv)[:, 1].reshape(yv.shape)
for k, name in enumerate(['real strums', 'real picking', 'mixed strums']):
    q = sv == k; ok = yv[q] >= 0
    print(f'  notes, {name}: AUC {roc_auc_score(yv[q][ok], p[q][ok]):.4f}, average precision {average_precision_score(yv[q][ok], p[q][ok]):.4f}')

# store the weights as 16-bit whole numbers, and use exactly those from here on
sizes, stored, layers = [f.shape[-1], *HIDDEN, 1], [], []
for w, b in zip(net.coefs_, net.intercepts_):
    scale = 32000 / max(abs(w).max(), abs(b).max()); wi, bi = np.round(w.T * scale).astype('<i2'), np.round(b * scale).astype('<i2')
    stored.append((scale, wi, bi)); layers.append((wi.T / scale, bi / scale))


def run(z):
    shape = z.shape[:-1]; z = z.reshape(-1, z.shape[-1])
    for i, (w, b) in enumerate(layers):
        z = z @ w + b
        if i < len(layers) - 1: z = np.maximum(z, 0)
    return z.reshape(shape)


pr, prv = pairs(y, s, rs, 10), pairs(yv, sv, rs, 200)
a, b = evidence(run(f), pr), evidence(run(fv).reshape(yv.shape), prv)
clf = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)).fit(a, pr[:, 2])
sc, st = clf.decision_function(a), clf.decision_function(b)
src = sv[prv[:, 0]]
for miss in (.03, .02, .015, .01, .005):
    t = np.quantile(sc[pr[:, 3] == 1], 1 - miss)
    r = lambda q: f'{100 * (st[q] > t).mean():.1f}%'
    print(f'  chords, train near-wrong {100 * miss:.1f}% -> real: right {r((src == 0) & (prv[:, 2] == 1))} near {r((src == 0) & (prv[:, 3] == 1))} far {r((src == 0) & (prv[:, 2] == 0) & (prv[:, 3] == 0))} | '
          f'mixed: right {r((src == 2) & (prv[:, 2] == 1))} near {r((src == 2) & (prv[:, 3] == 1))} | third silent {r(prv[:, 3] == 3)} | 0-2 strings {r((src < 3) & (prv[:, 3] == 2))} voice {r(src == 3)}')
if ONLY: sys.exit()
t = np.quantile(sc[pr[:, 3] == 1], .99)  # zero on the shipped scale = "accept"
scaler, lr = clf[0], clf[1]
coef = lr.coef_[0] / scaler.scale_
bias = lr.intercept_[0] - (coef * scaler.mean_).sum() - t
raw = b''.join(wi.tobytes() + bi.tobytes() for _, wi, bi in stored)
with open(f'{REPO}/src/audio/noteWeights.ts', 'w') as out:
    out.write('// Made by bench/train/fit.py; bench/README.md says from which recordings. Do not edit by hand.\n')
    out.write(f'export const LAYERS = {sizes};\n// Each layer: whole numbers to divide by this\nexport const SCALES = {[round(float(s), 4) for s, *_ in stored]};\n')
    out.write(f'export const CHORD_COEF = {[round(float(v), 5) for v in coef]};\nexport const CHORD_BIAS = {bias:.5f};\n')
    out.write(f"export const WEIGHTS = '{base64.b64encode(raw).decode()}'; // 16-bit little-endian, base64\n")
print('parameters', len(raw) // 2, 'chord threshold', t)
