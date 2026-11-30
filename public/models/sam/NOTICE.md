# Recorte de prendas (SlimSAM)

Modelo [SlimSAM-77-uniform](https://huggingface.co/nielsr/slimsam-77-uniform), versión podada de Segment Anything (Meta), licencia Apache-2.0, en la exportación ONNX cuantizada de [Xenova/slimsam-77-uniform](https://huggingface.co/Xenova/slimsam-77-uniform):

- `encoder.onnx`: `onnx/vision_encoder_quantized.onnx` (imagen de 1024 px → mapa de rasgos), **modificado** el 29-11-2026 por Molt con [`scripts/sam-attention-by-head.py`](../../../scripts/sam-attention-by-head.py): las 4 capas de atención global se calculan cabeza a cabeza dentro de un bucle ONNX (`Loop`) en lugar de todas a la vez. Los pesos y las operaciones son los mismos y la salida es idéntica; la memoria máxima baja de ~1,7 GB a ~330 MB.
- `decoder.onnx`: `onnx/prompt_encoder_mask_decoder_quantized.onnx` (puntos → tres máscaras candidatas), sin modificar.

La app le indica dónde está cada prenda con puntos sacados de la cabeza de segmentación propia (`src/ai/segmentation.ts`) y elige la máscara que mejor coincide con esa zona.
