const {chromium}=require('playwright');const fs=require('fs');const out=process.argv[2];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1080,height:1920}});await p.goto('file://'+__dirname+'/recibo.html');await p.evaluate(()=>document.fonts.ready);
const m=await p.evaluate(()=>({T,CUT,DUR}));fs.writeFileSync(out+'/t.json',JSON.stringify(m));
const n=Math.round(m.DUR*30);const P=+(process.argv[3]||0),Q=+(process.argv[4]||1);for(let i=P;i<n;i+=Q){await p.evaluate(t=>seek(t),i/30);await p.screenshot({path:`${out}/f${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:93});}
console.log(n,m.DUR,m.CUT);await b.close()})();
