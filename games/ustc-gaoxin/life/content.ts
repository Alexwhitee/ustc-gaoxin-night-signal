import campusMap from '../maps/campus.json'

export const map = campusMap.map
export const LIFE_VERSION = 2
export const LIFE_LAYOUT = 2
export const CAPACITY = 100
export const RESUME_MS = 90_000
export const STEP_MS = 50
export const GAME_MINUTE_MS = 2_000

export const scenes = ['campus', 'dorm', 'canteen', 'library', 'lab'] as const
export type Scene = typeof scenes[number]
export type Language = 'zh' | 'en'
export type Label = { zh: string; en: string }
export const label = (zh: string, en: string): Label => ({ zh, en })
export const sceneNames = {
  campus: label('高新校区', 'Gaoxin campus'),
  dorm: label('学生公寓', 'Student residence'),
  canteen: label('学生食堂', 'Dining hall'),
  library: label('图书教育中心', 'Library and Education Center'),
  lab: label('学科楼 · 工位', 'Academic building · lab'),
}
export type Point = { scene: Scene; x: number; y: number }
export type Pose = Point & { yaw: number }
const point = (scene: Scene, x: number, y: number): Point => ({ scene, x, y })

const outside = (x: number,y: number) => point('campus',x,-y)
export const doors = {
  dorm: outside(24,75),
  canteen: outside(26,68),
  library: outside(51,61),
  lab: outside(58,65),
}
export const insideDoor = { x: 0, y: -7.05 }
export const spawn: Pose = { ...point('dorm', 0, -5.6), yaw: 0 }

export type Subject = 'shade' | 'quiet'
export const subjects = {
  shade: {
    title: label('永怀湖微气候', 'Yonghuai Lake microclimate'),
    question: label('相同时间的日照和树荫，哪里更凉？', 'At the same time, which is cooler: the sunny bank or the shade?'),
    sides: [label('日照岸边', 'Sunny bank'), label('树荫岸边', 'Shaded bank')],
    unit: '°C',
  },
  quiet: {
    title: label('图教中心的自习环境', 'Library study spaces'),
    question: label('哪个座位区更安静？在相同时段比较两处读数。', 'Which seating area is quieter? Compare readings taken at the same time.'),
    sides: [label('交流区', 'Common seats'), label('安静区', 'Quiet seats')],
    unit: 'dB',
  },
} as const

export type Station = Point & {
  name: Label
  kind: 'rest' | 'practice' | 'food' | 'table' | 'course' | 'locker' | 'sample' | 'review' | 'meeting' | 'board' | 'run'
  subject?: Subject
  side?: 0 | 1
}
export const stations = {
  bunk: { ...point('dorm', -4.25, 1.75), name: label('休息', 'Rest'), kind: 'rest' },
  dormDesk: { ...point('dorm', 4.15, 1.4), name: label('自习桌', 'Study desk'), kind: 'practice' },
  counter: { ...point('canteen', 0, 5.1), name: label('取餐', 'Pick up a meal'), kind: 'food' },
  windowTable: { ...point('canteen', -2.25, -2), name: label('靠窗餐桌', 'Window table'), kind: 'table' },
  hallTable: { ...point('canteen', 2.25, -2), name: label('长餐桌', 'Common table'), kind: 'table' },
  classroom: { ...point('library', 0, 5.25), name: label('方法实训', 'Methods workshop'), kind: 'course' },
  readingDesk: { ...point('library', -4.5, 0.7), name: label('自习席', 'Study seat'), kind: 'practice' },
  loan: { ...point('lab', -4.2, 3.1), name: label('器材架', 'Equipment shelf'), kind: 'locker' },
  bench: { ...point('lab', 4.05, 1), name: label('数据复核工位', 'Analysis bench'), kind: 'review' },
  panel: { ...point('lab', 0, 5.9), name: label('组会桌', 'Group meeting table'), kind: 'meeting' },
  exhibit: { ...outside(54,59), name: label('校园成果展板', 'Campus exhibition'), kind: 'board' },
  sunny: { ...outside(43,52), name: subjects.shade.sides[0], kind: 'sample', subject: 'shade', side: 0 },
  shade: { ...outside(43,59), name: subjects.shade.sides[1], kind: 'sample', subject: 'shade', side: 1 },
  common: { ...point('library', 4.45, -3), name: subjects.quiet.sides[0], kind: 'sample', subject: 'quiet', side: 0 },
  quiet: { ...point('library', 4.45, 4.5), name: subjects.quiet.sides[1], kind: 'sample', subject: 'quiet', side: 1 },
  running: { ...outside(47,59), name: label('永怀湖跑步社', 'Yonghuai Lake running club'), kind: 'run' },
} satisfies Record<string, Station>
export type StationId = keyof typeof stations

export const runRoute = [
  outside(49,48), outside(38,48), outside(27,49),
  outside(25,58), outside(25,74), outside(33,80),
  outside(43,80), outside(46,70), outside(47,59),
]

export const NPC_FIRST = CAPACITY + 1
export const residents = [
  { id: 'yu', name: label('小俞', 'Yu'), morning: point('dorm', 3, -1), study: point('library', -3.0, 2.1), evening: point('dorm', 2, 1) },
  { id: 'ning', name: label('宁宁', 'Ning'), morning: point('dorm', -2, 1), study: point('lab', 2.1, 2.0), evening: outside(46,58) },
  { id: 'xiao', name: label('周晓', 'Zhou Xiao'), morning: point('library', 2.3, 4.2), study: point('library', 2.2, 2.4), evening: point('lab', 1.8, 3.9) },
  { id: 'rui', name: label('林睿', 'Lin Rui'), morning: point('lab', -2.3, 1), study: outside(43,54), evening: point('lab', 3.1, 4.0) },
  { id: 'yao', name: label('姚佳', 'Yao Jia'), morning: point('library', -3, 1.3), study: point('lab', 2.2, -1.5), evening: outside(54,60) },
  { id: 'teacher', name: label('方老师', 'Dr. Fang'), morning: point('library', -1.9, 4.25), study: point('library', -1.9, 4.25), evening: point('lab', -1.8, 4.45) },
  { id: 'runner', name: label('季桐', 'Ji Tong'), morning: outside(43,56), study: point('library', 2.7, -1.6), evening: outside(46,59) },
  { id: 'staff', name: label('食堂师傅', 'Kitchen staff'), morning: point('canteen', -4.7, 5.05), study: point('canteen', -4.7, 5.05), evening: point('canteen', 4.7, 5.05) },
] as const

export const events = [
  { id: 'methods', title: label('方法实训', 'Methods workshop'), at: [600, 960], length: 55, scene: 'library' },
  { id: 'dining', title: label('正餐供应', 'Meal service'), at: [660, 1020], length: 180, scene: 'canteen' },
  { id: 'meeting', title: label('公开组会', 'Open group meeting'), at: [1170], length: 65, scene: 'lab' },
  { id: 'run', title: label('湖岸集合', 'Lakeside run'), at: [1230], length: 80, scene: 'campus' },
] as const
export type CampusTime = { total: number; day: number; minute: number }
export function timeOf(epoch: number, now: number): CampusTime {
  const total = Math.max(0, Math.floor((now - epoch) / GAME_MINUTE_MS))
  return { total, day: Math.floor(total / 1440) + 1, minute: total % 1440 }
}
export function isOpen(id: typeof events[number]['id'], time: CampusTime) {
  const event = events.find(e => e.id === id)!
  return event.at.some(n => time.minute >= n && time.minute < n + event.length)
}
export function weatherOn(day: number) {
  if(day===1)return 'sun'
  const n = ((Math.imul(day, 48271) >>> 0) % 31)
  return n <= 5 ? 'rain' : n > 22 ? 'cloud' : 'sun'
}
export type Recommendations = Partial<Record<Subject,0|1>>
export function residency(index: number, time: CampusTime, evidence: Recommendations = {}): Pose {
  const npc = residents[index]
  const { minute } = time
  let position: Point
  if (index === 7) position = npc.study
  else if (minute < 430 || minute >= 1350) position = point('dorm', -4 + (index % 4) * 2.6, 1 + (index >= 4 ? 3.0 : 0))
  else if (index === 5 && isOpen('meeting', time)) position = npc.evening
  else if (index === 6 && isOpen('run', time)) position = (evidence.shade === 0 ? stations.sunny : stations.shade)
  else if (isOpen('dining', time) && index !== 5) position = point('canteen', index % 2 === 0 ? -2.25 : 2.25, -2 + (index % 3 - 1) * 1.45)
  else if (isOpen('methods', time) && index <= 5) position = point('library', -3.1 + (index % 3) * 2.4, index === 5 ? 4.15 : 0.1 + (index % 2) * 2.2)
  else position = minute < 690 ? npc.morning : minute < 1150 ? npc.study : npc.evening
  if (position.scene === 'library' && minute >= 690 && minute < 1150 && !isOpen('methods',time) && evidence.quiet!==undefined && index < 5) {
    position = point('library',3.43-(index%2)*.8,(evidence.quiet===1?3.4:-3.1)+(index%3-1)*.71)
  }
  return { ...position, yaw: position.scene === 'campus' ? 0.8 : -0.45 }
}
