const { chromium } = require('playwright')
const D=require('path').join(__dirname,'out')+'/'; require('fs').mkdirSync(D,{recursive:true})
let fails=0; const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++}
const seed=async(p,u)=>{await p.goto(u+'/pricing');await p.evaluate(()=>{localStorage.setItem('pr.demo.user',JSON.stringify({id:'demo-pro',email:'pro@test.dev'}));localStorage.setItem('pr.demo.ent',JSON.stringify({plan:'lifetime',expiresAt:null}))})}
;(async()=>{const b=await chromium.launch()
for (const [w,h,n] of [[1440,900,'1440'],[1809,909,'1809']]) {
 const c=await b.newContext({viewport:{width:w,height:h},colorScheme:'dark'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)))
 await seed(p,'http://localhost:4176');await p.goto('http://localhost:4176/writer');await p.waitForTimeout(1500)
 if(await p.getByRole('button',{name:/^Start$/}).count()){await p.getByRole('button',{name:/^Start$/}).click();await p.waitForTimeout(300)}
 for(let i=0;i<8;i++){ await p.waitForSelector('[data-testid=create-resume]'); await p.getByRole('radio',{name:i%2?'Sample':'Blank'}).click(); await p.locator('[data-testid=create-resume]').click(); await p.waitForSelector('.writer-bar'); await p.waitForTimeout(200); if(i<7){await p.locator('[data-testid=file-menu]').click();await p.getByRole('menuitem',{name:/New resume/}).click()} }
 await p.waitForTimeout(500)
 const barBefore=await p.locator('.writer-bar').boundingBox()
 await p.locator('[data-testid=file-menu]').click(); await p.waitForTimeout(300)
 const bar=await p.locator('.writer-bar').boundingBox(), t=await p.locator('.doc-title').boundingBox(), fm=await p.locator('[data-testid=file-menu]').boundingBox(), pop=await p.locator('.filemenu-pop').boundingBox()
 ok(await p.evaluate(()=>getComputedStyle(document.querySelector('.filemenu-pop')).position)==='absolute', n+': the File menu floats over the page')
 ok(Math.abs(bar.height-barBefore.height)<1, n+': opening it does not change the toolbar height ('+Math.round(barBefore.height)+' -> '+Math.round(bar.height)+')')
 ok(Math.abs(fm.y-t.y)<14 && fm.x-(t.x+t.width)<24, n+': File sits right next to the title (gap '+Math.round(fm.x-(t.x+t.width))+'px)')
 ok(pop.y>=fm.y+fm.height && pop.x>=0 && pop.x+pop.width<=w, n+': the menu opens just below File and stays on screen')
 const names=await p.locator('.filemenu-pop .fm-name').allInnerTexts(); ok(names.length<=6, n+': Open recent shows at most 6 ('+names.length+')')
 await p.screenshot({path:D+`fm2-${n}.png`}); await p.keyboard.press('Escape')
 // independent scrolling (desktop): sample with long content
 await p.locator('[data-testid=file-menu]').click(); await p.locator('.filemenu-pop .fm-name', {hasText:'Alex Morgan'}).first().click(); await p.waitForTimeout(1500)
 await p.getByRole('tab',{name:'Experience'}).click(); await p.waitForTimeout(400)
 const m0=await p.evaluate(()=>{const e=document.querySelector('.edit-col'),pv=document.querySelector('.preview-col');return{page:document.scrollingElement.scrollTop,pageOver:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight,editScroll:e.scrollTop,editMax:e.scrollHeight-e.clientHeight,prevScroll:pv.scrollTop,prevMax:pv.scrollHeight-pv.clientHeight}})
 ok(m0.pageOver<=2, n+': the page itself does not scroll (overflow '+m0.pageOver+'px)')
 const eb=await p.locator('.edit-col').boundingBox(), pb=await p.locator('.preview-col').boundingBox()
 await p.mouse.move(eb.x+eb.width/2, eb.y+eb.height/2); await p.mouse.wheel(0,500); await p.waitForTimeout(300)
 const m1=await p.evaluate(()=>({edit:document.querySelector('.edit-col').scrollTop,prev:document.querySelector('.preview-col').scrollTop,page:document.scrollingElement.scrollTop}))
 ok(m1.edit>0 && m1.prev===0 && m1.page===0, n+': wheel over the form scrolls only the form (form '+m1.edit+', resume '+m1.prev+', page '+m1.page+')')
 await p.mouse.move(pb.x+pb.width/2, pb.y+pb.height/2); await p.mouse.wheel(0,400); await p.waitForTimeout(300)
 const m2=await p.evaluate(()=>({edit:document.querySelector('.edit-col').scrollTop,prev:document.querySelector('.preview-col').scrollTop,page:document.scrollingElement.scrollTop}))
 ok(m2.prev>0 && m2.edit===m1.edit && m2.page===0, n+': wheel over the resume scrolls only the resume (form '+m2.edit+', resume '+m2.prev+', page '+m2.page+')')
 await p.getByRole('tab',{name:/^Preview$/}).click(); await p.waitForTimeout(800)
 ok(await p.getByText('Keyword targeting').count()===0 && await p.getByPlaceholder(/Paste a job description/).count()===0, n+': Keyword targeting is gone')
 const fb=await p.locator('.finish > div').nth(1).boundingBox()
 await p.mouse.move(fb.x+20, fb.y+40); await p.mouse.wheel(0,300); await p.waitForTimeout(200)
 ok(await p.evaluate(()=>document.scrollingElement.scrollTop)===0, n+': the Preview tab also scrolls in its own panes')
 ok(errs.length===0, n+': no page errors '+(errs[0]||'')); await p.screenshot({path:D+`w7-preview-${n}.png`}); await c.close() }
// jobs
{const c=await b.newContext({viewport:{width:1280,height:900},colorScheme:'dark'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)))
 await seed(p,'http://localhost:4176');await p.goto('http://localhost:4176/jobs');await p.waitForTimeout(1800)
 if(await p.getByRole('button',{name:/^Start$/}).count()){await p.getByRole('button',{name:/^Start$/}).click();await p.waitForTimeout(400)}
 const txt=await p.locator('main').innerText()
 ok(await p.locator('.job').count()>0, 'jobs: listings shown ('+await p.locator('.job').count()+')')
 ok(await p.locator('.logo-tile').count()===0, 'jobs: the placeholder company squares are gone')
 ok(!/Next update in|posted in the last 3 days|older than 2 weeks are removed automatically/i.test(txt), 'jobs: the "Next update in…" banner is gone')
 await p.screenshot({path:D+'jobs-clean.png'}); ok(errs.length===0,'jobs: no page errors '+(errs[0]||'')); await c.close()}
console.log(fails?fails+' FAILED':'ALL PASS');await b.close()})()
