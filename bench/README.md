# Listening benchmark

Measures how well the app hears a guitar, on real recordings, and trains the small model that does the hearing. None of this is part of the app.

```
npm run bench:data       # downloads the recordings (2.6 GB to download, 1.2 GB kept) into bench/.cache, or $BENCH_DATA
npm run bench            # old detector against new, on recordings the model never saw
npm run bench:strings    # how often "your B string didn't ring" is right
npm run bench:onsets     # how many strum starts are noticed
```
Add `-- train` to use the training recordings instead. Choose settings on those, never on the held-out ones, or the numbers stop meaning anything.

## What is real and what is simulated
- **REAL**: strums, single notes, speech and sung notes exactly as someone recorded them.
- **MIXED**: strums put together from real recorded single notes, so it's known what each string did. No real recordings labelled "the B string was muted" were found.
- **phone / hard**: a phone microphone (bass cut, bumpy response), a room, noise and slight mistuning, all simulated on top. Nothing here was recorded with a phone.

## Recordings
| | used for | licence |
|---|---|---|
| [GuitarSet](https://github.com/marl/GuitarSet) 1.1.0, microphone takes (copy published with Google's MT3) | players 0-3 train, 4-5 held out | CC BY 4.0 for 1.1.0 according to search results; an older version (1.0.1) was listed as CC BY-NC 4.0. **The Zenodo page could not be opened to confirm this** |
| [NSynth](https://magenta.tensorflow.org/datasets/nsynth) test set, acoustic guitars and voice | guitars 010, 014, 021 train; 015, 030 held out; the 22 sung notes are all in training, so their result is not a fair test | CC BY 4.0 according to search results |
| [tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) guitar samples | steel train, nylon held out | CC BY 3.0 |
| [Speech Commands](https://arxiv.org/abs/1804.03209) 0.02 test set | half of the speakers each | CC BY 4.0 |

## The model
`src/audio/noteFeatures.ts` turns a quarter of a second of sound into a tuning-corrected spectrum. `src/audio/noteModel.ts` (8,929 numbers, 24 KB) says for each note how likely it is to be sounding. `src/audio/chordCheck.ts` compares that with the chord. To train it again (Python with numpy and scikit-learn):
```
node --import ./bench/hooks.mjs bench/train/dump.ts train DIR
node --import ./bench/hooks.mjs bench/train/dump.ts test DIR
python bench/train/fit.py DIR .          # writes src/audio/noteWeights.ts
```
`bench/model-compare/` has the comparison with Spotify's Basic Pitch. Basic Pitch was trained on GuitarSet, so only its results on the other guitars are a fair test.
