"""Rewrites SlimSAM's global attention layers so they work one head at a time.

In SlimSAM's image encoder, 4 of the 12 layers (2, 5, 8, 11) attend over the whole 64 x 64 grid: for 12 heads at
once, q @ k^T is [12, 4096, 4096] float32 = 768 MB, and adding the relative positions (twice), the softmax and its
casts each make another tensor that size. That is why encoding a photo grows the WebAssembly memory to ~1.7 GB
(bench/webgpu.html, 29-11-2026), which a phone may not have. Here those steps run inside an ONNX Loop over the
heads, so one [4096, 4096] (64 MB) exists at a time. Same weights and the same operations, in another order.

    python scripts/sam-attention-by-head.py public/models/sam/encoder.onnx out.onnx

Needs onnx, numpy and onnxruntime (to find which layers are global, and to check the result against the source).
"""
import argparse

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper

SIZE = 1024
MIN_KEYS = 1024  # windowed layers attend over 14 x 14 = 196 positions; global ones over 4096


def softmax_shapes(model: onnx.ModelProto) -> dict[str, tuple[int, ...]]:
    probe = onnx.ModelProto()
    probe.CopyFrom(model)
    names = [node.output[0] for node in probe.graph.node if node.op_type == 'Softmax']
    for name in names:
        probe.graph.output.append(helper.make_empty_tensor_value_info(name))
    session = ort.InferenceSession(probe.SerializeToString(), providers=['CPUExecutionProvider'])
    image = np.zeros((1, 3, SIZE, SIZE), np.float32)
    return {name: value.shape for name, value in zip(names, session.run(names, {'pixel_values': image}))}


def rewrite(model: onnx.ModelProto) -> tuple[onnx.ModelProto, int]:
    graph = model.graph
    shapes = softmax_shapes(model)
    producer = {output: node for node in graph.node for output in node.output}
    consumers: dict[str, list[onnx.NodeProto]] = {}
    for node in graph.node:
        for name in node.input:
            consumers.setdefault(name, []).append(node)

    def only_consumer(name: str) -> onnx.NodeProto:
        (node,) = consumers[name]
        return node

    removed: set[int] = set()
    insert_before: dict[int, list[onnx.NodeProto]] = {}
    count = 0
    for softmax in [node for node in graph.node if node.op_type == 'Softmax']:
        if shapes[softmax.output[0]][-1] < MIN_KEYS:
            continue
        prefix = softmax.name.rsplit('/', 1)[0] + '/by_head'
        # Backwards: Reshape([BH, hw, hw]) <- Add(rel_w) <- Add(rel_h) <- Reshape([BH, h, w, h, w]) <- MatMul(q, k^T)
        flat = producer[softmax.input[0]]
        add_w = producer[flat.input[0]]
        add_h = producer[add_w.input[0]]
        grid = producer[add_h.input[0]]
        scores = producer[grid.input[0]]
        assert (flat.op_type, add_w.op_type, add_h.op_type, grid.op_type, scores.op_type) == ('Reshape', 'Add', 'Add', 'Reshape', 'MatMul')
        rel_w, rel_h = add_w.input[1], add_h.input[1]
        query, key_t = scores.input
        # Forwards: Softmax -> (Cast float -> float)* -> MatMul(·, v)
        chain = [softmax]
        node = only_consumer(softmax.output[0])
        while node.op_type == 'Cast':
            chain.append(node)
            node = only_consumer(node.output[0])
        weighted = node
        assert weighted.op_type == 'MatMul' and weighted.input[0] == chain[-1].output[0]
        value = weighted.input[1]

        name = lambda suffix: f'{prefix}/{suffix}'
        one = name('one')
        outside = [
            helper.make_node('Constant', [], [one], value=helper.make_tensor('one', TensorProto.INT64, [1], [1])),
            helper.make_node('Constant', [], [name('zero')], value=helper.make_tensor('zero', TensorProto.INT64, [1], [0])),
            helper.make_node('Constant', [], [name('end')], value=helper.make_tensor('end', TensorProto.INT64, [1], [2**62])),
            # The per-head shapes: the original ones without their first dimension (batch x heads).
            helper.make_node('Slice', [grid.input[1], one, name('end'), name('zero')], [name('grid_shape')]),
            helper.make_node('Slice', [flat.input[1], one, name('end'), name('zero')], [name('flat_shape')]),
            helper.make_node('Shape', [query], [name('query_shape')]),
            helper.make_node('Gather', [name('query_shape'), name('zero')], [name('heads_1d')], axis=0),
            helper.make_node('Squeeze', [name('heads_1d')], [name('heads')]),
            helper.make_node('Constant', [], [name('true')], value=helper.make_tensor('true', TensorProto.BOOL, [], [True])),
        ]
        body = helper.make_graph(
            [
                helper.make_node('Gather', [query, 'head'], ['q'], axis=0),
                helper.make_node('Gather', [key_t, 'head'], ['k_t'], axis=0),
                helper.make_node('Gather', [value, 'head'], ['v'], axis=0),
                helper.make_node('Gather', [rel_h, 'head'], ['rel_h'], axis=0),
                helper.make_node('Gather', [rel_w, 'head'], ['rel_w'], axis=0),
                helper.make_node('MatMul', ['q', 'k_t'], ['scores']),
                helper.make_node('Reshape', ['scores', name('grid_shape')], ['grid']),
                helper.make_node('Add', ['grid', 'rel_h'], ['with_h']),
                helper.make_node('Add', ['with_h', 'rel_w'], ['with_hw']),
                helper.make_node('Reshape', ['with_hw', name('flat_shape')], ['flat']),
                helper.make_node('Softmax', ['flat'], ['attention'], axis=-1),
                helper.make_node('MatMul', ['attention', 'v'], ['head_out']),
                helper.make_node('Identity', ['condition'], ['condition_out']),
            ],
            f'{prefix}/body',
            [helper.make_tensor_value_info('head', TensorProto.INT64, []), helper.make_tensor_value_info('condition', TensorProto.BOOL, [])],
            [helper.make_tensor_value_info('condition_out', TensorProto.BOOL, []), helper.make_tensor_value_info('head_out', TensorProto.FLOAT, None)],
        )
        loop = helper.make_node('Loop', [name('heads'), name('true')], [weighted.output[0]], name=name('Loop'), body=body)
        insert_before[id(weighted)] = outside + [loop]
        removed.update(id(node) for node in [scores, grid, add_h, add_w, flat, *chain, weighted])
        count += 1

    nodes = []
    for node in graph.node:
        nodes.extend(insert_before.get(id(node), []))
        if id(node) not in removed:
            nodes.append(node)
    del graph.node[:]
    graph.node.extend(nodes)
    return model, count


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('target')
    args = parser.parse_args()
    source = onnx.load(args.source)
    model, count = rewrite(onnx.load(args.source))
    onnx.checker.check_model(model)
    onnx.save(model, args.target)

    image = np.random.default_rng(0).standard_normal((1, 3, SIZE, SIZE)).astype(np.float32)
    run = lambda m: ort.InferenceSession(m.SerializeToString(), providers=['CPUExecutionProvider']).run(None, {'pixel_values': image})
    before, after = run(source), run(model)
    difference = max(float(np.abs(a - b).max()) for a, b in zip(before, after))
    print(f'{args.target}: {count} attention layers by head, largest output difference {difference:.2e}')


if __name__ == '__main__':
    main()
