import certifi; certifi.where=lambda: "/root/.ccr/ca-bundle.crt"
import json,asyncio,edge_tts,subprocess,numpy as np,soundfile as sf
V={"narrator":("ar-LY-OmarNeural","-6%","-4Hz"),"abufatin":("ar-SA-HamedNeural","-8%","-6Hz"),"fahlawi":("ar-EG-ShakirNeural","+6%","+6Hz"),
   "omar":("ar-AE-HamdanNeural","+4%","+3Hz"),"sami":("ar-KW-FahedNeural","+6%","+12Hz"),"masoud":("ar-SY-LaithNeural","-6%","-6Hz"),"samir":("ar-KW-FahedNeural","+8%","+14Hz"),"farmer":("ar-IQ-BasselNeural","-6%","-4Hz"),"neighbor":("ar-SY-AmanyNeural","-2%","+0Hz"),"mahfouz":("ar-YE-SalehNeural","-10%","-8Hz"),"hamdan":("ar-JO-TaimNeural","-10%","-10Hz"),"rajab":("ar-LB-RamiNeural","+2%","+0Hz")}
words={}
async def one(l):
  v,r,p=V[l["who"]]
  for k in range(6):
    try:
      c=edge_tts.Communicate(l["tts"],v,rate=r,pitch=p,boundary="WordBoundary");wb=[]
      with open(f"audio/{l['id']}.mp3","wb") as f:
        async for ch in c.stream():
          if ch["type"]=="audio": f.write(ch["data"])
          elif ch["type"]=="WordBoundary": wb.append(ch)
      break
    except Exception as e: print("retry",l["id"],type(e).__name__,flush=True); await asyncio.sleep(4)
  subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"audio/{l['id']}.mp3","-ar","48000","-ac","1",f"audio/{l['id']}_raw.wav"])
  x,sr=sf.read(f"audio/{l['id']}_raw.wav")
  e=np.abs(x)>10**(-45/20); i0=max(0,np.argmax(e)-int(.02*sr)); i1=min(len(x),len(x)-np.argmax(e[::-1])+int(.05*sr))
  sf.write(f"audio/{l['id']}.wav",x[i0:i1],sr,subtype="PCM_16")
  tw=l["tts"].split()
  ws=[[round(b["offset"]/1e7-i0/sr,3),round((b["offset"]+b["duration"])/1e7-i0/sr,3),b["text"]] for b in wb]
  # prefer the diacritised spelling of the same word for vowel shapes
  strip=lambda s:"".join(c for c in s if not "\u064b"<=c<="\u0652" and c.isalpha())
  j=0
  for w in ws:
    for q in range(j,min(j+4,len(tw))):
      if strip(tw[q])==strip(w[2]): w[2]=tw[q]; j=q+1; break
  words[l["id"]]=ws; json.dump(ws,open(f"audio/{l['id']}.words.json","w"),ensure_ascii=False)
  print(flush=True); print(l["id"],l["who"],round((i1-i0)/sr,2),len(ws))
async def main():
  import os
  for l in json.load(open("lines.json")):
    if os.path.exists(f"audio/{l['id']}.words.json"): words[l["id"]]=json.load(open(f"audio/{l['id']}.words.json")); continue
    await one(l)
  json.dump(words,open("words.json","w"),ensure_ascii=False)
asyncio.run(main())
