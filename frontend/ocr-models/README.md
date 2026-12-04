# OCR models (PaddleOCR, ONNX)

Loaded on demand by `src/lib/statement-parsing/ocr-statement-text.ts` and served from this origin under `ocr/paddle/`
by `vite.ocr-assets.ts`, so statement OCR works offline and on-device.

Source: <https://huggingface.co/monkt/paddleocr-onnx> (ONNX conversions of PaddleOCR, Apache-2.0).

| File       | Upstream path              | Model                                          | SHA-256                                                            |
| ---------- | -------------------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| `det.onnx` | `detection/v3/det.onnx`    | PP-OCRv3 mobile text detection                 | `ee40e80071ba3a320d4efda75f3e22047a7d049e9bf7bcaaf9daea23fc21b935` |
| `rec.onnx` | `languages/latin/rec.onnx` | PP-OCRv5 latin mobile recognition (Portuguese) | `614ffc2d6d3902d360fad7f1b0dd455ee45e877069d14c4e51a99dc4ef144409` |
| `dict.txt` | `languages/latin/dict.txt` | Recognition dictionary (502 lines)             | `3c0a8a79b612653c25f765271714f71281e4e955962c153e272b7b8c1d2b13ff` |

The recognition model outputs `dictionary lines + 2` classes: index 0 is the CTC blank and the last one is the space.
Its input height must be 48 (32 is rejected by the network).
