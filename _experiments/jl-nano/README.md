# JL-1.0 Nano

A **1,250,938-parameter** language model trained from scratch for this site. Its **1,273,274 bytes** of quantized weights run on the visitor’s browser CPU in a JavaScript Web Worker. The same checkpoint generates the homepage bio, hover previews, and the post [this post writes itself](../../_texts/jl-nano.md).

## Files

- [Training prompts and answers](data/train.jsonl) — 450 examples.
- [Validation prompts and answers](data/valid.jsonl) — 82 examples.
- [Trainer](train.py) and [verification script](verify.mjs).
- [Model configuration](../../assets/jl-nano/checkpoint/model.json) and [signed int8 weights](../../assets/jl-nano/checkpoint/weights.bin).
- [Browser runtime](../../assets/jl-nano/worker.mjs) and [decoder](../../assets/jl-nano/model.mjs).

The data contains personal Q&A drawn from the [homepage](../../index.md) and [essays](../../_texts), plus examples of the bio and model write-up. The decoder uses hashed question features, the previous two tokens, and the position in the answer. It generates up to 224 tokens with greedy decoding.

## Verify the checked-in model

From the repository root, with Node.js:

```sh
node _experiments/jl-nano/verify.mjs
```

This checks that the browser decoder generates two distinct article versions, three complete bios, and ten previews. The two prompts used for the article are training examples. This verifies the site’s supported prompts and gives a reproducible check when comparing checkpoints.

## Train from this repository

Use Python 3.13 on an Apple Silicon Mac with Metal available. From the repository root:

```sh
python3 -m venv _experiments/jl-nano/.venv
_experiments/jl-nano/.venv/bin/python -m pip install -r _experiments/jl-nano/requirements.txt
_experiments/jl-nano/.venv/bin/python _experiments/jl-nano/train.py
node _experiments/jl-nano/verify.mjs _experiments/jl-nano/build
```

The trainer uses seed 42, 480 updates, and validation exact match to select a checkpoint. It writes the resulting configuration and weights to the ignored `build/` directory. The site uses the checked-in files under `assets/jl-nano/checkpoint/`.
