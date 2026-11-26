import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { GAME_MINUTE_MS, doors, insideDoor, runRoute, stations } from '../life/content.ts'
import { interactionReach, reachable, speed } from '../life/geometry.ts'
import { clearLine, gap, route } from './life-path.mjs'

const folder = new URL('../../../test-results/campus-life-2d/', import.meta.url)
await mkdir(folder,{recursive:true})
const storage = await mkdtemp(join(tmpdir(),'gaoxin-life-browser-'))
const portPicker = createServer().listen(0,'127.0.0.1')
await once(portPicker,'listening')
const {port} = portPicker.address()
await new Promise(resolve=>portPicker.close(resolve))
const origin = 'http://127.0.0.1:'+port
const problems=[]
const result={latency:[],scenes:[]}
const pages = []
let worker, browser
const note = (message,value) => console.log(message, value??'')
const before = Date.now()

async function startWorker(offset=0) {
  worker=spawn('wrangler',['dev','--local','-c','games/ustc-gaoxin/wrangler.life.toml','--ip','127.0.0.1','--port',String(port),
    '--inspector-port','0','--persist-to',storage,'--var','LIFE_LOCAL_TEST:1','--var','LIFE_TEST_OFFSET_MS:'+offset],{
    env:{...process.env,WRANGLER_SEND_METRICS:'false',CLOUDFLARE_CF_FETCH_ENABLED:'false'},
    stdio:['ignore','pipe','pipe'],
  })
  let log=''
  worker.stdout.on('data',data=>log+=data)
  worker.stderr.on('data',data=>log+=data)
  for(let i=0;i<100;i++){
    if(worker.exitCode!==null)throw new Error(log)
    try {if((await fetch(origin+'/life/health')).ok)return}catch{}
    await wait(120)
  }
  throw new Error('Local Worker did not start '+log)
}
async function stopWorker() {
  if(!worker||worker.exitCode!==null)return
  const exit = once(worker,'exit')
  worker.kill('SIGTERM')
  await exit
}
async function newPage(delay=0,storageState) {
  const context=await browser.newContext({viewport:{width:1600,height:900},reducedMotion:'reduce',deviceScaleFactor:1,storageState})
  const page=await context.newPage()
  pages.push(page)
  page.setDefaultTimeout(60_000)
  page.on('pageerror',e=>problems.push(e.message))
  if(delay)await page.routeWebSocket('**/life/socket?room=*',endpoint=>{
    const server=endpoint.connectToServer()
    server.onMessage(message=>setTimeout(()=>endpoint.send(message),delay))
    endpoint.onMessage(message=>setTimeout(()=>server.send(message),delay))
  })
  return page
}
async function check(p,key,value,timeout=8500) {
  await p.waitForFunction(([k,v])=>document.body.dataset[k]===String(v),[key,value],{timeout})
}
const state = p => p.locator('body').evaluate(body=>({...body.dataset}))
async function pos(p) {
  const s=await state(p)
  return {scene:s.scene,x:Number(s.x),y:Number(s.y),yaw:Number(s.yaw),leg:Number(s.leg),runs:Number(s.runs)}
}
const press = (p,key) => p.keyboard.press(key)
const visible = (p,name) => p.getByRole('button',{name,exact:true})
const screenshot = (p,name) => p.screenshot({path:fileURLToPath(new URL(name+'.png',folder)),timeout:18_000})
const dismiss = async p => {
  const dialog=p.locator('#panel')
  if(await dialog.isVisible()) {
    await press(p,'Escape')
    await dialog.waitFor({state:'hidden'})
  }
}
async function walk(p,point,reach=1.35,checkpoint) {
  const arrived=a=>reachable(a,point,reach) || (checkpoint!==undefined&&(a.leg>checkpoint||a.runs>0))
  for(let pass=0;pass<15;pass++){
    const here=await pos(p)
    assert.equal(here.scene,point.scene)
    if(arrived(here))return
    const path=route(here,point,reach)
    for(const stop of path) {
      for(let leg=0;leg<75;leg++) {
        const a=await pos(p)
        if(arrived(a))return
        const dx=stop.x-a.x,dy=stop.y-a.y
        if(gap(a,stop)<.19) break
        const x=Math.sign(dx),y=Math.sign(dy)
        const sx=x<0?'a':'d',sy=y<0?'s':'w'
        const choices=[
          {x,y,length:Math.min(Math.abs(dx),Math.abs(dy))*Math.SQRT2,keys:[sx,sy]},
          {x,y:0,length:Math.abs(dx),keys:[sx]},
          {x:0,y,length:Math.abs(dy),keys:[sy]},
        ].filter(q=>q.length>.19).sort((a,b)=>b.length-a.length)
        const step=choices.find(d=>{
          d.length=Math.min(d.length,3.5)
          const k=d.length/Math.hypot(d.x,d.y)
          return clearLine(a,{x:a.x+d.x*k,y:a.y+d.y*k})
        })
        if(!step)break
        for(const key of step.keys)await p.keyboard.down(key)
        await wait(Math.max(80,(step.length-.16)*1000/speed(point.scene)))
        for(const key of step.keys)await p.keyboard.up(key)
        await wait(241)
        if(gap(a,await pos(p))<.06)break
      }
    }
  }
  throw new Error('Could not walk from '+JSON.stringify(await pos(p))+' to '+JSON.stringify(point))
}
async function use(p,id) {
  const here=await pos(p)
  const spot=id==='exit'?{...insideDoor,scene:here.scene}:stations[id]??doors[id]
  if ((await state(p)).target!==id) {
    await walk(p,spot,interactionReach(here.scene)-.15)
    if ((await state(p)).target!==id) await walk(p,spot,.72)
  }
  await check(p,'target',id,2800)
  await press(p,'e')
}
async function door(p,id,to) {
  await use(p,id)
  await check(p,'scene',to)
  result.scenes.push(to)
  await wait(1060)
}
async function click(p,name,code) {
  await visible(p,name).click()
  if (code) {
    await check(p,'ack',code)
    await wait(1060)
  }
}
async function enter(p,name,link=origin+'/life.html?lang=en') {
  await p.goto(link,{waitUntil:'domcontentloaded',timeout:75_000})
  await p.locator('#name').fill(name)
  await p.locator('#enter').click()
  await check(p,'connected',true,18_000)
  await p.locator('#hud').waitFor({state:'visible'})
  await p.waitForFunction(()=>!!document.body.dataset.scene)
}
async function invite(p) {
  await press(p,'i')
  const link=await p.getByLabel('Campus invite link').inputValue()
  await dismiss(p)
  return link
}
async function borrow(p,desk,subject) {
  await use(p,desk)
  const name=subject==='shade'?'Yonghuai Lake microclimate':'Library study spaces'
  await p.locator('.card').filter({has:p.getByRole('heading',{name,exact:true})}).getByRole('button',{name:'Collect equipment'}).click()
  await check(p,'ack','gear')
  await wait(1060)
  await dismiss(p)
}
async function study(p) {
  await use(p,'dormDesk')
  await click(p,'A 10:00 / A 10:04','badPair')
  await click(p,'A 10:00 / B 10:04','learned')
  await check(p,'methods',true)
  await dismiss(p)
}
async function review(p,at,answer) {
  await use(p,at)
  const select=p.locator('#panel form select')
  await select.nth(0).selectOption({index:1})
  await select.nth(1).selectOption({index:1})
  await select.nth(2).selectOption({index:2})
  await select.nth(3).selectOption({index:2})
  await select.nth(4).selectOption(String(answer===1?0:1))
  await click(p,'Save analysis','wrongAnswer')
  await select.nth(4).selectOption(String(answer))
  await click(p,'Save analysis','reviewed')
  await dismiss(p)
}
async function publish(p) {
  await use(p,'panel')
  await click(p,'Present and publish','published')
  await check(p,'published',true)
  await dismiss(p)
}
async function settleReading(p,at,n,assisted=false) {
  await use(p,at)
  if (assisted) await visible(p,'Record a reading').click()
  await check(p,'samples',n)
  await check(p,'ack','sampled')
  await wait(1080)
  if (assisted){
    await p.getByRole('button',{name:/Ask .* for the other reading/}).click()
    await check(p,'samples',n+1)
    await wait(1080)
    await dismiss(p)
  }
}
async function watchReadings(p) {
  await p.evaluate(()=>{
    window.readingAt=[]
    window.lastInteraction=0
    document.addEventListener('keydown',event=>{
      if (event.code==='KeyE') window.lastInteraction=performance.timeOrigin+performance.now()
    },true)
    new MutationObserver(()=>window.readingAt.push([document.body.dataset.samples,performance.timeOrigin+performance.now()]))
      .observe(document.body,{attributes:true,attributeFilter:['data-samples']})
  })
}
async function sharedReading(p,partner,at,count) {
  await settleReading(p,at,count)
  await check(partner,'samples',count)
  const sent=await p.evaluate(()=>window.lastInteraction)
  const shown=await partner.evaluate(n=>window.readingAt.find(([count])=>count===String(n))[1],count)
  result.latency.push(Math.round(shown-sent))
}
async function seen(p,text) {
  await p.getByText(text,{exact:true}).waitFor({state:'visible',timeout:8000})
}
async function toggleSettings(p) {
  await p.getByRole('button',{name:'Settings'}).click()
  await p.getByLabel('Mute',{exact:true}).check()
  await p.getByLabel('Reduce motion',{exact:true}).check()
  await dismiss(p)
}

try {
  await startWorker()
  browser=await chromium.launch({channel:'chrome',args:['--disable-gpu','--disable-background-timer-throttling']})
  const solo=await newPage()
  await enter(solo,'Lin He')
  const soloLink=await invite(solo)
  await toggleSettings(solo)
  await use(solo,'bunk')
  await check(solo,'ack','rested')
  await wait(1120)
  await study(solo)
  await borrow(solo,'dormDesk','quiet')
  await screenshot(solo,'residence')
  await door(solo,'exit','campus')
  await door(solo,'canteen','canteen')
  await use(solo,'counter')
  await click(solo,'Collect meal tray','tray')
  await dismiss(solo)
  await use(solo,'windowTable')
  await check(solo,'ack','eat')
  await wait(1090)
  note('Solo meal done',await solo.locator('#fullness').getAttribute('value'))
  await screenshot(solo,'dining')
  await door(solo,'exit','campus')
  await door(solo,'library','library')
  note('Solo entered library')
  await settleReading(solo,'common',1,true)
  await wait(4300)
  await settleReading(solo,'common',3,true)
  await screenshot(solo,'library')
  await door(solo,'exit','campus')
  await door(solo,'lab','lab')
  note('Solo entered lab')
  await review(solo,'bench',1)
  await publish(solo)
  await check(solo,'reports',1)
  await screenshot(solo,'lab')
  note('Solo research published')
  if (process.env.LIFE_BROWSER_SOLO==='1') {
    console.log('Solo rehearsal completed')
  } else {
    const prior=await state(solo)
    const soloSession=await solo.context().storageState()
    await solo.context().close()
    const a=await newPage(50), b=await newPage(50)
    await enter(a,'Jiang Yu')
    const shared=await invite(a)
    await enter(b,'Zhou Xiao',shared)
    await check(a,'online',2)
    await check(b,'online',2)
    await borrow(a,'dormDesk','shade')
    await press(a,'j')
    await click(a,'Invite','invited')
    await dismiss(a)
    await press(b,'j')
    await click(b,'Join project team','joinedTeam')
    await dismiss(b)
    assert.equal((await state(a)).team,(await state(b)).team)
    await press(b,'t')
    await press(a,'t')
    await a.getByLabel('Chat message').fill('Meet at the lake')
    await click(a,'Send')
    await seen(b,'Meet at the lake')
    await dismiss(b)
    await dismiss(a)
    const outdoors=async p=>{
      await door(p,'exit','campus')
      await walk(p,stations.sunny,1.8)
    }
    await Promise.all([outdoors(a),outdoors(b)])
    note('Pair arrived at lake')
    await screenshot(a,'lake')
    await Promise.all([watchReadings(a),watchReadings(b)])
    await sharedReading(a,b,'sunny',1)
    await sharedReading(a,b,'shade',2)
    await sharedReading(b,a,'sunny',3)
    await sharedReading(b,a,'shade',4)
    note('Shared sampling latency in ms',result.latency)
    await door(a,'lab','lab')
    await review(a,'bench',1)
    await publish(a)
    await check(b,'reports',1)
    await press(b,'t')
    await b.getByLabel('Chat scope').selectOption('team')
    await b.getByLabel('Chat message').fill('I see our exhibit')
    await press(a,'t')
    await click(b,'Send')
    await seen(a,'I see our exhibit')
    await dismiss(a)
    await dismiss(b)
    await walk(b,stations.exhibit,1.8)
    await use(b,'exhibit')
    await b.getByRole('heading',{name:'Yonghuai Lake microclimate',exact:true}).waitFor({state:'visible'})
    await screenshot(b,'exhibition')
    await dismiss(b)
    await use(b,'running')
    await click(b,'Start lake run','runStarted')
    for(let i=0;i<runRoute.length;i++) {
      if (Number((await state(b)).leg)>i) continue
      await walk(b,runRoute[i],1.50,i)
      if(i<runRoute.length-1)await check(b,'leg',i+1)
    }
    await check(b,'ack','runFinished')
    await check(b,'runs',1)
    note('Pair published, viewed exhibition, and completed a lake lap')
    await enter(b,'Zhou Xiao',shared)
    await check(b,'runs',1)
    await check(b,'samples',4)
    const sharedPrior=await state(a)
    const aSession=await a.context().storageState(), bSession=await b.context().storageState()
    await Promise.all([a.context().close(),b.context().close()])
    const time=7*1440*GAME_MINUTE_MS
    await stopWorker()
    await startWorker(time)
    const resumedSolo=await newPage(0,soloSession)
    await enter(resumedSolo,'Lin He',soloLink)
    await check(resumedSolo,'reports',1)
    await check(resumedSolo,'published',true)
    const after=await state(resumedSolo)
    assert(Number(after.time)-Number(prior.time)>=7*1440-1)
    assert.equal(after.scene,prior.scene)
    await resumedSolo.context().close()
    const resumedA=await newPage(0,aSession)
    await enter(resumedA,'Jiang Yu',shared)
    await check(resumedA,'team',sharedPrior.team)
    await check(resumedA,'samples',4)
    await check(resumedA,'reports',1)
    await resumedA.context().close()
    const resumedB=await newPage(0,bSession)
    await enter(resumedB,'Zhou Xiao',shared)
    await check(resumedB,'runs',1)
    await check(resumedB,'samples',4)
    result.offlineDays=(Number(after.time)-Number(prior.time))/1440
    result.elapsedMs=Date.now()-before
    await writeFile(new URL('browser-result.json',folder),JSON.stringify(result,null,2))
    assert(result.latency.every(value=>value>=80 && value<=250),'Actor updates took over 250 ms with 100 ms RTT')
    note('Passed both studies, private resume, persistent reports, chat, and running',result)
  }
  assert.deepEqual(problems,[])
} catch(error) {
  for (const [i,p] of pages.entries()) if(!p.isClosed()) {
    try {note('Browser '+i+' location',await state(p));note('Entry status',await p.locator('#entrance-status').textContent());await screenshot(p,'failed-'+i)}catch{}
  }
  throw error
} finally {
  await browser?.close()
  await stopWorker()
  await rm(storage,{recursive:true,force:true})
}
