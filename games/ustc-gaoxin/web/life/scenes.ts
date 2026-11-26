import Phaser from 'phaser'
import { decodeRawMap, Game, RuleLibrary, snapshot, type Dir, type EntitySnap, type Frame, type MapData, type RawChunk, type WorldIndex } from '@openworld/engine'
import { loadBundle } from '@openworld/runtime/src/bundle.ts'
import { catalog, useGame } from '@openworld/runtime/src/game.ts'
import { WorldScene } from '@openworld/runtime/src/render/scene.ts'
import { NPC_FIRST, residents, runRoute, sceneNames, stations, type Language, type Point, type Pose, type Scene, weatherOn } from '../../life/content.ts'
import { furniture, targets } from '../../life/geometry.ts'
import type { PoseRecord } from '../../life/protocol.ts'

const T = 16
const shoreLamps = [
  [33, 48], [38, 48], [47, 48], [43, 53], [43, 58], [46, 58], [49, 58], [52, 58], [55, 58], [57, 58],
] as const
const roomX = 8, roomY = 9
const xy = (p: Point) => ({x:p.scene==='campus'?p.x:p.x+roomX,y:p.scene==='campus'?-p.y:roomY-p.y})
const paintX = (p: Point) => (xy(p).x+.5)*T
const paintY = (p: Point) => (xy(p).y+.5)*T

export type VisualPeer = PoseRecord & { id: string; name: string }
export const personName = (seat:number,lang:Language) => residents[seat-NPC_FIRST]?.name[lang]??''
const actorColors = ['#cd7056','#499190','#d49a48','#7b84aa','#718852','#9d6f8c','#5284b3','#a08763']

function studentSheets(scene: Phaser.Scene) {
  for (const [i,shirt] of actorColors.entries()) {
    const dir='own/life', sheet=`student-${i}.png`
    const key=dir+'/'+sheet
    if (!scene.textures.exists(key)) {
      const canvas=document.createElement('canvas')
      canvas.width=64
      canvas.height=88
      const ink=canvas.getContext('2d')!
      ink.imageSmoothingEnabled=false
      const skin=['#efbb8a','#d59972','#ebc1a8','#be875f'][i%4]
      const hair=['#222834','#3e302a','#53423a','#282d37'][i%4]
      for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        const x=col*16,y=row*22
        const r=(color:string,a:number,b:number,w:number,h:number)=>{
          ink.fillStyle=color
          ink.fillRect(x+a,y+b,w,h)
        }
        const step=row===1?2:row===3?-2:0
        r('#26353a',4+step,16,3,5);r('#26353a',9-step,16,3,5)
        r('#1b2a32',4+step,20,3,1);r('#1b2a32',9-step,20,3,1)
        r('#293339',2,10,12,8);r(shirt,3,10,10,7);r(skin,2,15,2,2);r(skin,12,15,2,2)
        r(hair,3,3,10,7);r(hair,5,2,7,2);r(skin,5,5,7,5)
        if(col===1){r(hair,4,4,9,6);r('#434746',5,11,6,6);r('#e3c295',7,12,2,1)}
        else{
          if(col!==3)r('#344047',7,6,1,1)
          if(col!==2)r('#344047',10,6,1,1)
          r('#f0ddd0',6,10,4,1);r('#6a574a',9,11,1,6)
        }
        if(i===5||i===7)r(hair,col===2?11:3,7,2,4)
      }
      scene.textures.addCanvas(key,canvas)?.setFilter(Phaser.Textures.FilterMode.NEAREST)
    }
    catalog().characters['student-'+i]={dir,sheet,cols:4,rows:4,idleRow:0,anchorY:21}
  }
}

function facing(yaw: number): Dir {
  if (Math.abs(Math.sin(yaw))>.71) return Math.sin(yaw)>0?'left':'right'
  return Math.cos(yaw)>0?'up':'down'
}
function actor(id: string,name: string,p: Pose,look: number): EntitySnap {
  return {...xy(p),id,name,look:'student-'+(look%actorColors.length),facing:facing(p.yaw),
    type:'actor/person/player',sprite:'actor/person/player',statuses:[],tags:['agent','person','player']}
}

const backgrounds = {dorm:0xdcc395,canteen:0xcbbda4,library:0xd7c7a5,lab:0xc4c9af}

class CampusScene extends WorldScene {
  private current?: Scene
  private art: Phaser.GameObjects.GameObject[] = []
  private captions: { text:Phaser.GameObjects.Text; point:Point }[]=[]
  private names=new Map<string,Phaser.GameObjects.Text>()
  private highlights?: Phaser.GameObjects.Graphics
  private frameAt=-Infinity
  private tick=0
  low=false

  constructor(private maps: Record<Scene,MapData>, private baseFrame: Frame, private language: Language) {
    super()
  }

  preload() {
    studentSheets(this)
    super.preload()
  }

  private go(scene: Scene) {
    for(const a of this.art)a.destroy()
    this.art=[]
    this.captions=[]
    for(const a of this.names.values())a.destroy()
    this.names.clear()
    this.setMap(this.maps[scene])
    this.current=scene
    this.highlights=this.add.graphics().setDepth(-21)
    this.art.push(this.highlights)

    if(scene!=='campus')this.art.push(this.drawRoom(scene))
    for(const target of targets(scene)) {
      const {point}=target
      if(target.id==='exit')continue
      const name=target.kind==='station'?stations[target.id].name[this.language]:sceneNames[target.id][this.language]
      if(point.scene==='campus' && target.kind==='station') {
        const marker=this.add.graphics().setDepth(paintY(point)-1)
        const x=paintX(point),y=paintY(point)
        marker.fillStyle(0x3a5147).fillRect(x-4,y-11,8,10)
        marker.fillStyle(0xf1c77e).fillRect(x-3,y-10,6,3)
        marker.fillStyle(0xd4c3a4).fillRect(x-2,y-5,3,1)
        this.art.push(marker)
      }
      if(target.kind==='door' && point.scene==='campus'){
        const step=this.add.graphics().setDepth(paintY(point)-12)
        const x=paintX(point),y=paintY(point)
        step.fillStyle(0x655344).fillRect(x-7,y-5,14,10)
        step.fillStyle(0xd1aa74).fillRect(x-5,y-4,10,2)
        step.fillStyle(0xf8d99e).fillRect(x-2,y-.5,4,2)
        this.art.push(step)
      }
      const caption=this.add.text(paintX(point),paintY(point)-(scene==='campus'?15:10),name,{
        fontFamily:'system-ui, sans-serif',fontSize:'7px',color:'#f8f0d4',backgroundColor:'#1c332cf0',
        padding:{x:4,y:2},
      }).setOrigin(.5,1).setDepth(1e5+1).setResolution(2)
      this.art.push(caption)
      this.captions.push({text:caption,point})
    }
  }

  private drawRoom(scene: Exclude<Scene,'campus'>) {
    const key='life-room:'+scene
    if(this.textures.exists(key))return this.add.image(0,0,key).setDepth(-25).setOrigin(0)
    const g=this.add.graphics()
    const rect=(color:number,x:number,y:number,w:number,h:number) => g.fillStyle(color).fillRect(Math.round(x),Math.round(y),w,h)
    rect(backgrounds[scene],16,16,15*T,17*T)
    for(let y=1;y<=17;y++)for(let x=1;x<=15;x++){
      const shift=(x*7+y*11)%8
      rect(shift<3?0xead6aa:shift===5?0xc3b49e:backgrounds[scene],x*T,y*T,T-1,T-1)
      if(shift<2)rect(0xf4dfb5,x*T+8,y*T+4,4,1)
    }
    rect(0x7a6251,16,16,240,13)
    rect(0xc69773,16,29,240,4)
    for(const x of [42,113,184]){
      rect(0x4f615a,x,16,34,10);rect(0xa7bb9f,x+2,17,30,6);rect(0xd3dcb8,x+15,17,2,6)
    }
    if(scene==='dorm'||scene==='library'){
      rect(0x718f7b,98,130,76,64);rect(0x829e81,101,133,70,58)
      for(let i=0;i<5;i++)rect(0xa9b697,109+i*11,160,5,5)
    }
    if(scene==='library'||scene==='lab'){
      rect(scene==='lab'?0x728f86:0x467063,95,32,82,22)
      rect(0xc4ceb6,104,39,44,2);rect(0xddd2a4,121,45,46,2)
    }
    for(const [x,y,w,l] of furniture[scene]){
      const left=(x-w/2+roomX+.5)*T,top=(roomY-y-l/2+.5)*T,width=w*T,height=l*T
      const bed=scene==='dorm' && x<-5
      rect(0x6b6557,left-1,top+4,width+2,height+3)
      rect(0x795c46,left,top,width,height)
      rect(bed?0x709791:scene==='lab'?0x84a291:0xbd8e62,left+2,top+2,width-4,height-5)
      rect(0xe1b984,left+2,top+2,width-4,1)
      if(bed){rect(0xe6d7b7,left+4,top+5,width-9,8);rect(0xcba989,left+3,top+height-15,width-6,10)}
      else if(scene==='canteen'){
        for(let i=0;i<Math.min(9,Math.floor(width/7));i++){
          rect(0xd9be8b,left+4+Math.floor(i*(width-8)/Math.min(9,Math.floor(width/7))),top+6,5,4)
        }
      }else if(w>1){
        rect(0x385652,left+5,top+6,11,7);rect(0x96b4a4,left+7,top+7,7,3);rect(0xd2ba95,left+6,top+14,10,3)
      }else for(let i=0;i<Math.ceil(l);i++)rect(0xd5c2a0,left+4,top+5+8*i,5,3)
    }
    const x=paintX({scene,x:0,y:-7}),y=paintY({scene,x:0,y:-7})
    rect(0x58694f,x-11,y-4,22,14);rect(0xc2af84,x-8,y+1,16,2)
    g.generateTexture(key,17*T,19*T)
    g.destroy()
    return this.add.image(0,0,key).setDepth(-25).setOrigin(0)
  }

  show(p: Pose,peers: Map<string,VisualPeer>,now: number,time: number,leg: number,focus: Point|undefined,reduced:boolean,ownName:string,seat:number) {
    if (this.current!==p.scene) this.go(p.scene)
    if (now-this.frameAt<48)return
    this.frameAt=now
    const self=actor('player',ownName,p,seat)
    const people: EntitySnap[]=[self]
    const candidates: {peer:VisualPeer;entity:EntitySnap;distance:number}[]=[]
    for(const peer of peers.values()){
      const distance=Math.hypot(peer.x-p.x,peer.y-p.y)
      if(distance>25)continue
      const entity=actor(peer.id,peer.name,{...peer,scene:p.scene},peer.seat)
      people.push(entity)
      if(distance<=5 && peer.name && (!this.low || peer.seat>=NPC_FIRST))candidates.push({peer,entity,distance})
    }
    candidates.sort((a,b)=>a.distance-b.distance)
    for(const [id,label] of this.names) {
      if (peers.has(id)) label.setVisible(false)
      else {label.destroy();this.names.delete(id)}
    }
    for(const {peer,entity} of candidates.slice(0,5)){
      let name=this.names.get(peer.id)
      if(!name) {
        name=this.add.text(0,0,peer.name,{fontSize:'8px',fontFamily:'system-ui',color:'#fff6df',
          stroke:'#182820',strokeThickness:2}).setOrigin(.5,1).setDepth(1e5).setResolution(2)
        this.names.set(peer.id,name)
      } else if(name.text!==peer.name)name.setText(peer.name)
      name.setPosition((entity.x+.5)*T,(entity.y+.5)*T-21).setVisible(true)
    }
    for(const {text,point} of this.captions){
      const distance=Math.hypot(p.x-point.x,p.y-point.y)
      text.setVisible(!!ownName && distance<(p.scene==='campus'?3.7:6))
    }

    const mark=this.highlights!
    mark.clear()
    mark.lineStyle(1,0xf9df8c,.71).strokeEllipse(paintX(p),paintY(p)+3,13,6)
    if(focus && focus.scene===p.scene)mark.lineStyle(1,0xf8e3a3,.95).strokeRect(paintX(focus)-7,paintY(focus)-7,14,14)
    if(p.scene==='campus' && leg>=0 && runRoute[leg]){
      const next=runRoute[leg]
      mark.fillStyle(0xeac965,.36).fillCircle(paintX(next),paintY(next),13)
      mark.lineStyle(2,0xffe695).strokeCircle(paintX(next),paintY(next),13)
    }
    const hour=(time%1440)/60
    this.applyFrame({...this.baseFrame,map:p.scene,tick:++this.tick,
      calendar:{day:Math.floor(time/1440)+1,hour,minute:time%60,weather:reduced||this.low?'sun':campusWeather(time)},
      player:{...this.baseFrame.player,...xy(p),facing:self.facing},hour,entities:people})
  }
}

const campusWeather = (time:number) => weatherOn(Math.floor(time/1440)+1)

export class LifeView {
  private constructor(private scene:CampusScene){}
  static async create(host: HTMLElement,lang: Language) {
    const data=async <T>(path:string):Promise<T>=>{
      const response=await fetch(path)
      if(!response.ok)throw new Error('Campus world did not load')
      return await response.json() as T
    }
    const [game,index,raw]=await Promise.all([loadBundle('./game/'),data<WorldIndex>('./game/world/index.json'),
      data<RawChunk>('./game/world/maps/campus.json')])
    useGame(game)
    const outdoor=decodeRawMap({...raw.map,portals:[]},game.terrainChars)
    outdoor.lights=shoreLamps.map(([x,y])=>({x,y,w:5,h:5,color:'#eab879',strength:.54,when:'night',shape:'glow'}))
    const maps={campus:outdoor} as Record<Scene,MapData>
    for(const id of ['dorm','canteen','library','lab'] as const) {
      const rows=Array.from({length:19},(_,y)=>y===0?'X'.repeat(17):y===18?'XXXXXXXXDXXXXXXXX':'X'+'f'.repeat(15)+'X')
      maps[id]=decodeRawMap({id,name:sceneNames[id],width:17,height:19,kind:'interior',light:'indoor',rows,portals:[]},game.terrainChars)
    }
    const engine=Game.create({...index,npcs:[],quests:[],steps:[]},game.ontology(),new RuleLibrary(game.rules))
    engine.loadChunk({map:outdoor,entities:[]})
    const scene=new CampusScene(maps,snapshot(engine.engine),lang)
    const view=new LifeView(scene)
    await new Promise<void>(resolve=>{
      scene.hooks={onReady:resolve,onFrame:()=>{},onFx:()=>{}}
      new Phaser.Game({type:Phaser.CANVAS,parent:host,scene:[scene],pixelArt:true,
        backgroundColor:'#1a2a20',audio:{noAudio:true},input:{keyboard:false},
        scale:{mode:Phaser.Scale.RESIZE,width:innerWidth,height:innerHeight}})
    })
    return view
  }
  draw(...params: Parameters<CampusScene['show']>) {this.scene.show(...params)}
  quality(low:boolean) {this.scene.low=low}
}
