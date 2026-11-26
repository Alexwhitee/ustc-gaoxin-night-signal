export const repository = 'https://github.com/Alexwhitee/ustc-gaoxin-night-signal'

export const commands = {
  setup: `git clone ${repository}.git
cd ustc-gaoxin-night-signal
npm ci
npm run campus:build
npm run campus:start`,
  verify: 'npm run campus:check',
  host: 'GAOXIN_ORIGIN=https://game.example.org npm run campus:start',
}

export const content = {
  'zh-CN': {
    brand: '午夜广播',
    locale: '简体中文',
    campus: '中科大高新校区 · 像素 RPG',
    heading: '午夜广播',
    summary: '图教中心的发射机关了，耳机里却还有声音。去永怀湖追查信号，也可以叫上朋友，一起把电台调回来。',
    guide: '使用手册',
    play: '开始单人试玩',
    source: 'GitHub 源码',
    skip: '跳到正文',
    navigation: '主导航',
    language: '切换语言',
    heroAlt: '像素绘制的校园地图，永怀湖与图教中心隔步道相望',
    heroCaption: '永怀湖与图书教育中心',
    experience: '在高新校区玩什么',
    gameplayAlt: '实际游戏画面，角色站在图书教育中心入口前，左上角显示校园小地图',
    gameplayCaption: '游戏实机画面 · 图教中心入口',
    features: [
      ['走进像素校园', '从图教中心出发，沿永怀湖散步。校园主路连接着四个校门、食堂、教学区和体育馆。'],
      ['调查午夜怪谈', '走进电台接下委托，在湖边寻找线索，学会调频脉冲。单人存档保存在浏览器里。'],
      ['和朋友一起解谜', '用邀请链接进入 2–6 人房间。队友可以同屏走动、文字聊天、踩感应板和分工破译录音。'],
    ],
    next: '运行游戏与好友房间',
    footer: '基于 OpenWorld。地图数据 © OpenStreetMap 贡献者 · ODbL 1.0。',
    guideTitle: '使用手册',
    guideIntro: '在浏览器试玩个人剧情，或在自己的电脑运行游戏并邀请朋友。',
    contents: '本页内容',
    sections: [
      ['play', '开始个人剧情', '在首页打开单人试玩，选择「新游戏」。用 WASD 或方向键走到图教中心入口，按 E 找林宁说话并调查线索。学会调频脉冲后，可按 Shift+1 施放。存档与当前浏览器和网址绑定。'],
      ['quickstart', '在本地运行', '准备 Git、npm 和 Node.js 22.12 或更新版本。运行以下命令，再访问 http://127.0.0.1:4180。首页会显示「个人剧情」和「好友房间」。', 'setup'],
      ['rooms', '邀请好友', '从运行中的游戏首页创建房间，填写昵称并复制邀请链接。两名玩家先同时站上广场感应板，再分工读取东岸录音和操作北岸调频台。短时断线可在 90 秒内恢复。房间进度和聊天存储在运行中的服务内存里。'],
      ['hosting', '部署异地联机', '将游戏的 Node 进程放在 HTTPS 反向代理后面，并将 /socket 的 WebSocket 升级请求转发给它。以下域名是示例，需换成自己的公开域名。项目介绍站上的试玩为静态单人版。', 'host'],
      ['source', '源码与验证', '游戏基于 OpenWorld。可运行校园检查命令验证地图、剧情、房间逻辑和类型。校园故事为虚构，地图由 OpenStreetMap 数据改编。', 'verify'],
    ],
  },
  en: {
    brand: 'Night Signal',
    locale: 'English',
    campus: 'USTC Gaoxin Campus · Pixel RPG',
    heading: 'Night Signal',
    summary: 'The library transmitter is off, but the headphones still pick up a signal. Trace it to Yonghuai Lake, or bring friends and tune the station back in.',
    guide: 'Guide',
    play: 'Play the solo story',
    source: 'GitHub source',
    skip: 'Skip to content',
    navigation: 'Main navigation',
    language: 'Language',
    heroAlt: 'Pixel illustration of Yonghuai Lake and the library along the campus paths',
    heroCaption: 'Yonghuai Lake and the Library and Education Center',
    experience: 'What to play on campus',
    gameplayAlt: 'In-game view of a player by the library entrance with the campus minimap in the top left',
    gameplayCaption: 'In-game view · Library entrance',
    features: [
      ['Walk the pixel campus', 'Start at the library and follow Yonghuai Lake. The main paths connect all four gates, the canteens, academic buildings, and the sports hall.'],
      ['Follow the midnight signal', 'Take an assignment at the radio room, look for clues by the lake, and learn Signal Pulse. Your browser keeps solo saves.'],
      ['Solve puzzles with friends', 'Share an invitation for a private room with 2–6 players. Walk together, chat, stand on the sensors, and decipher a recording as a team.'],
    ],
    next: 'Run the game and friend rooms',
    footer: 'Built on OpenWorld. Map data © OpenStreetMap contributors · ODbL 1.0.',
    guideTitle: 'Player and hosting guide',
    guideIntro: 'Try the solo story in your browser, or run the full game on your computer and invite friends.',
    contents: 'On this page',
    sections: [
      ['play', 'Start the solo story', 'Open the solo demo and choose New Game. Use WASD or the arrow keys to enter the radio room through the library entrance. Press E to speak with Lin Ning and inspect clues. Once you learn Signal Pulse, cast it with Shift+1. Saves belong to your browser and site address.'],
      ['quickstart', 'Run locally', 'Install Git, npm, and Node.js 22.12 or later. Run the commands below, then open http://127.0.0.1:4180. The home screen offers the solo story and friend rooms.', 'setup'],
      ['rooms', 'Invite friends', 'Create a room from the running game, enter a nickname, and copy the invitation. Two players first activate the plaza sensors together. Then one reads the east-shore recorder while the other uses the north-shore console. A seat can reconnect within 90 seconds. Room progress and chat live in server memory.'],
      ['hosting', 'Host for remote players', 'Put the Node process behind an HTTPS reverse proxy and forward WebSocket upgrades on /socket. Replace the example domain with the public name of your game server. The demo on this site is a static build of the solo story.', 'host'],
      ['source', 'Source and verification', 'Night Signal uses OpenWorld. Run the campus check to validate map data, quest and room behavior, and TypeScript. The story is fictional and the layout is adapted from OpenStreetMap data.', 'verify'],
    ],
  },
}

commands.lifeSetup = 'npm ci\nnpm run campus:life:build\nnpm run campus:life:start'
commands.lifeBench = 'npm run campus:check\nnode --import tsx games/ustc-gaoxin/test/life-browser.mjs'

export const lifeContent = {
  'zh-CN': {
    brand: '高新日常',
    campus: '中国科学技术大学 · 高新校区',
    heading: '高新日常',
    summary: '从宿舍走到永怀湖。上课、一起吃饭，和同学做个小课题。一个人也能开校园，最多 100 人可在同一校园里活动。',
    play: '进入校园',
    original: '午夜广播',
    heroAlt: '高新校区生活模拟实机里的永怀湖与校园建筑',
    heroCaption: '游戏实机 · 永怀湖',
    gameplayAlt: '校园生活模拟实机里的学科楼组会区',
    gameplayCaption: '游戏实机 · 学科楼组会区',
    experience: '今天去哪儿',
    features: [
      ['按作息过一天', '到食堂取餐，去图教中心参加上午和下午的方法实训，晚上在湖岸和跑步社集合。'],
      ['把观察做成成果', '比较树荫和日照的温度，或研究两个自习区的噪声。在组会展示后，结论会挂到校园展板。'],
      ['一起生活，各自上线', '用邀请进入同一校园。最多 4 人共用一个课题，组员离线后样本仍可继续用。校园时间持续推进。'],
    ],
    next: '键盘操作与本地运行',
    guideIntro: '用桌面浏览器进入校园。打开地图看课表，用邀请链接和同学约同一个校园。',
    sections: [
      ['play','进入校园','创建校园，填一个称呼。用 WASD 或方向键走动。靠近门、桌子或人物时，按 E 互动。M 看地图和作息，J 看课题，T 打开聊天。'],
      ['quickstart','在本地运行','安装 Node.js 22.12 或更新版本与 Wrangler 4。运行命令后在桌面 Chrome 打开 http://127.0.0.1:4181/life.html。','lifeSetup'],
      ['rooms','邀请同学','按 I 复制邀请链接，从另一台电脑或不同浏览器档案打开。90 秒内保留原席位。以后用原链接和浏览器可回到同一档案，有空位即可进入。'],
      ['hosting','公网试玩','同学可以在桌面浏览器打开邀请链接，加入同一个校园。Cloudflare Workers 接收联机消息，Durable Objects 保存校园和角色进度。'],
      ['source','源码与验证','检查地图、课题、回座和持久存档。浏览器验收会用正常键鼠完成活动。地图数据 © OpenStreetMap 贡献者。','lifeBench'],
    ],
  },
  en: {
    brand: 'Gaoxin Campus Life',
    campus: 'University of Science and Technology of China',
    heading: 'Gaoxin Campus Life',
    summary: 'Walk from the residence to Yonghuai Lake. Take a class, meet for lunch, or run a study with friends. Start on your own or share one campus with up to 100 players.',
    play: 'Enter campus',
    original: 'Night Signal',
    heroAlt: 'Yonghuai Lake and nearby campus buildings in the game',
    heroCaption: 'In game · Yonghuai Lake',
    gameplayAlt: 'The campus lab and group meeting area during play',
    gameplayCaption: 'In game · Academic building lab',
    experience: 'Where are you going today?',
    features: [
      ['Find your own routine','Pick up a meal, take a methods workshop at the library, or meet the running club at the lake after dark.'],
      ['Turn observations into a study','Compare the temperature of sunny and shaded banks or measure two library seating areas. Present your results to put them on the campus exhibition board.'],
      ['Share a campus on your own schedule','Open the same invitation to meet on campus. Up to four people share a research project. Readings stay available when teammates log off, and the campus clock keeps going.'],
    ],
    next: 'Controls and local setup',
    guideIntro: 'Use a desktop browser to enter campus. Open the map for the schedule and share your invite when you want to meet someone.',
    sections: [
      ['play','Enter campus','Create a campus and pick a name. Move with WASD or the arrow keys. Use E at doors, tables, and people, M for map and schedule, J for projects, and T for chat.'],
      ['quickstart','Run locally','Install Node.js 22.12 or later and Wrangler 4. Run the commands and open http://127.0.0.1:4181/life.html in desktop Chrome.','lifeSetup'],
      ['rooms','Invite friends','Press I to copy your invitation. Open it on a second computer or browser profile. A seat is held for 90 seconds. You can use the original browser and invite to return to your profile whenever a seat is available.'],
      ['hosting','Play online','Classmates can open an invitation in a desktop browser to join the same campus. Cloudflare Workers handle the live connections and Durable Objects save world and player progress.'],
      ['source','Source and verification','Check maps, research, seat recovery, and persistent saves. Browser verification completes activities using keyboard and mouse controls. Map data © OpenStreetMap contributors.','lifeBench'],
    ],
  },
}
