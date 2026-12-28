// Downloads the recordings the benchmark uses into bench/.cache (about 2.6 GB of downloads, ~1.2 GB kept; not committed).
// Needs: curl and tar on the PATH. Safe to run again: finished parts are skipped.
//   GuitarSet   real acoustic guitar, 6 players, room microphone, every note labelled (Xi et al., ISMIR 2018).
//               Zenodo record 3371780, here in the copy Google's MT3 project publishes (github.com/magenta/mt3, mt3/datasets.py)
//   NSynth      real single guitar notes (magenta.tensorflow.org/datasets/nsynth, CC BY 4.0), test split
//   tonejs-instrument-guitar-*  recorded single notes, npm (samples CC BY 3.0)
//   Speech Commands  real people talking and real background noise (CC BY 4.0), test split
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.BENCH_DATA ?? path.join(import.meta.dirname, '.cache');
const GCS = 'https://storage.googleapis.com/', NPM = 'https://registry.npmjs.org/';
const tmp = path.join(ROOT, 'tmp'), dir = (...p) => { const d = path.join(ROOT, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const get = (url) => { const f = path.join(dir('tmp'), path.basename(url)); if (!fs.existsSync(f)) { console.log('get', url); execFileSync('curl', ['-sSf', '-o', f + '.part', url]); fs.renameSync(f + '.part', f); } return f; };
const unpack = (file) => { const d = fs.mkdtempSync(path.join(dir('tmp'), 'x-')); execFileSync('tar', ['xzf', file, '-C', d]); return d; };

// --- just enough protobuf to read a TFRecord of tf.Example / NoteSequence ---
function varint(b, o) { let r = 0n, s = 0n; for (;;) { const x = b[o++]; r |= BigInt(x & 127) << s; if (!(x & 128)) return [Number(r), o]; s += 7n; } }
function* fields(b) {
  for (let o = 0; o < b.length;) {
    let k, v; [k, o] = varint(b, o);
    if ((k & 7) === 0) { [v, o] = varint(b, o); yield [k >>> 3, v]; }
    else { let n = (k & 7) === 1 ? 8 : 4; if ((k & 7) === 2) [n, o] = varint(b, o); yield [k >>> 3, b.subarray(o, o + n)]; o += n; }
  }
}

function guitarset() {
  const out = dir('guitarset'), shards = [
    ...Array.from({ length: 19 }, (_, i) => `train.tfrecord-${String(i).padStart(5, '0')}-of-00019`),
    ...Array.from({ length: 6 }, (_, i) => `validation.tfrecord-${String(i).padStart(5, '0')}-of-00006`)];
  if (fs.existsSync(path.join(out, 'done'))) return;
  for (const s of shards) {
    const f = get(`${GCS}mt3/data/datasets/guitarset/${s}`), b = fs.readFileSync(f);
    for (let o = 0; o < b.length;) {
      const len = Number(b.readBigUInt64LE(o)), rec = b.subarray(o + 12, o + 12 + len); o += len + 16;
      const ex = {};
      for (const [f1, feats] of fields(rec)) if (f1 === 1) for (const [, entry] of fields(feats)) {
        let key, val; for (const [i, x] of fields(entry)) if (i === 1) key = x.toString(); else for (const [, list] of fields(x)) for (const [, y] of fields(list)) val = y;
        ex[key] = val;
      }
      const name = ex.id.toString().match(/(\d\d_\w+-\d+-[A-G][#b]?_(?:comp|solo))_mic\.wav/)?.[1];
      if (!name) continue; // (the pickup recordings of the same takes)
      const notes = [];
      for (const [i, n] of fields(ex.sequence)) if (i === 8) { const v = {}; for (const [j, x] of fields(n)) { if (j === 1) v.midi = x; if (j === 3) v.on = x.readDoubleLE(0); if (j === 4) v.off = x.readDoubleLE(0); } notes.push(v); }
      fs.writeFileSync(path.join(out, name.replace('#', 's') + '.wav'), ex.audio);
      fs.writeFileSync(path.join(out, name.replace('#', 's') + '.json'), JSON.stringify(notes));
    }
  }
  if (fs.readdirSync(out).length < 700) throw new Error('GuitarSet: found fewer recordings than expected');
  fs.writeFileSync(path.join(out, 'done'), '');
}

function notes() {
  if (fs.existsSync(path.join(ROOT, 'notes', 'done'))) return;
  const d = unpack(get(`${GCS}download.magenta.tensorflow.org/datasets/nsynth/nsynth-test.jsonwav.tar.gz`));
  const audio = path.join(d, 'nsynth-test', 'audio');
  for (const f of fs.readdirSync(audio)) {
    const m = f.match(/^(guitar_acoustic|vocal_acoustic)_(\d+)-(\d+)-(\d+)\.wav$/);
    if (m) fs.copyFileSync(path.join(audio, f), path.join(dir('notes', `${m[1] === 'guitar_acoustic' ? 'nsynth' : 'voice'}-${m[2]}`), `${+m[3]}-${m[4]}.wav`));
  }
  const PC = { C: 0, Cs: 1, D: 2, Ds: 3, E: 4, F: 5, Fs: 6, G: 7, Gs: 8, A: 9, As: 10, B: 11 };
  for (const [pkg, v, as] of [['acoustic', '1.1.0', 'tonejs-steel'], ['nylon', '1.1.0', 'tonejs-nylon']]) {
    const p = `tonejs-instrument-guitar-${pkg}-wav`, x = unpack(get(`${NPM}${p}/-/${p}-${v}.tgz`));
    for (const f of fs.readdirSync(x, { recursive: true })) {
      const m = path.basename(f).match(/^([A-G]s?)(\d)\.wav$/);
      if (m) fs.copyFileSync(path.join(x, f), path.join(dir('notes', as), `${PC[m[1]] + 12 * (+m[2] + 1)}-100.wav`));
    }
  }
  fs.writeFileSync(path.join(ROOT, 'notes', 'done'), '');
}

function speech() {
  if (fs.existsSync(path.join(ROOT, 'speech', 'done'))) return;
  const d = unpack(get(`${GCS}download.tensorflow.org/data/speech_commands_test_set_v0.02.tar.gz`));
  for (const w of fs.readdirSync(d)) if (fs.statSync(path.join(d, w)).isDirectory()) fs.cpSync(path.join(d, w), dir('speech', w), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'speech', 'done'), '');
}

guitarset(); notes(); speech();
fs.rmSync(tmp, { recursive: true, force: true });
console.log('ready in', ROOT);
