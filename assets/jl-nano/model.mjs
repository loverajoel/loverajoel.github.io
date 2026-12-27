const BOS = 1;
const EOS = 2;

function questionFeatures(question, stopWords, buckets) {
  const features = new Set();
  for (const word of question.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    if (stopWords.has(word)) continue;
    features.add("w:" + word);
    const bounded = "^" + word + "$";
    for (const size of [3, 4]) {
      for (let start = 0; start + size <= bounded.length; start++) {
        features.add(bounded.slice(start, start + size));
      }
    }
  }
  const ids = new Set();
  for (const feature of features) {
    let value = 2166136261;
    for (let index = 0; index < feature.length; index++) {
      value = Math.imul(value ^ feature.charCodeAt(index), 16777619);
    }
    ids.add((value >>> 0) % buckets);
  }
  return [...ids].sort((a, b) => a - b);
}

function decodeWeights(buffer, [offset, rows, columns]) {
  const scales = new Float32Array(buffer, offset, rows);
  const bytes = new Int8Array(buffer, offset + rows * 4, rows * columns);
  const array = new Float32Array(bytes.length);
  for (let row = 0; row < rows; row++) {
    for (let start = row * columns, end = start + columns; start < end; start++) {
      array[start] = bytes[start] * scales[row];
    }
  }
  return array;
}

function linear(input, weights, bias, output) {
  for (let row = 0; row < output.length; row++) {
    let sum = bias[row];
    let column = row * input.length;
    for (const value of input) sum += value * weights[column++];
    output[row] = sum;
  }
}

function detokenize(tokens) {
  return tokens.join(" ")
    .replace(/\s+([.,!?;:%)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/(\d)\. (?=\d)/g, "$1.")
    .replace(/(?<=\w) - (?=\w)/g, "-");
}

export function createModel(metadata, buffer) {
  const { buckets, width, context, vocab } = metadata;
  const stop = new Set(metadata.stop);
  const weights = Object.fromEntries(
    Object.entries(metadata.tensors).map(([name, layout]) => [name, decodeWeights(buffer, layout)]),
  );

  function* generate(question) {
    const ids = questionFeatures(question, stop, buckets);
    const condition = new Float32Array(width);
    const scale = 1 / Math.sqrt(Math.max(1, ids.length));
    for (const id of ids) {
      for (let index = 0; index < width; index++) {
        condition[index] += weights.question[id * width + index] * scale;
      }
    }

    const input = new Float32Array(width);
    const hidden = new Float32Array(width);
    const logits = new Float32Array(vocab.length);
    const tokens = [];
    let earlier = BOS;
    let previous = BOS;
    for (let position = 0; position < context; position++) {
      for (let index = 0; index < width; index++) {
        input[index] = Math.tanh(
          condition[index] + weights.previous[previous * width + index]
          + weights.earlier[earlier * width + index] + weights.position[position * width + index],
        );
      }
      linear(input, weights.hidden, weights.hiddenBias, hidden);
      for (let index = 0; index < width; index++) hidden[index] = Math.tanh(hidden[index]);
      linear(hidden, weights.output, weights.outputBias, logits);
      let token = EOS;
      for (let index = EOS + 1; index < logits.length; index++) {
        if (logits[index] > logits[token]) token = index;
      }
      if (token === EOS) return;
      tokens.push(vocab[token]);
      yield detokenize(tokens);
      earlier = previous;
      previous = token;
    }
  }
  return { generate };
}
