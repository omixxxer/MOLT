"""Turns a dynamically quantised ONNX model (onnxruntime's quantize_dynamic: DynamicQuantizeLinear feeding
MatMulInteger / ConvInteger, then Cast and Mul by the scales) into a float model with the same int8 weights,
dequantised. GPUs run float MatMul and Conv well and the integer ones badly (bench/webgpu.html, 29-11-2026).
The activations are no longer rounded to 8 bits, so it is a little closer to the original float model.

    python scripts/dequantize-onnx.py public/models/sam/encoder.onnx out.onnx [--fp16]

--fp16 also stores weights and computes in float16 (inputs and outputs stay float32).
"""
import argparse

import numpy as np
import onnx
from onnx import helper, numpy_helper


def dequantize(model: onnx.ModelProto) -> onnx.ModelProto:
    graph = model.graph
    producer = {output: node for node in graph.node for output in node.output}
    consumers: dict[str, list[onnx.NodeProto]] = {}
    for node in graph.node:
        for name in node.input:
            consumers.setdefault(name, []).append(node)
    initializers = {item.name: item for item in graph.initializer}
    array = lambda name: numpy_helper.to_array(initializers[name])

    replace: dict[int, onnx.NodeProto] = {}
    drop: set[int] = set()
    new_initializers = []
    for node in graph.node:
        if node.op_type not in ('MatMulInteger', 'ConvInteger'):
            continue
        quantized_input, weight, _, weight_zero = node.input
        dynamic = producer[quantized_input]
        assert dynamic.op_type == 'DynamicQuantizeLinear'
        (cast,) = consumers[node.output[0]]
        (scale_mul,) = consumers[cast.output[0]]
        assert cast.op_type == 'Cast' and scale_mul.op_type == 'Mul'
        scales = producer[scale_mul.input[1]]
        assert scales.op_type == 'Mul' and scales.input[0] == dynamic.output[1]
        weight_scale = array(scales.input[1]).astype(np.float32)
        values = array(weight).astype(np.float32) - array(weight_zero).astype(np.float32)
        if node.op_type == 'ConvInteger' and weight_scale.ndim == 1 and weight_scale.size > 1:
            weight_scale = weight_scale.reshape(-1, *([1] * (values.ndim - 1)))
        name = f'{weight}_dequantized'
        new_initializers.append(numpy_helper.from_array((values * weight_scale).astype(np.float32), name))
        op = 'MatMul' if node.op_type == 'MatMulInteger' else 'Conv'
        float_node = helper.make_node(op, [dynamic.input[0], name], [scale_mul.output[0]], name=f'{node.name}_float')
        if op == 'Conv':
            float_node.attribute.extend(node.attribute)
        replace[id(node)] = float_node
        drop.update({id(cast), id(scale_mul)})

    nodes = [replace.get(id(node), node) for node in graph.node if id(node) not in drop]
    # Remove what nothing reads any more (the DynamicQuantizeLinear nodes, the scale products), repeatedly.
    outputs = {item.name for item in graph.output}
    while True:
        read = {name for node in nodes for name in node.input} | outputs
        kept = [node for node in nodes if any(output in read for output in node.output)]
        if len(kept) == len(nodes):
            break
        nodes = kept
    del graph.node[:]
    graph.node.extend(nodes)
    read = {name for node in nodes for name in node.input}
    kept_initializers = [item for item in list(graph.initializer) + new_initializers if item.name in read]
    del graph.initializer[:]
    graph.initializer.extend(kept_initializers)
    return model


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('source')
    parser.add_argument('target')
    parser.add_argument('--fp16', action='store_true')
    args = parser.parse_args()
    model = dequantize(onnx.load(args.source))
    if args.fp16:
        from onnxconverter_common import float16
        # The export's own Cast nodes keep their float32 types (the converter would leave them mismatched).
        casts = [node.name for node in model.graph.node if node.op_type == 'Cast']
        model = float16.convert_float_to_float16(model, keep_io_types=True, node_block_list=casts)
    onnx.checker.check_model(model)
    onnx.save(model, args.target)
    left = {node.op_type for node in model.graph.node} & {'MatMulInteger', 'ConvInteger', 'DynamicQuantizeLinear'}
    print(f'{args.target}: {model.ByteSize() / 1024 / 1024:.2f} MiB, integer operators left: {sorted(left) or "none"}')


if __name__ == '__main__':
    main()
