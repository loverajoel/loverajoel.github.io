"""Train a small conditional language model and export browser-ready int8 weights."""

import argparse
import json
import re
from functools import partial
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
import mlx.optimizers as optim
import numpy as np

HERE = Path(__file__).resolve().parent
BUCKETS = 4096
WIDTH = 224
CONTEXT = 224
PAD, BOS, EOS = range(3)
STOP = sorted(set("""
a an and are as at be can could did do does for from had has have how i in is it
joel me my of on or our please should tell than that the them this to was were
what when where which who why with would you your
""".split()))


def feature_ids(question):
    features = set()
    for word in re.findall(r"[a-z0-9]+", question.lower()):
        if word in STOP:
            continue
        features.add("w:" + word)
        word = "^" + word + "$"
        for size in (3, 4):
            features.update(word[start : start + size] for start in range(len(word) - size + 1))
    ids = set()
    for feature in features:
        value = 2166136261
        for char in feature:
            value = ((value ^ ord(char)) * 16777619) & 0xFFFFFFFF
        ids.add(value % BUCKETS)
    return sorted(ids)


def feature_batch(questions):
    features = [feature_ids(question) for question in questions]
    width = max(1, max(map(len, features)))
    ids = np.zeros((len(features), width), dtype=np.int32)
    weights = np.zeros(ids.shape, dtype=np.float32)
    for index, row in enumerate(features):
        if row:
            ids[index, :len(row)] = row
            weights[index, :len(row)] = len(row) ** -0.5
    return mx.array(ids), mx.array(weights)


def answer_tokens(answer):
    return re.findall(r"\w+(?:[’']\w+)*|[^\w\s]", answer)


class TinyQA(nn.Module):
    def __init__(self, vocabulary_size, context):
        super().__init__()
        self.question = nn.Embedding(BUCKETS, WIDTH)
        self.previous = nn.Embedding(vocabulary_size, WIDTH)
        self.earlier = nn.Embedding(vocabulary_size, WIDTH)
        self.position = nn.Embedding(context, WIDTH)
        self.hidden = nn.Linear(WIDTH, WIDTH)
        self.output = nn.Linear(WIDTH, vocabulary_size)
        for embedding in (self.question, self.previous, self.earlier, self.position):
            embedding.weight = mx.random.normal(embedding.weight.shape) * 0.08

    def encode(self, ids, weights):
        return (self.question(ids) * weights[..., None]).sum(axis=1)

    def decode(self, condition, previous, earlier, position):
        hidden = mx.tanh(condition + self.previous(previous) + self.earlier(earlier)
                         + self.position(position))
        return self.output(mx.tanh(self.hidden(hidden)))


def read_split(directory, name):
    rows = (directory / f"{name}.jsonl").read_text().splitlines()
    examples = [json.loads(row) for row in rows]
    return [(example["prompt"], example["answer"]) for example in examples]


def dataset(rows, token_ids, context):
    ids, weights = feature_batch([question for question, _ in rows])
    targets = np.full((len(rows), context), PAD, dtype=np.int32)
    for row, (_, answer) in enumerate(rows):
        tokens = [token_ids[token] for token in answer_tokens(answer)] + [EOS]
        if len(tokens) > context:
            raise ValueError(f"Answer exceeds the {context}-token budget: {answer}")
        targets[row, :len(tokens)] = tokens
    previous = np.concatenate((np.full((len(rows), 1), BOS), targets[:, :-1]), axis=1)
    earlier = np.concatenate((np.full((len(rows), 1), BOS), previous[:, :-1]), axis=1)
    return ids, weights, mx.array(previous, mx.int32), mx.array(earlier, mx.int32), mx.array(targets)


def validate(model, split):
    ids, weights, _, _, targets = split
    condition = model.encode(ids, weights)
    previous = earlier = mx.full((targets.shape[0],), BOS, mx.int32)
    finished = mx.zeros((targets.shape[0],), mx.bool_)
    matched = mx.ones_like(finished)
    for position in range(targets.shape[1]):
        prediction = model.decode(condition, previous, earlier, mx.array(position))
        token = mx.argmax(prediction[:, EOS:], axis=-1) + EOS
        token = mx.where(finished, PAD, token)
        matched = matched & (token == targets[:, position])
        finished = finished | (token == EOS)
        earlier, previous = previous, token
        mx.eval(matched, finished, earlier, previous)
    return int(matched.sum().item())


def export(model, vocab, destination):
    destination.mkdir(parents=True, exist_ok=True)
    metadata = {
        "buckets": BUCKETS, "width": WIDTH, "context": model.position.weight.shape[0], "vocab": vocab,
        "stop": STOP, "tensors": {}, "parameters": 0,
    }
    names = {
        "question": model.question.weight, "previous": model.previous.weight,
        "earlier": model.earlier.weight, "position": model.position.weight,
        "hidden": model.hidden.weight, "hiddenBias": model.hidden.bias[None, :],
        "output": model.output.weight, "outputBias": model.output.bias[None, :],
    }
    offset = 0
    with (destination / "weights.bin").open("wb") as file:
        for name, array in names.items():
            weights = np.array(array, dtype=np.float32)
            scales = np.maximum(np.abs(weights).max(axis=1), 1e-8) / 127
            quantized = np.rint(weights / scales[:, None]).astype(np.int8)
            padding = (-offset) % 4
            file.write(bytes(padding))
            offset += padding
            metadata["tensors"][name] = [offset, *weights.shape]
            metadata["parameters"] += weights.size
            file.write(scales.astype("<f4").tobytes())
            file.write(quantized.tobytes())
            offset = file.tell()
    (destination / "model.json").write_text(json.dumps(metadata, ensure_ascii=False) + "\n")
    print(f"Exported {metadata['parameters']:,} parameters in {offset:,} bytes.", flush=True)


def train(steps, output, seed, data, context):
    mx.random.seed(seed)
    train_rows, valid_rows = read_split(data, "train"), read_split(data, "valid")
    vocab = ["<pad>", "<bos>", "<eos>"] + sorted(
        {token for _, answer in train_rows for token in answer_tokens(answer)}
    )
    token_ids = {token: index for index, token in enumerate(vocab)}
    train_split = dataset(train_rows, token_ids, context)
    valid_split = dataset(valid_rows, token_ids, context)
    model = TinyQA(len(vocab), context)
    optimizer = optim.Adam(learning_rate=0.003)
    state = [model.state, optimizer.state, mx.random.state]

    def loss(model, ids, weights, previous, earlier, targets, dropout=0):
        weights = weights * (mx.random.uniform(shape=weights.shape) >= dropout) / (1 - dropout)
        condition = model.encode(ids, weights)[:, None, :]
        logits = model.decode(condition, previous, earlier, mx.arange(context))
        errors = nn.losses.cross_entropy(logits, targets)
        mask = targets != PAD
        return (errors * mask).sum() / mask.sum()

    @partial(mx.compile, inputs=state, outputs=state)
    def step(*batch):
        value, gradients = nn.value_and_grad(model, loss)(model, *batch, 0.2)
        optimizer.update(model, gradients)
        return value

    best = (-1, float("-inf"))
    for iteration in range(1, steps + 1):
        batch = mx.random.randint(0, len(train_rows), (32,))
        value = step(*(array[batch] for array in train_split))
        mx.eval(state, value)
        if iteration % 40 == 0 or iteration == steps:
            exact = validate(model, valid_split)
            validation_loss = loss(model, *valid_split).item()
            print(f"{iteration:3} train={value.item():.4f} valid={validation_loss:.4f} "
                  f"exact={exact}/{len(valid_rows)}", flush=True)
            quality = (exact, -validation_loss)
            if quality > best:
                export(model, vocab, output)
                best = quality
    return best


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--steps", type=int, default=480)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output", type=Path, default=HERE / "build")
    parser.add_argument("--data", type=Path, default=HERE / "data")
    parser.add_argument("--context", type=int, default=CONTEXT, help="Maximum generated tokens")
    args = parser.parse_args()
    train(args.steps, args.output, args.seed, args.data, args.context)
