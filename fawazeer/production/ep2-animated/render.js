const {chromium}=require('playwright');const fs=require('fs');const {spawn}=require('child_process');
(async()=>{
 const [,,mode,arg]=process.argv; // mode: shots "t1,t2" | video
 const b=await chromium.launch({args:['--allow-file-access-from-files']});const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 await p.goto('file://'+__dirname+'/index.html');
 await p.evaluate(tl=>init(tl),JSON.parse(fs.readFileSync(__dirname+'/timeline.json')));
 await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>i.onload=i.onerror=r)))});
 await p.waitForTimeout(500);
 if(mode==='shots'){for(const t of arg.split(',')){await p.evaluate(t=>render(t),+t);await p.evaluate(()=>Promise.all(window.__dec));await p.waitForTimeout(80);await p.screenshot({path:`shots/s_${t}.jpg`,type:'jpeg',quality:80})}}
 else{const FPS=25,N=180*FPS;const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',''+FPS,'-c:v','mjpeg','-i','-','-c:v','libx264','-preset','medium','-crf','19','-pix_fmt','yuv420p','video_noaudio.mp4'],{stdio:['pipe','inherit','inherit']});
  for(let f=0;f<N;f++){await p.evaluate(t=>render(t),f/FPS);await p.evaluate(()=>Promise.all(window.__dec));const buf=await p.screenshot({type:'jpeg',quality:92});if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));if(f%250==0)console.log('frame',f)}
  ff.stdin.end();await new Promise(r=>ff.on('close',r));}
 await b.close();})();
