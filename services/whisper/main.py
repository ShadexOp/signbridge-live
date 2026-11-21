"""
Free, self-hosted speech-to-text for the classroom app, built on faster-whisper
(an optimised re-implementation of OpenAI's open-source Whisper, MIT licensed).

POST /transcribe   multipart: audio (WAV/any ffmpeg-readable), language (optional ISO 639-1)
GET  /health
"""
import hmac
import os
import tempfile
from typing import Optional

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from faster_whisper import WhisperModel

MODEL_SIZE = os.getenv("WHISPER_MODEL", "small")        # tiny | base | small | medium | large-v3
DEVICE = os.getenv("WHISPER_DEVICE", "auto")             # auto | cpu | cuda
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE", "int8")      # int8 on CPU, float16 on GPU
API_KEY = os.getenv("WHISPER_API_KEY", "")
MAX_BYTES = 8 * 1024 * 1024

print(f"Loading Whisper model '{MODEL_SIZE}' ({DEVICE}, {COMPUTE_TYPE})...", flush=True)
model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
print("Model ready.", flush=True)

app = FastAPI(title="Classroom Whisper STT")


@app.get("/health")
def health():
    return {"ok": True, "model": MODEL_SIZE}


# Plain `def` (not async): FastAPI runs it in a worker thread, so the CPU-heavy
# transcription doesn't block the event loop.
@app.post("/transcribe")
def transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(None),
    x_api_key: Optional[str] = Header(None),
):
    if API_KEY and not hmac.compare_digest(x_api_key or "", API_KEY):
        raise HTTPException(status_code=401, detail="Invalid API key")

    data = audio.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Audio too large")
    if len(data) < 1000:
        return {"text": "", "language": language}

    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        tmp.write(data)
        tmp.flush()
        segments, info = model.transcribe(
            tmp.name,
            language=language or None,        # None = auto-detect
            beam_size=1,                      # greedy decoding: much faster, fine for captions
            vad_filter=True,                  # drops silence, which prevents Whisper "hallucinations"
            condition_on_previous_text=False, # utterances are independent
        )
        text = " ".join(s.text.strip() for s in segments).strip()

    return {"text": text, "language": info.language}
