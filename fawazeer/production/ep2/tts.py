import certifi; certifi.where=lambda: "/root/.ccr/ca-bundle.crt"
import json,asyncio,edge_tts,subprocess
V={"abufatin":("ar-SA-HamedNeural","-8%","-6Hz"),"fahlawi":("ar-EG-ShakirNeural","+6%","+6Hz"),
   "salim":("ar-JO-TaimNeural","-8%","-8Hz"),"omar":("ar-AE-HamdanNeural","+4%","+3Hz"),
   "mahfouz":("ar-SY-LaithNeural","-4%","-2Hz"),"samir":("ar-KW-FahedNeural","+8%","+14Hz"),"farmer":("ar-IQ-BasselNeural","-6%","-4Hz"),"neighbor":("ar-SY-AmanyNeural","-2%","+0Hz")}
async def main():
  for l in [x for x in json.load(open("lines.json")) if not x.get("skip")]:
    v,r,p=V[l["who"]]
    for k in range(5):
      try:
        await edge_tts.Communicate(l["tts"],v,rate=r,pitch=p).save(f"audio/{l['id']}.mp3"); break
      except Exception as e:
        print("retry",l["id"],type(e).__name__); await asyncio.sleep(3)
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"audio/{l['id']}.mp3","-af","silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse","-ar","48000","-ac","1",f"audio/{l['id']}.wav"])
    d=subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f"audio/{l['id']}.wav"],capture_output=True,text=True).stdout.strip()
    print(l["id"],l["who"],d)
asyncio.run(main())
