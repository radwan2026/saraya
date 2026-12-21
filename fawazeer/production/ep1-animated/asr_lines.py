# Word timings for every spoken line clip (faster-whisper, prompted with the script text).
import os, json
os.environ["REQUESTS_CA_BUNDLE"] = "/root/.ccr/ca-bundle.crt"; os.environ["SSL_CERT_FILE"] = "/root/.ccr/ca-bundle.crt"
from faster_whisper import WhisperModel
import librosa
m = WhisperModel("small", device="cpu", compute_type="int8")
T = json.load(open("timeline.json"))
out = {}
for e in T["events"]:
    if e["type"] != "line": continue
    aud, _ = librosa.load(f"audio/{e['id']}.wav", sr=16000)
    segs, _ = m.transcribe(aud, language="ar", word_timestamps=True, beam_size=5, initial_prompt=e["text"])
    W = [(w.start, w.end, w.word.strip()) for s in segs for w in s.words]
    out[e["id"]] = W
    print(e["id"], " ".join(w[2] for w in W), flush=True)
json.dump(out, open("words.json", "w"), ensure_ascii=False)
