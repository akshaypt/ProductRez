const {chromium}=require('playwright')
const B='http://localhost:4173'
let fails=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++}
;(async()=>{const b=await chromium.launch()
for(const [w,h,n,mob] of [[1280,800,'d',false],[390,844,'m',true]]){
const c=await b.newContext({viewport:{width:w,height:h},hasTouch:mob,colorScheme:'dark'});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(String(e)))
await p.goto(B+'/');await p.waitForTimeout(1000)
await p.getByRole('button',{name:/^Sign in$/i}).first().click();await p.fill('input[type=email]','qa@test.dev');await p.click('.si-form .si-btn.primary');await p.waitForTimeout(1500)
if(await p.locator('.ob-skip').count())await p.click('.ob-skip')
// free account
await p.goto(B+'/account');await p.waitForTimeout(1200)
let txt=await p.locator('main').innerText()
ok(/Your plan/.test(txt)&&/Free plan/.test(txt),n+': a free account sees Free as the current plan')
ok(!/View plans/.test(txt),n+': there is no "View plans" button')
const opts=await p.locator('#exp option').allInnerTexts()
ok(JSON.stringify(opts)===JSON.stringify(['APM (0–2 yrs)','Product Manager','Senior PM','Lead / Group PM']),n+': Experience offers the same four levels as the score page ('+opts.join(' | ')+')')
ok(!/Aspiring|Senior\+|PM \/ APM/.test(txt),n+': the old merged options are gone')
await p.locator('#exp').selectOption('lead');await p.waitForTimeout(300)
await p.reload();await p.waitForTimeout(1000);ok((await p.locator('#exp').inputValue())==='lead',n+': the chosen level is remembered')
ok(await p.getByRole('button',{name:/Install ProductRez/}).count()===1,n+': there is an Install button')
await p.getByRole('button',{name:/Install ProductRez/}).click();await p.waitForTimeout(300)
ok(await p.locator('.install-steps li').count()>=2,n+': without a one-click prompt, it shows steps for this browser')
// buy lifetime (demo), then look at the plan card
await p.goto(B+'/pricing');await p.waitForTimeout(800);await p.getByRole('button',{name:/Get lifetime access/}).click();await p.waitForTimeout(2300)
await p.goto(B+'/account');await p.waitForTimeout(1500)
txt=await p.locator('section[aria-labelledby=set-plan]').innerText()
ok(/Lifetime/.test(txt)&&/PRO/.test(txt),n+': the current plan is named (Lifetime) and carries the Pro badge')
ok(/(Bought|Started) .*\d{4}/.test(txt),n+': it shows when the plan was bought')
ok(/never expires/i.test(txt),n+': lifetime says it never expires')
ok(/₹999|\$\d/.test(txt),n+': it shows what was paid')
ok(!/View plans|Extend plan/.test(txt),n+': no plans button for a lifetime plan')
ok(errs.length===0,n+': no page errors '+errs.join('|'))
await c.close()}
console.log(fails?`${fails} FAILED`:'ALL PASSED');await b.close();process.exit(fails?1:0)})()
