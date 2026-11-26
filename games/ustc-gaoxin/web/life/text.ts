import { GAME_MINUTE_MS, label, type Language } from '../../life/content.ts'
import type { Code, Failure } from '../../life/protocol.ts'

export const lang: Language = new URLSearchParams(location.search).get('lang')==='en'?'en':'zh'
export const tr = (zh: string,en: string) => lang==='en'?en:zh
export const hh = (minute: number) => `${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`
export const timeText = (total: number) => tr(`第 ${Math.floor(total/1440)+1} 天 · ${hh(total%1440)}`,`Day ${Math.floor(total/1440)+1} · ${hh(total%1440)}`)
export const sampleTime = (total: number) => tr(`第 ${Math.floor(total/1440)+1} 天 ${hh(total%1440)}`,`D${Math.floor(total/1440)+1} ${hh(total%1440)}`)
export const minuteNow = (epoch: number,now: number) => Math.max(0,Math.floor((now-epoch)/GAME_MINUTE_MS))
export const codes: Record<Code,ReturnType<typeof label>> = {
  ok:label('',''),duplicate:label('这项操作已处理。','This action was already processed.'),
  near:label('靠近操作点再试。','Move closer to the interaction point.'),
  closed:label('这场活动还没开始，地图上有下一场时间。','This event is closed. Check the map for the next session.'),
  rested:label('休息了一会，精力回来了。','A short rest restored your energy.'),
  wait:label('稍后再来一次。','Give it a moment before trying again.'),
  snack:label('吃了点东西，饱腹感增加。','The snack filled you up a little.'),
  tray:label('已经取餐。找张桌子坐下。','You have your tray. Take it to a table.'),
  eat:label('这顿饭吃得很舒服。','You finished your meal.'),
  noTray:label('先在取餐台领一份正餐。','Collect a tray from the meal counter first.'),
  needsFood:label('先吃点东西或休息一会。','Get something to eat or take a rest first.'),
  learned:label('掌握了配对采样，复核花费的精力更少。','You learned paired sampling. Analysis now takes less energy.'),
  badPair:label('每一对要来自同一天的相近时段，A、B 各一条。','Each pair needs one A and one B reading from a similar time on the same day.'),
  gear:label('设备已借出。两个测点已标在地图上。','Equipment collected. Both stations are marked on your map.'),
  sampled:label('样本已存入小组课题。','Your reading is saved to the team project.'),
  sameRead:label('这里刚量过，先去另一个点。','You just measured here. Visit the other station first.'),
  noGear:label('在器材架或宿舍自习桌选择对应课题。','Choose this project at the equipment shelf or your dorm desk.'),
  fullSamples:label('样本表已满，可以开始复核。','Your sampling sheet is full. Start the analysis.'),
  reviewed:label('复核通过。到组会桌展示成果。','Analysis accepted. Present it at the meeting table.'),
  wrongAnswer:label('这个判断与所选读数不符。再看一次两侧的平均值。','That conclusion differs from the readings. Compare the two averages again.'),
  needReview:label('先在工位或宿舍自习桌复核四条样本。','Review four readings at the lab bench or your dorm desk first.'),
  published:label('成果已经挂到校园展板。','Your work is now on the campus exhibition board.'),
  already:label('这项活动已经开始或完成。','This activity has already started or finished.'),
  runStarted:label('沿下一圈亮起的位置跑。','Run toward the next illuminated marker.'),
  runFinished:label('完成绕湖跑。成绩已保存。','Lake run complete. Your time is saved.'),
  met:label('一起坐了一会。下次遇见会记得。','You spent a moment together. They will remember it.'),
  invited:label('邀请已发出。对方可在「课题」接受。','Invitation sent. Your partner can accept in Projects.'),
  joinedTeam:label('已加入课题小组。','You joined the project team.'),
  teamFull:label('课题小组已经有四人。','This project team has four members.'),
  missingInvite:label('当前没有这条邀请。','This invitation is unavailable.'),
  retry:label('保存失败，请再试一次。','The change could not be saved. Try again.'),
  partner:label('先完成练习，在这里取一条读数，再请搭档代测另一侧。','Finish the practice, record a reading here, then ask your partner for the other side.'),
  activeProject:label('请先完成当前有样本的课题，再加入另一组。','Finish your current sampled project before joining another group.'),
  rate:label('等片刻再操作。','Wait a moment between actions.'),
}
export const failure: Record<Failure,string> = {
  version:tr('更新了客户端，请刷新页面。','Refresh for the current client version.'),
  full:tr('100 个席位已满。释放席位后可以重进。','All 100 seats are occupied. Try again when one opens.'),
  room:tr('这个邀请无法打开校园。','This invite does not open a campus.'),
  invalid:tr('请先填写称呼。','Enter a display name first.'),
  unavailable:tr('房间暂时不可用。','The world is temporarily unavailable.'),
}
