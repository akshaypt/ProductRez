const {chromium}=require('playwright')
const B='http://localhost:4173',PDF=require('path').join(__dirname,'fixtures','Akshay_Pramod_Teli_Resume.txt')
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};const log=(...a)=>console.log(...a)
;(async()=>{const b=await chromium.launch()
for(const [w,h,n,mob] of [[1280,800,'d',false],[390,844,'m',true]]){
const c=await b.newContext({viewport:{width:w,height:h},hasTouch:mob,colorScheme:'dark'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)))
await p.goto(B+'/');await p.waitForTimeout(1000)
await p.getByRole('button',{name:/^Sign In$/}).first().click();await p.fill('input[type=email]','qa@test.dev');await p.getByRole('button',{name:/Continue/}).first().click();await p.waitForTimeout(1500)
if(await p.getByRole('button',{name:/^Start$/}).count())await p.getByRole('button',{name:/^Start$/}).click()
// free user, no resume yet
await p.goto(B+'/jobs');await p.waitForTimeout(1500)
ok(await p.locator('[data-testid=paywall]').count()===1&&await p.locator('[data-testid=paywall-buy]').count()===1,n+': free user sees the paywall with a buy button')
ok(await p.locator('.pw .pf-match').count()===0,n+': no matches to preview before a resume is scored')
// score a resume
await p.goto(B+'/score');await p.waitForTimeout(1200);await p.setInputFiles('[data-testid=file-input]',PDF);await p.waitForTimeout(2200);await p.getByRole('button',{name:/Review my resume/}).click();await p.waitForSelector('[data-testid=report]',{timeout:15000});await p.waitForTimeout(800)
// free user with a resume: sees real top 3
await p.goto(B+'/jobs');await p.waitForTimeout(1800)
ok(await p.locator('.pw .pf-match').count()>0,n+': free user now previews their top matches in the paywall')
const peek=new Set(await p.locator('.pw .pf-who b').allInnerTexts()).size;ok(peek>=3,n+': previews of real roles ('+peek+' distinct cards)')
ok((await p.locator('main').innerText()).includes('Apply link in Pro')&&await p.locator('a:has-text("Apply")').count()===0,n+': previews have no apply link')
await p.screenshot({path:`j1-${n}-free.png`})
// buy lifetime
// buy straight from the paywall, without visiting the pricing page
await p.locator('[data-testid=paywall-buy]').click();await p.waitForTimeout(2300)
ok(await p.locator('text=Payment confirmed').count()===1,n+': buying from the paywall shows the payment confirmation')
await p.keyboard.press('Escape');await p.waitForTimeout(300)
await p.goto(B+'/jobs');await p.waitForTimeout(2000)
await p.waitForTimeout(800)
const lv0=await p.getByLabel('Level').inputValue(),tr0=await p.getByLabel('PM focus').inputValue()
ok(lv0!=='all'&&tr0!=='all',n+': level and focus start from the scored resume ('+lv0+', '+tr0+')')
ok((await p.locator('.jc-count').innerText().catch(()=>'')).includes('set from your resume')||(await p.locator('main').innerText()).includes('No jobs match'),n+': the page says they come from the resume')
{const few=(await p.locator('.jc-count').count())?parseInt(await p.locator('.jc-count').innerText()):0;if(!(await p.getByLabel('Level').isVisible()))await p.getByRole('button',{name:/Filters/}).click();await p.getByLabel('Level').selectOption('all');await p.getByLabel('PM focus').selectOption('all');await p.waitForTimeout(400)
 const all=parseInt(await p.locator('.jc-count').innerText());ok(few<=all,n+': the resume filters only remove roles ('+few+' of '+all+')')}
const cards=await p.locator('article.jc').count();ok(cards>10,n+': paid user sees the feed ('+cards+' roles)')
{const times=(await p.locator('article.jc .jc-facts .chip').allInnerTexts()).filter((x)=>/today|yesterday|ago|\d+\s?h\b|just now/i.test(x))
 ok(times.length>0&&times.every((x)=>/^(Today|Yesterday|2 days ago)$/.test(x.trim()))&&!times.some((x)=>/\d+h ago|Just now/.test(x)),n+': posted tags are only Today, Yesterday or 2 days ago ('+[...new Set(times.map((x)=>x.trim()))].join(', ')+')')}
// one Apply button, a City filter, and a Viewed mark after Apply is clicked
ok((await p.locator('article.jc a.jc-apply').first().innerText()).trim()==='Apply',n+': the only button on a card is Apply')
ok((await p.locator('article.jc').first().innerText()).includes('View on')===false,n+': no "View on" button')
{if(!(await p.getByLabel('City').isVisible()))await p.getByRole('button',{name:/Filters/}).click()
 const opts=await p.getByLabel('City').locator('option').allInnerTexts();ok(opts.length>1&&opts[0]==='Any city',n+': a City filter lists cities ('+(opts.length-1)+')')
 if(opts.length>1){const total=parseInt(await p.locator('.jc-count').innerText());await p.getByLabel('City').selectOption({index:1});await p.waitForTimeout(400)
  const after=parseInt(await p.locator('.jc-count').innerText());ok(after>0&&after<=total,n+': picking a city narrows the list ('+total+' to '+after+', '+opts[1]+')')
  await p.getByLabel('City').selectOption('all');await p.waitForTimeout(300)}}
{const card=p.locator('article.jc').first();ok((await card.locator('.chip.viewed').count())===0,n+': not marked Viewed before Apply')
 const [pop]=await Promise.all([c.waitForEvent('page',{timeout:8000}).catch(()=>null),card.locator('a.jc-apply').click()]);if(pop)await pop.close().catch(()=>{})
 await p.waitForTimeout(500);ok((await p.locator('article.jc').first().locator('.chip.viewed').count())===1,n+': clicking Apply marks the role Viewed')
 await p.reload();await p.waitForTimeout(1500);ok((await p.locator('.chip.viewed').count())>=1,n+': the Viewed mark is still there after a reload')}
const chips=await p.locator('article.jc .jc-score').allInnerTexts();ok(chips.length===cards,n+': every role shows a match score')
const scores=chips.map(x=>parseInt(x));ok(scores.every((s,i)=>i===0||scores[i-1]>=s),n+': sorted best match first ('+scores.slice(0,6).join(', ')+'…)')
ok((await p.locator('article.jc .jc-skills').count())>0,n+': shows what is missing')
ok(await p.locator('article.jc .chip.good:has-text("$"), article.jc .chip.good:has-text("₹")').count()>0,n+': pay shows when posted')
await p.screenshot({path:`j1-${n}-paid.png`})
// description on demand, pagination, no repeated chips
const first=await p.locator('article.jc .jc-title').first().innerText()
await p.locator('article.jc a.jc-main').first().click();await p.waitForTimeout(1200)
ok(/\/jobs\/.+/.test(p.url()),n+': a role opens on its own page')
ok((await p.locator('.jd h1').innerText())===first,n+': the page shows the same role')
ok((await p.locator('.jd .posting').count())>0||(await p.locator('.jd-desc').innerText()).includes('description'),n+': the job description is on the page')
ok(await p.locator('.jd a:has-text("Apply")').count()>0,n+': Apply is on the role page')
await p.getByRole('button',{name:/All jobs/}).click();await p.waitForTimeout(800)
ok(p.url().endsWith('/jobs')&&(await p.locator('article.jc').count())>0,n+': back returns to the list without reloading')
const pgs=await p.locator('.jc-pager .pg').count();const total=parseInt(await p.locator('.jc-count').innerText())
ok(total<=15?pgs===0:pgs===Math.ceil(total/15),n+': pagination matches the list size ('+total+' roles, '+pgs+' pages)')
if(pgs>1){await p.getByRole('button',{name:'Next'}).click();await p.waitForTimeout(500);ok((await p.locator('.jc-count').innerText()).includes('showing 16'),n+': Next shows the following roles')}
const dup=await p.evaluate(()=>[...document.querySelectorAll('.jc')].filter(c=>{const sub=c.querySelector('.jc-sub').innerText.toLowerCase();return [...c.querySelectorAll('.jc-facts .chip')].some(x=>/^(remote|hybrid|on-site)$/i.test(x.innerText.trim())&&sub.includes(x.innerText.trim().toLowerCase()))}).length)
ok(dup===0,n+': a work mode already in the location is not repeated ('+dup+')')
ok(!(await p.locator('main').innerText()).includes('collected twice a day'),n+': the intro paragraph is gone')
// filters
if(await p.getByRole('button',{name:/Filters/}).isVisible()&&!(await p.getByLabel('PM focus').isVisible()))await p.getByRole('button',{name:/Filters/}).click()
await p.getByLabel('PM focus').selectOption('ai_ml');await p.waitForTimeout(400);const ai=await p.locator('article.jc').count();ok(ai>0&&ai<cards,n+': focus filter narrows ('+cards+' to '+ai+')')
await p.getByLabel('PM focus').selectOption('all')
ok((await p.getByLabel('Sort').count())===0,n+': there is no Sort control: the list is always ranked by match')
ok(!(await p.locator('article.jc').first().innerText()).includes('New'),n+': no New tag on any role')
ok(!(await p.locator('main').innerText()).includes('Next update in'),n+': the "Next update in" banner is gone')
ok(!/LinkedIn|2 days (old|of)|after 2 days|within 2 days|two days/i.test(await p.locator('main').innerText()),n+': no stale LinkedIn or 2-day copy on the page')
const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ok(over<=0,n+': no horizontal overflow ('+over+')')
ok(errs.length===0,n+': no errors '+JSON.stringify(errs.slice(0,2)));await c.close()}
await b.close();console.log(fails?fails+' FAILED':'ALL PASSED')})()
