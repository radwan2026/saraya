// Usage: node render.cjs out.mp4  (needs Playwright + ffmpeg); then mux music.wav (see README)
const {chromium}=require('playwright');const {spawn}=require('child_process');
(async()=>{
 const out=process.argv[2], fps=30;
 const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1});
 await p.goto('file://'+require('path').resolve(__dirname,'index.html')+'?render=1'); await p.evaluate(()=>document.fonts.ready); await p.waitForTimeout(800);
 const total=await p.evaluate(()=>TOTAL); const N=Math.round(total*fps);
 const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-i','-','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-preset','medium','-movflags','+faststart',out],{stdio:['pipe','inherit','inherit']});
 for(let i=0;i<N;i++){ await p.evaluate(t=>seek(t),i/fps); const buf=await p.screenshot({type:'jpeg',quality:92}); if(!ff.stdin.write(buf)) await new Promise(r=>ff.stdin.once('drain',r)); }
 ff.stdin.end(); await new Promise(r=>ff.on('close',r));
 for(const [t,n] of [[12.9,'poster-models'],[23,'poster-final'],[7.6,'poster-stemo']]){ await p.evaluate(t=>seek(t),t); await p.screenshot({path:require('path').join(__dirname,n+'.png')}); }
 await b.close();
})();
