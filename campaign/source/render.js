const {chromium}=require('playwright');
(async()=>{
 const [,,url,out,fps,dur,only]=process.argv;
 const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});
 await p.goto(url);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(500);
 const N=Math.round(dur*fps);
 const frames=only?only.split(',').map(Number):[...Array(N).keys()];
 for(const i of frames){const t=only?i:i/fps;await p.evaluate(t=>seek(t),t);
  await p.screenshot({path:`${out}/${only?('t'+t):String(i).padStart(5,'0')}.${only?'png':'jpg'}`,type:only?'png':'jpeg',quality:only?undefined:95});}
 await b.close();})();
