/**
 * 「我们的一生」核心推演引擎
 *
 * 这个文件没有依赖、没有 Node / 小程序专有 API，
 * 因此可以同时被小程序端（离线灵感模式）和 Node 服务端（兜底 & AI 骨架）复用。
 *
 * 说明：
 * - 面相/气质解读只作文化娱乐与自我对话，不具科学依据。
 * - 年度规划是一份可修改的草案，不是预言。
 */

'use strict';

const DREAMS = [
  { id: 'home', label: '安一个家', short: '安家', char: '家' },
  { id: 'travel', label: '一起看世界', short: '旅行', char: '行' },
  { id: 'career', label: '做热爱的事业', short: '事业', char: '业' },
  { id: 'family', label: '把爱分给家人', short: '家人', char: '亲' },
  { id: 'children', label: '迎接新生命', short: '新生命', char: '生' },
  { id: 'create', label: '留下一点作品', short: '创作', char: '作' },
  { id: 'freedom', label: '更自由地生活', short: '自由', char: '风' },
  { id: 'health', label: '身心都健康', short: '健康', char: '身' },
  { id: 'company', label: '长久地陪伴', short: '陪伴', char: '伴' }
];

const DREAM_MAP = DREAMS.reduce(function (m, d) {
  m[d.id] = d;
  return m;
}, {});

const HORIZONS = [10, 20, 30];
const MAX_NAME = 10;
const MAX_CITY = 12;

const ARCHETYPES = [
  {
    id: 'mountain',
    name: '山岚',
    element: '山',
    title: '像雨后远山，先安静，后辽阔',
    face: '照片里的你，目光落得很稳，像雨后远山。眉宇间有一点不动声色的认真，笑起来时，整张脸会忽然软下来。',
    keywords: ['沉稳', '长情', '行动派'],
    strengths: '你习惯先把事情做好，再谈感受。遇到风浪时，你是那个先把船稳住的人。',
    blindspot: '不太擅长求助，容易把「我能行」变成「我只能自己扛」。',
    love: '你的爱是长灯，不喧哗，但会一直亮着。你更常用行动说「我在」。',
    role: '稳住底盘的人',
    shadow: '沉默'
  },
  {
    id: 'stream',
    name: '溪流',
    element: '水',
    title: '笑意比语言先到，柔软里有韧性',
    face: '眼神柔和，笑意比语言先到。轮廓里有一种容易让人放松的亲切，像春天刚化开的溪水。',
    keywords: ['温柔', '敏锐', '有韧性'],
    strengths: '你能听见别人没说出口的那半句话，也擅长把僵硬的气氛化开。',
    blindspot: '太会体谅，偶尔会把自己的需要排在最后。',
    love: '你爱一个人的方式，是把日常照顾得有温度。',
    role: '让家变软的人',
    shadow: '迁就'
  },
  {
    id: 'spark',
    name: '星火',
    element: '火',
    title: '眼里有光，像随时准备出发',
    face: '眼睛很亮，表情里有藏不住的劲。哪怕安静站着，也像随时准备出发。',
    keywords: ['热烈', '直接', '有感染力'],
    strengths: '你敢先迈出那一步，也擅长把沉闷的日子点亮。',
    blindspot: '情绪来得快，话有时比心更快。',
    love: '你爱得像一场篝火，靠近的人都会暖起来。',
    role: '推着日子向前的人',
    shadow: '急躁'
  },
  {
    id: 'moon',
    name: '月光',
    element: '月',
    title: '安静的外表，细密的湖心',
    face: '轮廓清朗，眼神有一点留白。你看起来安静，其实心里有一整片很细的湖。',
    keywords: ['细腻', '审美', '克制'],
    strengths: '你能看见别人忽略的细节，也愿意为一件小事反复打磨。',
    blindspot: '容易在心里演完一整场戏，却还没开口。',
    love: '你的爱藏在细节里：一盏灯、一杯水、一句刚好接住的话。',
    role: '把日子过出质感的人',
    shadow: '内耗'
  },
  {
    id: 'pine',
    name: '松木',
    element: '木',
    title: '不轻易动摇，年轮一直在长',
    face: '面部线条干净，表情克制，眼神里有一种不轻易动摇的定力。',
    keywords: ['理性', '可靠', '长期主义'],
    strengths: '你擅长做难而正确的事，也愿意为长远的结果延迟满足。',
    blindspot: '偶尔太相信逻辑，忘了关系需要一点不讲道理的温柔。',
    love: '你的爱像一棵树，不常移动，但年轮一直在长。',
    role: '做长期决定的人',
    shadow: '固执'
  },
  {
    id: 'tide',
    name: '潮汐',
    element: '潮',
    title: '表情舒展，心里有一片会呼吸的海',
    face: '表情舒展，眼神湿润，像刚退潮的海滩，留着温柔的光。',
    keywords: ['共情', '浪漫', '适应力'],
    strengths: '你能快速感知环境，也愿意为爱调整自己的形状。',
    blindspot: '边界感容易被「不想让你失望」磨薄。',
    love: '你爱得丰沛，愿意把生活过成一场有仪式的潮汐。',
    role: '让关系保持流动的人',
    shadow: '失守'
  }
];

const ARCHETYPE_MAP = ARCHETYPES.reduce(function (m, a, i) {
  a.index = i;
  m[a.id] = a;
  return m;
}, {});

const PAIR_LINES = {
  'mountain|mountain': '两座山并排站着，风来了一起挡，日落时各自有光。',
  'mountain|stream': '山给溪流以河道，溪流给山以回声。',
  'mountain|spark': '一个把火守住，一个把山点亮。',
  'mountain|moon': '山把月光留住，月光把山照软。',
  'mountain|pine': '两棵不同的树，根在地下慢慢缠在一起。',
  'mountain|tide': '山是岸，潮是信，一来一往就是日子。',
  'stream|stream': '两条河汇在一起，不争方向，只把彼此带远。',
  'stream|spark': '水遇见火，蒸汽升起来，日子就有了动静。',
  'stream|moon': '溪水映月，月落水心，安静里全是回声。',
  'stream|pine': '水绕过树，树替水挡风。',
  'stream|tide': '一条向内，一条向外，最后都回到同一片海。',
  'spark|spark': '两簇火靠得太近会烫，离得太远又暗，刚好最难。',
  'spark|moon': '火把夜点亮，月把火看柔。',
  'spark|pine': '火催着树长，树替火留一条退路。',
  'spark|tide': '火把潮水烧出光，潮水把火带回岸。',
  'moon|moon': '两片月光叠在一起，安静得能听见彼此。',
  'moon|pine': '月光落在松针上，理性也有被照亮的时候。',
  'moon|tide': '月引潮汐，潮汐替月说话。',
  'pine|pine': '两棵松树，各自向天，根却越扎越近。',
  'pine|tide': '树扎根，潮远行，一个守，一个带回远方。',
  'tide|tide': '两片潮水互相推着走，别把彼此淹没了。'
};

const TITLES = [
  { t: '山止川行', s: '不急着抵达，先把同行的路走成风景。' },
  { t: '风禾尽起', s: '日子一寸一寸长，爱也是。' },
  { t: '灯火山河', s: '外面是世界，回家是你们。' },
  { t: '松间明月', s: '安静的人，也有很深的回响。' },
  { t: '潮平岸阔', s: '把风浪走成并肩的证据。' },
  { t: '一屋两人', s: '最长的浪漫，是把普通的日子过下去。' },
  { t: '慢船去春', s: '慢一点，反而更靠近想去的地方。' },
  { t: '星野长明', s: '各自发光，也照亮同一片夜色。' },
  { t: '岁月为笺', s: '把往后的每一年，写成可以回看的信。' },
  { t: '草木有信', s: '不声张的陪伴，最经得起时间。' },
  { t: '长路当歌', s: '路还长，正好一起唱。' },
  { t: '人间朝暮', s: '所谓一生，不过许多个一起吃的晚饭。' }
];

const SOLO_TITLES = [
  { t: '自渡成舟', s: '先把自己送到想去的地方。' },
  { t: '山高水长', s: '一个人，也可以走得很辽阔。' },
  { t: '向光而生', s: '把日子过成自己喜欢的方向。' },
  { t: '松风入怀', s: '安静生长，自有回响。' },
  { t: '长夜有星', s: '你走的每一步，都算数。' },
  { t: '四季为邻', s: '照顾好自己，是最长的计划。' }
];

const PHASES = [
  { id: 'root', name: '扎根', line: '把生活的底盘搭稳', range: '把根扎进日常' },
  { id: 'grow', name: '生长', line: '向外走，也向内长', range: '让世界变大一点' },
  { id: 'build', name: '共建', line: '把「我」过成「我们」', range: '一起建造，一起承担' },
  { id: 'harvest', name: '丰收', line: '收获，也重新分配', range: '把经验变成底气' },
  { id: 'grace', name: '从容', line: '慢下来，仍然向前', range: '把时间还给生活' }
];

const PHASE_MAP = PHASES.reduce(function (m, p) {
  m[p.id] = p;
  return m;
}, {});

/* ------------------------------------------------------------------ */
/* 年度节拍：每个阶段 6 个，按 horizon 选择 2 / 4 / 6 个               */
/* ------------------------------------------------------------------ */

const BEATS = {
  root: [
    {
      theme: '把家安顿成喜欢的样子',
      keyword: '安顿',
      milestone: '一起挑一盏客厅的灯',
      focus: 'home',
      lesson: '家的样子没有标准答案，别把布置变成谁说了算的较量。',
      action: '各自写下三个「回到家最想看到的东西」，取交集。',
      tone: 'warm'
    },
    {
      theme: '把两个人的节奏跑顺',
      keyword: '节奏',
      milestone: '把每周三晚上留成只属于你们的晚饭',
      focus: 'relationship',
      lesson: '爱不是自动同步，节奏也要商量。',
      action: '定一个「无手机时段」，先坚持四周。',
      tone: 'calm'
    },
    {
      theme: '存下第一笔底气',
      keyword: '底气',
      milestone: '开一个只进不出的「未来账户」',
      focus: 'money',
      lesson: '安全感不能只靠爱，也要靠一点点可支配的余地。',
      action: '把每月收入的固定比例自动转入未来账户。',
      tone: 'clear'
    },
    {
      theme: '和彼此的家人重新认识',
      keyword: '来处',
      milestone: '分别陪对方的父母吃一顿不赶时间的长饭',
      focus: 'family',
      lesson: '亲密关系从来不只是两个人，也是两种来处的相遇。',
      action: '准备三个真正想了解对方家人的问题，而不是只聊天气。',
      tone: 'warm'
    },
    {
      theme: '把身体放回生活的中心',
      keyword: '身体',
      milestone: '一起完成一次年度体检',
      focus: 'health',
      lesson: '你们可以一起扛很多事，但身体不该永远排在最后。',
      action: '把睡眠、运动和体检各定一个具体时间。',
      tone: 'clear'
    },
    {
      theme: '把一件小事做久',
      keyword: '长性',
      milestone: '坚持一整年的周末早餐',
      focus: 'growth',
      lesson: '生活的质感，往往来自那些没有观众的小事。',
      action: '选一件十分钟能完成的小事，连续做三十天。',
      tone: 'calm'
    }
  ],
  grow: [
    {
      theme: '换一条更难但更想走的路',
      keyword: '转向',
      milestone: '为想做的事做一次小规模试水',
      focus: 'career',
      lesson: '换路不是逃跑，但需要比原地不动更具体的准备。',
      action: '用三个月做一个小实验，不急着辞职或 all-in。',
      tone: 'wind'
    },
    {
      theme: '让能力被看见',
      keyword: '被看见',
      milestone: '完成一个可以拿得出手的作品或项目',
      focus: 'career',
      lesson: '埋头做事很重要，抬头让别人知道你在做什么，也很重要。',
      action: '每月做一次公开分享，哪怕只有十个人看。',
      tone: 'clear'
    },
    {
      theme: '学会在关系里说不',
      keyword: '边界',
      milestone: '第一次不带愧疚地拒绝一件不想做的事',
      focus: 'relationship',
      lesson: '边界不是把人推开，而是让爱有可持续的距离。',
      action: '写下三条「可以商量」和三条「不能妥协」。',
      tone: 'rain'
    },
    {
      theme: '把生活半径扩大',
      keyword: '远方',
      milestone: '去一个没去过的城市住满一周',
      focus: 'travel',
      lesson: '旅行不会解决所有问题，但会提醒你们，生活不止一种过法。',
      action: '为下一次远行设一个具体日期和一笔专门的预算。',
      tone: 'wind'
    },
    {
      theme: '经历一次不同步',
      keyword: '磨合',
      milestone: '在一次真正的分歧后，重新坐下来把话说完',
      focus: 'relationship',
      lesson: '不同步不可怕，可怕的是一个人拼命追，另一个人沉默着退。',
      action: '约定一个「暂停—回来—再谈」的冲突规则。',
      tone: 'rain'
    },
    {
      theme: '一起做一件长期的事',
      keyword: '长期',
      milestone: '启动一件至少要做三年的事',
      focus: 'growth',
      lesson: '长期主义不是咬牙硬撑，是找到可以慢慢做的节奏。',
      action: '把这件事拆成一年内能完成的第一个里程碑。',
      tone: 'calm'
    }
  ],
  build: [
    {
      theme: '把家变成想回的地方',
      keyword: '归属',
      milestone: '让家里有一个两个人都喜欢的角落',
      focus: 'home',
      lesson: '家不是样板间，是你们可以卸下力气的地方。',
      action: '每人添一件只让自己舒服、不为客人看的东西。',
      tone: 'warm'
    },
    {
      theme: '把爱分给更多人',
      keyword: '扩容',
      milestone: '一起做一次持续的志愿行动',
      focus: 'value',
      lesson: '爱不只流向彼此，也会在更大的世界里找到回声。',
      action: '选一个你们都在意的议题，每月做一次具体的小事。',
      tone: 'warm',
      familyTheme: '认真讨论要不要成为父母',
      familyMilestone: '找一个安静的周末，认真聊一次关于孩子的真实想法',
      familyAction: '各写一封「我为什么想要 / 不想要」的信，交换后再聊。',
      familyLesson: '要不要孩子，不该由沉默和催促决定，而该由两个人诚实地回答。'
    },
    {
      theme: '一起扛一次压力',
      keyword: '同扛',
      milestone: '共同度过一次真正的难关',
      focus: 'relationship',
      lesson: '压力会放大关系里原本就有的东西，先站在同一边。',
      action: '列出各自最近最重的三件事，重新分工。',
      tone: 'rain'
    },
    {
      theme: '给生活做一次减法',
      keyword: '留白',
      milestone: '清掉一整个柜子不再需要的东西',
      focus: 'life',
      lesson: '拥有更多不一定更自由，留出空间才会。',
      action: '每个月设一天不消费、不安排、不赶路。',
      tone: 'clear'
    },
    {
      theme: '把父母也放进未来',
      keyword: '来处',
      milestone: '为父母做一次健康与生活的长期安排',
      focus: 'family',
      lesson: '父母会老，这是计划里不能回避的一页。',
      action: '了解父母的体检报告、医保和真实意愿。',
      tone: 'warm'
    },
    {
      theme: '做一件对别人有用的事',
      keyword: '利他',
      milestone: '用自己的能力帮到一群具体的人',
      focus: 'value',
      lesson: '被需要是一种成熟，但别把自己耗成别人的支点。',
      action: '选一件能持续一年、每月只花几小时的事。',
      tone: 'calm'
    }
  ],
  harvest: [
    {
      theme: '站到更大的舞台上',
      keyword: '舞台',
      milestone: '拿到一次真正重要的机会',
      focus: 'career',
      lesson: '机会来的时候，别先问自己配不配，先问自己准没准备好。',
      action: '把过去五年的成果整理成一份能讲清楚的档案。',
      tone: 'clear'
    },
    {
      theme: '把经验变成底气',
      keyword: '底气',
      milestone: '开始带人、分享或输出方法',
      focus: 'career',
      lesson: '真正的底气，不是什么都懂，是知道什么不必再证明。',
      action: '每月写一篇复盘，只写给自己看。',
      tone: 'calm'
    },
    {
      theme: '一次重要的告别',
      keyword: '告别',
      milestone: '和一个不再适合的身份郑重告别',
      focus: 'growth',
      lesson: '有些离开不是失去，是把位置让给更真实的生活。',
      action: '为这段经历写一封不寄出的告别信。',
      tone: 'rain'
    },
    {
      theme: '把喜欢的事做成事业',
      keyword: '作品',
      milestone: '让喜欢的事第一次带来稳定收入',
      focus: 'create',
      lesson: '热爱要活得久，也需要账本、边界和休息。',
      action: '算清楚这件事的成本、定价和最低可接受收入。',
      tone: 'clear'
    },
    {
      theme: '给后来的人撑一把伞',
      keyword: '传承',
      milestone: '认真带一个年轻人或后来者',
      focus: 'value',
      lesson: '你吃过的苦，若能变成别人的路标，就没有白吃。',
      action: '每月留两小时，回答一个后来者的问题。',
      tone: 'warm'
    },
    {
      theme: '一起完成一个多年的心愿',
      keyword: '如愿',
      milestone: '完成那个说了很多年的心愿',
      focus: 'travel',
      lesson: '心愿不是等有钱有闲才配开始，它需要一个被写下来的日期。',
      action: '把心愿拆成三步，先做第一步。',
      tone: 'wind'
    }
  ],
  grace: [
    {
      theme: '把时间还给自己',
      keyword: '从容',
      milestone: '学会拒绝一件不重要但很体面的事',
      focus: 'life',
      lesson: '时间不是挤出来的，是选出来的。',
      action: '清空一个长期占用周末的安排。',
      tone: 'calm'
    },
    {
      theme: '去住想住的地方',
      keyword: '旅居',
      milestone: '在一个喜欢的地方住满一个月',
      focus: 'travel',
      lesson: '理想的生活不必等到退休，可以先试住一小段。',
      action: '选一个城市，查清一个月生活的最低成本。',
      tone: 'clear'
    },
    {
      theme: '照顾身体这座老房子',
      keyword: '养护',
      milestone: '建立一套能坚持十年的身体习惯',
      focus: 'health',
      lesson: '接受身体的变化，不等于放弃对生活的掌控。',
      action: '把力量训练和平衡练习加入每周日程。',
      tone: 'calm'
    },
    {
      theme: '把故事讲给后来的人',
      keyword: '故事',
      milestone: '整理一本只属于你们的家庭相册或口述史',
      focus: 'create',
      lesson: '记住不是为了留住过去，是为了让后来的人知道从哪里来。',
      action: '每月录一段十分钟的口述，讲一件旧事。',
      tone: 'warm'
    },
    {
      theme: '学会告别与放下',
      keyword: '放下',
      milestone: '和一段旧遗憾和解',
      focus: 'growth',
      lesson: '从容不是没有遗憾，是带着遗憾也能好好吃饭、好好爱人。',
      action: '写下一件不再追问「如果当时」的事。',
      tone: 'rain'
    },
    {
      theme: '把爱过得安静',
      keyword: '长爱',
      milestone: '一起度过一个普通得不能再普通的清晨',
      focus: 'relationship',
      lesson: '爱到最后，不是轰轰烈烈，是有人记得你怕冷。',
      action: '每天说一次具体的感谢，不重复。',
      tone: 'calm'
    }
  ]
};

const BEAT_SUMMARIES = {
  // 扎根
  把家安顿成喜欢的样子: '先从一盏灯、一张桌子开始，把「回家」变成一件值得期待的事。',
  把两个人的节奏跑顺: '把忙乱的生活切出一块固定的留白，让两个人有机会好好说话。',
  存下第一笔底气: '不谈一夜暴富，只把每个月的余量一点点存成对未来的选择权。',
  和彼此的家人重新认识: '重新认识彼此的来处，也练习在两种家庭习惯之间找到自己的过法。',
  把身体放回生活的中心: '把睡眠、体检和运动从「以后」挪到今年的日程里。',
  把一件小事做久: '选一件没有掌声的小事，做久一点，让它成为生活的锚。',
  // 生长
  换一条更难但更想走的路: '先做一个小实验，确认这条路值得走，再决定要不要全力以赴。',
  让能力被看见: '把做过的事整理成一个可以拿出手的作品，让机会认得你们。',
  学会在关系里说不: '练习在不伤害关系的前提下，拒绝一件不想做的事。',
  把生活半径扩大: '离开熟悉的地方住几天，看看另一种生活，也看看彼此在陌生环境里的样子。',
  经历一次不同步: '允许一个人快一点、一个人慢一点，但别让沉默把距离拉大。',
  一起做一件长期的事: '找一件可以做三年的事，把热情变成可以重复的日常。',
  // 共建
  把家变成想回的地方: '把房子住成家：有一起挑的东西，也有各自可以躲进去的角落。',
  把爱分给更多人: '把注意力从两个人扩展到更大的世界，让爱有更多出口。',
  认真讨论要不要成为父母: '把「要不要」从沉默和催促里拿出来，认真听听彼此真实的答案。',
  一起扛一次压力: '难关不会因为相爱就绕开，但可以因为并肩而变得可承受。',
  给生活做一次减法: '清掉一些不再适合的东西，给真正想要的生活腾出位置。',
  把父母也放进未来: '把父母的老去放进计划里，不是咒他们老，是替未来的自己减少遗憾。',
  做一件对别人有用的事: '用自己的能力帮到具体的人，让「我们过得好」之外还有一点别的意义。',
  // 丰收
  站到更大的舞台上: '机会来了，先站上去，再慢慢长成配得上它的样子。',
  把经验变成底气: '把走过的弯路整理成方法，它会是下一段路的底气。',
  一次重要的告别: '有些东西该留在身后了。好好告别，才有力气往前走。',
  把喜欢的事做成事业: '让喜欢的事第一次带来收入，也第一次面对账本和边界。',
  给后来的人撑一把伞: '把经验交给后来的人，让一个人的路变成更多人的路标。',
  一起完成一个多年的心愿: '那个说了很多年的心愿，今年给它一个具体的日期。',
  // 从容
  把时间还给自己: '把日程表删掉几项，把时间还给真正想过的生活。',
  去住想住的地方: '去喜欢的地方住一段时间，不必等到退休，先试住一小段。',
  照顾身体这座老房子: '像维护一座老房子一样维护身体，定期检修，温柔使用。',
  把故事讲给后来的人: '把故事讲给后来的人听，让记忆不只留在照片里。',
  学会告别与放下: '和一段旧遗憾和解，把力气留给还在身边的人。',
  把爱过得安静: '把爱过得安静：一起吃饭，一起散步，记得对方怕冷。'
};

const BEAT_PATTERNS = {
  root: { 2: [0, 5], 4: [0, 1, 2, 5], 6: [0, 1, 2, 3, 4, 5] },
  grow: { 2: [0, 5], 4: [0, 1, 3, 5], 6: [0, 1, 2, 3, 4, 5] },
  build: { 2: [0, 5], 4: [0, 1, 2, 4], 6: [0, 1, 2, 3, 4, 5] },
  harvest: { 2: [0, 5], 4: [0, 1, 3, 5], 6: [0, 1, 2, 3, 4, 5] },
  grace: { 2: [0, 5], 4: [0, 1, 4, 5], 6: [0, 1, 2, 3, 4, 5] }
};

const FOCUS_LABELS = {
  home: '家',
  relationship: '关系',
  money: '钱与日常',
  family: '家人',
  health: '身心',
  growth: '成长',
  career: '事业',
  travel: '远方',
  life: '生活',
  value: '价值',
  create: '创作'
};

/* ------------------------------------------------------------------ */
/* 文本库                                                              */
/* ------------------------------------------------------------------ */

const PHASE_SUMMARIES = {
  root: [
    '这一年的任务不是跑得快，而是把生活的底盘放稳。慢一点没关系，方向对了，日子会自己长出来。',
    '你们开始从「相爱」过渡到「一起生活」。柴米油盐不是浪漫的反面，它只是换了一种更长的说法。',
    '这是打地基的一年。很多努力不会立刻被看见，但它们会在后面很多年里，替你们挡住风雨。',
    '这一年适合把生活调成慢速。很多答案不在远方，在你们每天回家的那条路上。'
  ],
  grow: [
    '生活开始向外伸展。你们会遇见新的机会，也会第一次认真面对「我们想要什么」和「别人期待什么」的拉扯。',
    '这是长本事的一年。有些选择没有标准答案，但每一次诚实的选择，都会让路更清楚。',
    '你们会经历一段不同步：一个人想冲，一个人想稳。别急着分出对错，先让彼此把话说完。',
    '这是向外走的一年，也是重新认识彼此的一年。世界变大之后，你们会更清楚什么不想丢。'
  ],
  build: [
    '这一年，生活的重心从「各自成长」转向「共同建造」。你们要决定把时间、钱和爱，放在同一张图纸上。',
    '共建不是一个人迁就另一个人，而是两个人一起改图纸。会麻烦，但值得。',
    '你们会一起扛一件比想象中更重的事。扛过去之后，「我们」这个词会变得更具体。',
    '共建的一年，浪漫会退到背景里，但每一次把现实问题解决好，都是更深的告白。'
  ],
  harvest: [
    '一些多年前种下的东西开始结果。你们会看见自己的分量，也会重新决定，接下来把力气放在哪里。',
    '这是收获与告别并存的一年。有些东西终于属于你们，有些东西该留在身后了。',
    '你们会比以前更清楚：什么值得继续，什么不必再证明。',
    '收获不总是热闹的。有时只是你们终于可以不再向谁证明什么，安静地过自己的日子。'
  ],
  grace: [
    '生活慢下来，但不是停下。你们开始把时间花在真正想记住的事情上。',
    '这是从容的一年。不再急着向世界证明什么，只想把身边的人照顾好，把喜欢的事做久。',
    '你们会重新理解「一起变老」：不是两个人一起失去什么，而是一起把日子过轻。',
    '日子慢下来，你们会重新发现：所谓未来，不过是把今天认真地重复很多次。'
  ]
};

const DOMAIN_COPY = {
  root: {
    career: [
      '工作上先别急着换赛道。把手上那件重复的事做出新方法，机会会在下半年松动。',
      '适合把一项能力打磨到「别人会来找你」的程度。少接一点杂事，多留整块时间。',
      '如果有新机会，先看它能不能带来长期积累，而不是只看涨了多少薪水。',
      '今年不必事事争先。把基本盘守住，把一件关键的事做扎实，比四处开花更有用。'
    ],
    love: [
      '这一年最容易忽略的不是大事，是每天那几句「吃了吗」「早点睡」。把日常重新说得认真一点。',
      '{we}会为一些小习惯磨合。别急着改造对方，先一起定三条都做得到的小规矩。',
      '把「我以为你懂」换成「我想听你说」。每周留一顿不看手机的晚饭。',
      '亲密不是时刻黏在一起，而是{we}各自忙完，还愿意把今天最想说的一句话留给对方。'
    ],
    wealth: [
      '收入可能变化不大，但这是建立储蓄习惯的好时候。先存够三个月生活费，再谈更大的计划。',
      '别用消费奖励焦虑。把一笔小钱固定存进「未来账户」，连续比金额重要。',
      '今年适合做一次彻底的账目盘点。看清钱去了哪里，比多赚一点更能带来安全感。',
      '大件消费先放三天再决定。{we}需要的不是更多东西，而是对生活的掌控感。'
    ],
    health: [
      '身体会给一次小小的提醒，可能是睡眠，也可能是肩颈。把运动放进{we}的日常，而不是等有空。',
      '别把体检一拖再拖。规律吃饭、早点睡觉，是这一年最划算的长期投资。',
      '情绪也需要被照顾。每周留一段散步的时间，不聊工作，只聊最近的心情。',
      '少熬一次夜，比多喝一杯养生茶有用。把睡觉当成一件正经事。'
    ],
    growth: [
      '{we}会开始理解：稳定不是无聊，是给热爱留出余地。',
      '今年读到的一本书、认识的一个朋友，可能会在几年后改变{we}看事情的角度。',
      '学会把「我应该」换成「我想要」，是这一年很重要的功课。',
      '别小看那些没有观众的努力。它们正在悄悄决定以后能走多远。'
    ]
  },
  grow: {
    career: [
      '有机会被看见，也可能被推到更难的位子。接住它，但别把全部自我价值押在工作上。',
      '适合尝试新的表达方式：做作品、做分享、做一个小的副业。先让世界知道你在做什么。',
      '如果考虑换方向，先小步试水，不要一场豪赌。{we}需要的是可持续的冒险。',
      '今年会遇到一个「看起来不错」的机会。先问它是否服务于三年后的自己，而不是只问薪水。'
    ],
    love: [
      '{we}会需要更多属于自己的空间。这不是疏远，是让亲密关系里的两个人都能继续长大。',
      '别把忙碌当借口。再忙也保留一个固定的「我们时间」，哪怕只有半小时。',
      '这一年适合把一些旧账说开。不是为了争输赢，是为了以后不再绕路。',
      '好的关系不是没有分歧，而是分歧之后，{we}还愿意回到同一张桌子上。'
    ],
    wealth: [
      '收入有上升的可能，但支出也会跟着变大。先决定存钱比例，再决定生活升级到什么程度。',
      '可以开始了解长期投资，但别碰听不懂的东西。{we}要的是复利，不是刺激。',
      '为「想做的事」单独建一个账户，让梦想有具体的数字。',
      '今年适合给自己留一笔「选择权基金」。它让{we}在不想忍的时候，有说「不」的底气。'
    ],
    health: [
      '精力会成为稀缺资源。把最好的时间留给最重要的事，剩下的学会交出去。',
      '找到一项能坚持的运动，不要追求强度，先追求「下周还去」。',
      '压力大的时候，身体往往先知道。给自己设一个「必须停下来」的信号。',
      '今年适合做一次更细的体检，把模糊的担心变成清楚的数字。'
    ],
    growth: [
      '{we}会同时迷上一件新东西，或者同时想通一件旧事。',
      '今年学会的最重要的事，可能是接受「不一样」，而不是把对方变成自己。',
      '一次失败或拒绝，会让{we}更清楚什么是不想再要的。',
      '开始练习在不确定里做决定。等所有条件都成熟，往往就错过了。'
    ]
  },
  build: {
    career: [
      '工作进入需要做取舍的阶段。守住最核心的那件事，其余学会交出去。',
      '适合把个人能力变成团队能力。{nameA}不必事事亲力亲为，让别人也长起来。',
      '如果{we}有共同的事业，先把分工和边界说清楚，再谈梦想。',
      '今年的职业选择要看「可持续」：它能不能让{we}在三年后仍然有生活，而不只是有收入。'
    ],
    love: [
      '这一年会有更多现实议题：房子、父母、孩子、钱。别让议题变成审判，把它们当成共同项目。',
      '亲密不只是分享快乐，也是在对方面前承认害怕。试着多说一句「我有点撑不住」。',
      '再忙也要保留一个只谈风月的晚上，让关系不只剩下待办事项。',
      '当{we}意见不同，先确认彼此在害怕什么，再讨论怎么解决。很多争执，争的不是事情本身。'
    ],
    wealth: [
      '今年适合做家庭资产表。把收入、负债、保障和梦想基金放在一起看。',
      '大额支出前，给彼此一个冷静期。不是不信任，是保护关系。',
      '开始为更远的未来做准备：保险、养老、父母的医疗。这些话题不浪漫，但很重要。',
      '别把全部安全感押在一套房或一份工作上。{we}需要的是多条腿走路。'
    ],
    health: [
      '{we}的身体开始记录生活方式。规律比强度重要，恢复比坚持重要。',
      '别把「等忙完这阵子」当口头禅。健康不会等{we}忙完。',
      '今年适合一起调整一个坏习惯，比如晚睡、久坐或外卖。只改一个就够。',
      '把体检报告收好，也把医生的建议真正执行。健康不是一次检查，是每天的选择。'
    ],
    growth: [
      '{we}会发现，成熟不是没有情绪，而是有情绪时还能好好说话。',
      '这一年学会的，可能是在不确定里做决定，而不是等一个完美答案。',
      '如果生活变得太重，记得向外求助。朋友、家人、专业的人，都可以是支点。',
      '开始接受父母会老、自己也会累。承认有限，反而更能把力气用对地方。'
    ]
  },
  harvest: {
    career: [
      '{nameA}有机会站到更大的舞台上。别只顾着向前，也记得把梯子留给后来的人。',
      '经验开始变成底气。与其接更多，不如选更对的；与其证明自己，不如成全事情。',
      '如果选择离开一个位置，不必把它当成失败。有些告别，是给下一段生活腾地方。',
      '今年适合把个人名字变成可传承的方法。让事情离开{we}，也能继续运转。'
    ],
    love: [
      '关系进入更松弛的阶段。{we}不必时刻黏在一起，也知道彼此在。',
      '这一年适合一起回看旧照片，聊聊那些差点走散的时刻。感恩会让关系变厚。',
      '别让「老夫老妻」变成省略表达的理由。依然要说爱，依然要约会。',
      '当{we}都更忙，亲密要靠约定来保护。把约会写进日历，不留给「有空再说」。'
    ],
    wealth: [
      '收入和资产可能达到一个新台阶。越是这样，越要守住消费和风险的边界。',
      '开始考虑「钱要为什么服务」：自由、家人、作品，还是安全感。答案会决定下一步。',
      '今年适合做一次减法：清掉不必要的支出和不再适合的身份。',
      '别因为过去的成绩就低估风险。{we}需要的是能穿越周期的安排，不是一次漂亮的收益。'
    ],
    health: [
      '身体需要更细致的维护。别等疼了才休息，把恢复写进日程。',
      '睡眠、力量训练和体检，是这一年最值得坚持的三件事。',
      '{we}会开始认真想「想以什么状态老去」，答案藏在今天的习惯里。',
      '今年可能有一次明显的疲惫期。把它当成身体发出的邀请：该重新分配精力了。'
    ],
    growth: [
      '{we}开始接受：人生不会全部按计划发生，但走过的路都算数。',
      '这一年可能会放下一个执念。放下不是认输，是把力气还给自己。',
      '{we}会想为别人做点什么。被需要，也是一种成熟。',
      '开始分辨「想要」和「应该要」。前者让人活过来，后者只让人更用力。'
    ]
  },
  grace: {
    career: [
      '工作不再是唯一的身份。可以退半步，把经验变成更自由的方式。',
      '适合做减法：减少不必要的会、不必要的承诺，把时间还给真正重要的事。',
      '如果还在做事，就做那些让自己眼睛发亮的事。年龄不是限制，是筛选器。',
      '{we}可以重新设计工作的形状：不必退休，也不必像从前那样用力。'
    ],
    love: [
      '{we}会越来越像家人，也越来越像老朋友。记得偶尔重新认识对方。',
      '爱到最后，是有人记得你吃药、记得你怕冷，也记得你年轻时想去哪里。',
      '这一年适合一起做一件小事，慢慢做，不为结果。',
      '别把陪伴当成理所当然。每天留十分钟，认真听对方说完一件事。'
    ],
    wealth: [
      '钱的意义从「积累」转向「安排」。让它在{we}需要的时候，真的派上用场。',
      '整理资产和文件，不是晦气，是给彼此减少麻烦。',
      '可以花一点钱买时间、买体验、买健康。这是这个阶段最划算的消费。',
      '今年适合把一部分钱花在「现在就能快乐」的事情上，不必全部留给以后。'
    ],
    health: [
      '把身体当作一座住了一辈子的老房子，定期检修，温柔使用。',
      '运动以不受伤为前提，吃饭以舒服为准，睡觉以规律为先。',
      '接受身体的变化，但不放弃对生活的掌控。',
      '今年把平衡和力量放进日常。它们比年轻时追求的马甲线更重要。'
    ],
    growth: [
      '{we}会开始把故事讲给后来的人听。那些吃过的苦，终于有了意义。',
      '这一年学会的是告别：和一些人、一些身份、一些旧版本的自己。',
      '从容不是没有遗憾，是带着遗憾也能好好吃饭、好好爱人。',
      '开始练习「够了」：事情做到八分，剩下两分留给生活。'
    ]
  }
};

const SOLO_SUMMARIES = {
  root: [
    '这一年的任务不是跑得快，而是把自己的生活放稳。慢一点没关系，方向对了，日子会自己长出来。',
    '你开始认真经营一个人的日常。柴米油盐不是浪漫的反面，它只是换了一种更长的说法。',
    '这是打地基的一年。很多努力不会立刻被看见，但它们会在后面很多年里，替你挡住风雨。',
    '这一年，你开始学会把「照顾自己」当成一件正事，而不是忙完之后的奖励。'
  ],
  grow: [
    '生活开始向外伸展。你会遇见新的机会，也会第一次认真面对「我想要什么」和「别人期待什么」的拉扯。',
    '这是长本事的一年。有些选择没有标准答案，但每一次诚实的选择，都会让路更清楚。',
    '你会经历一段只属于自己的加速期。别急着向谁解释，先把事情做出来。',
    '你会遇见一些让你心动的人和事。别急着抓住，先看看它们能不能让你更接近自己。'
  ],
  build: [
    '这一年，生活的重心从「向外证明」转向「向内建造」。你要决定把时间、钱和爱，放在同一张图纸上。',
    '共建不是别人替你搭好生活，而是你亲手决定哪些东西值得留下。',
    '你会独自扛一件比想象中更重的事。扛过去之后，「我」这个词会变得更具体。',
    '你会开始重新设计生活的结构：哪些关系要留下，哪些责任该放下，哪些梦想要落地。'
  ],
  harvest: [
    '一些多年前种下的东西开始结果。你会看见自己的分量，也会重新决定，接下来把力气放在哪里。',
    '这是收获与告别并存的一年。有些东西终于属于你，有些东西该留在身后了。',
    '你会比以前更清楚：什么值得继续，什么不必再证明。',
    '收获也许没有想象中热闹，但你终于可以不再向谁证明什么，安静地过自己的日子。'
  ],
  grace: [
    '生活慢下来，但不是停下。你开始把时间花在真正想记住的事情上。',
    '这是从容的一年。不再急着向世界证明什么，只想把身边的人照顾好，把喜欢的事做久。',
    '你会重新理解「一个人」：不是失去什么，而是把日子过轻。',
    '日子慢下来，你会重新发现：所谓未来，不过是把今天认真地重复很多次。'
  ]
};

const SOLO_LETTERS = {
  root: [
    '第 {n} 年，你不必急着成为很厉害的人。先把今天过好，把自己照顾好。很多年以后回头看，这一年会是所有故事的地基。',
    '写给第 {n} 年的{names}：如果此刻有点辛苦，请相信，慢一点不是落后。你正在把生活一件一件放进正确的位置。',
    '第 {n} 年，愿你还有耐心为一顿饭花时间，为一句没说出口的话停下来。',
    '这一年，别把「以后」挂得太远。想去的地方、想说的话、想抱的人，都从现在开始安排。'
  ],
  grow: [
    '第 {n} 年，你会遇见一些新的可能。别因为害怕失去现在，就拒绝更大的世界；也别因为走得太快，把自己落在身后。',
    '写给第 {n} 年的{names}：如果这一年有一次失败，请把它当成地图上的一条岔路，而不是终点。',
    '第 {n} 年，愿你有勇气说「我想要」，也有耐心听自己说「我害怕」。',
    '这一年，允许一些事情没有答案。你不需要把每一步都走对，只需要在走偏的时候，愿意回来。'
  ],
  build: [
    '第 {n} 年，生活可能会变得更重。你会同时扮演很多角色，但别忘了，在所有角色之前，你首先是你自己。',
    '写给第 {n} 年的{names}：如果这一年你也很累，就先不要谈未来。吃一顿热饭，睡一个好觉，明天再说。',
    '第 {n} 年，愿你在现实里仍然保留一点不讲道理的浪漫。',
    '这一年，你会做很多决定。记住：决定的对错，往往不如做决定时是否忠于自己重要。'
  ],
  harvest: [
    '第 {n} 年，你可能会得到一些曾经很想要的东西。享受它，但别让它变成新的枷锁。',
    '写给第 {n} 年的{names}：如果这一年你告别了什么，请相信，空出来的地方，会有新的光照进来。',
    '第 {n} 年，愿你还有为一件小事高兴的能力，也还有重新开始的勇气。',
    '这一年，你不必再向世界证明什么。把日子过成自己喜欢的样子，已经是很了不起的成就。'
  ],
  grace: [
    '第 {n} 年，愿你慢一点，再慢一点。把时间花在会记住的事情上，而不是会过去的事情上。',
    '写给第 {n} 年的{names}：如果有一天你老了，希望还能为一件很小的事笑出声。',
    '第 {n} 年，你会明白：一生并不长，能按自己的意愿活很多年，已经足够辽阔。',
    '这一年，把「以后」换成「今天」。今天好好吃饭，今天去散步，今天把爱说出口。'
  ]
};

const LETTERS = {
  root: [
    '第 {n} 年，{we}不必急着成为很厉害的人。先把今天过好，把身边的人照顾好。很多年以后回头看，这一年会是所有故事的地基。',
    '写给第 {n} 年的{names}：如果此刻有点辛苦，请相信，慢一点不是落后。{we}正在把生活一件一件放进正确的位置。',
    '第 {n} 年，愿{we}还有耐心为一顿饭花时间，为一句没说出口的话停下来。爱不是一直热烈，是愿意反复回到彼此身边。',
    '这一年，别把「以后」挂得太远。想去的远方、想说的话、想抱的人，都从现在开始安排。'
  ],
  grow: [
    '第 {n} 年，{we}会遇见一些新的可能。别因为害怕失去现在，就拒绝更大的世界；也别因为走得太快，把彼此落在身后。',
    '写给第 {n} 年的{names}：如果这一年有一次失败，请把它当成地图上的一条岔路，而不是终点。{we}还有很长的路可以走。',
    '第 {n} 年，愿{we}都有勇气说「我想要」，也有耐心听对方说「我害怕」。',
    '这一年，允许一些事情没有答案。{we}不需要把每一步都走对，只需要在走偏的时候，愿意回来。'
  ],
  build: [
    '第 {n} 年，生活可能会变得更重。{we}会同时扮演很多角色，但别忘了，在所有角色之前，{we}首先是彼此选择的人。',
    '写给第 {n} 年的{names}：如果这一年{we}都很累，就先不要谈未来。一起吃一顿热饭，睡一个好觉，明天再说。',
    '第 {n} 年，愿{we}在现实里仍然保留一点不讲道理的浪漫。房子、账单、责任都很重要，但{we}不只是这些。',
    '这一年，{we}会一起做很多决定。记住：决定的对错，往往不如做决定时是否站在同一边重要。'
  ],
  harvest: [
    '第 {n} 年，{we}可能会得到一些曾经很想要的东西。享受它，但别让它变成新的枷锁。',
    '写给第 {n} 年的{names}：如果这一年{we}告别了什么，请相信，空出来的地方，会有新的光照进来。',
    '第 {n} 年，愿{we}还有为一件小事高兴的能力，也还有重新开始的勇气。',
    '这一年，{we}不必再向世界证明什么。把日子过成自己喜欢的样子，已经是很了不起的成就。'
  ],
  grace: [
    '第 {n} 年，愿{we}慢一点，再慢一点。把时间花在会记住的事情上，而不是会过去的事情上。',
    '写给第 {n} 年的{names}：如果{we}都老了，希望{we}还能一起为一件很小的事笑出声。',
    '第 {n} 年，{we}会明白：一生并不长，能把一个人爱很多年，已经足够辽阔。',
    '这一年，把「以后」换成「今天」。今天一起吃饭，今天一起散步，今天把爱说出口。'
  ]
};

const PHASE_ACTIONS = {
  root: [
    '把家庭账本、体检报告和重要证件整理到一个固定位置。',
    '为今年定一个不超过三件事的共同目标。',
    '找一个周末，把手机收起来，认真聊一次「想过什么样的日子」。',
    '给家里添一盆能活很久的植物，并约定由谁照顾。'
  ],
  grow: [
    '每季度做一次「生活盘点」：钱、身体、关系、想去的远方。',
    '各自列一张「今年想长出的新能力」清单，交换并互相监督。',
    '为未来十二个月留出一笔只用于体验和学习的预算。',
    '把一件一直说「以后再说」的事，定下具体日期。'
  ],
  build: [
    '建立一份共同的家庭文件：资产、保单、紧急联系人。',
    '每个月开一次二十分钟的「家庭小会」，只谈安排，不翻旧账。',
    '为父母建立一份健康与紧急情况的信息表。',
    '给彼此留一个不被打扰的独处时段，并认真守住它。'
  ],
  harvest: [
    '整理一份「我们做成过的事」清单，在低落时拿出来看。',
    '把一项经验写成可复用的清单或模板，交给需要的人。',
    '做一次年度资产与风险复盘，必要时找专业的人聊。',
    '为下一个十年写一页纸，只写三件真正想做的事。'
  ],
  grace: [
    '整理一次照片和文件，把重要的东西放在家人找得到的地方。',
    '为未来一年安排一次不赶行程的旅行。',
    '把每天的散步或拉伸固定下来，哪怕只有十五分钟。',
    '给一个很久没联系的老朋友打电话，不谈正事。'
  ]
};

const WEATHERS = {
  root: ['晴间多云', '微雨，适合待在家', '有风，阳光很好', '薄雾，午后散开'],
  grow: ['多风，适合出发', '阵雨，记得带伞', '晴，能见度很高', '天气反复，心要稳'],
  build: ['阴转晴', '有雨，家里灯很暖', '多云，偶尔放晴', '闷热，傍晚有风'],
  harvest: ['秋高气爽', '晴，适合远行', '有薄云，光线柔和', '风起，天空很高'],
  grace: ['清晨有雾', '晴，风很轻', '微凉，阳光正好', '安静，像一场慢雪']
};

const THESIS = {
  home: '先有一张安稳的桌子，再去够更高的天花板。',
  travel: '把世界当素材，把日子当作品。',
  career: '先把自己长成一棵树，再谈要结什么果。',
  family: '把人照顾好，是所有计划的起点。',
  children: '先想清楚要不要把一个小生命带进这段生活，再谈其他计划。',
  create: '把喜欢的事做久，让时间替你署名。',
  freedom: '不被一种标准答案定义，也是一种认真生活。',
  health: '身体是你们唯一要住一辈子的房子。',
  company: '不追求一直热烈，只追求一直回来。'
};

const PRINCIPLES = [
  '先对齐「想要的生活」，再对齐「怎么赚钱」。方向不一致时，停下比加速更重要。',
  '每年存一笔「未来基金」，金额不必大，但要连续。',
  '把健康写进共同的日历，而不是等它出问题。',
  '允许关系里有沉默，也保留各自的山头。',
  '每年一起完成一件「以后可以讲很久」的事。',
  '重大决定前，各自写下真实想法，再交换，不要当场逼对方表态。',
  '把「你总是」换成「这次我有点难过」。',
  '共同账户之外，各自留一笔可以自由支配的钱。',
  '一年至少一次短途旅行，离开熟悉的地方重新看对方。',
  '不把工作里的耐心用完，回家只剩脾气。'
];

const FRICTIONS = [
  '一个习惯把话咽回去，一个习惯把话烧得太快。真正要练习的，是在情绪刚起时就说：「我需要你听我说一会儿。」',
  '你们都不怕付出，怕的是付出没被看见。别用猜的，把期待说成具体的请求。',
  '节奏不同步的时候，很容易把「慢」读成不在乎，把「快」读成不认真。先对齐事实，再谈感受。',
  '一个人想解决问题，一个人想先被抱一下。先抱，再解决，顺序很重要。',
  '你们容易在「为你好」里越界。爱不是替对方做决定，是陪对方做决定。',
  '争执时，一个追，一个退。给彼此一个明确的暂停时间，比摔门有用。',
  '别把工作里的耐心用完，回家只剩脾气。门口那三分钟，先不做任何判断。',
  '你们的功课不是变得一样，而是允许不一样，还能站在同一边。'
];

const ADVICE = [
  '每个月留一个没有手机的晚上，只聊天，不解决问题。',
  '重大决定前，各自写下真实想法，再交换，不要当场逼对方表态。',
  '把「你总是」换成「这次我有点难过」。',
  '每年做一次「生活盘点」：钱、身体、关系、想去的远方，各聊半小时。',
  '允许彼此有各自的房间，也保留一张共同的餐桌。',
  '吵架不过夜不是规矩，吵完能回来才是。',
  '把感谢说出口，不要只在心里记账。',
  '共同账户之外，各自留一笔可以自由支配的钱。',
  '一年至少一次短途旅行，离开熟悉的地方重新看对方。',
  '身体不舒服、情绪不好、工作受挫时，先告诉对方，不要等对方猜。'
];

const SELF_ADVICE = [
  '每周留一个晚上不安排任何人，只和自己待着。',
  '把「我应该」写成「我想要」，删掉那些只是为了证明自己的目标。',
  '身体不舒服、情绪不好时，先照顾自己，不要硬撑。',
  '每年做一次「生活盘点」：钱、身体、关系、想去的远方。',
  '允许自己改变主意。过去的选择不必成为现在的枷锁。',
  '把感谢说出口，也把拒绝说出口。',
  '留一笔「选择权基金」，让自己在不想忍的时候有底气。',
  '别把独处当成孤单，它是你恢复力气的方式。'
];

/* ------------------------------------------------------------------ */
/* 工具函数                                                            */
/* ------------------------------------------------------------------ */

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function cleanText(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  var s = String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (max && s.length > max) s = s.slice(0, max);
  return s;
}

const FORBIDDEN_PHRASES = /(克夫|旺夫|克妻|旺妻|克子|富贵相|命格|天煞孤星|绝症|短命|穷命|命中注定)/;

function safeText(value, max) {
  var s = cleanText(value, max);
  if (!s) return '';
  return FORBIDDEN_PHRASES.test(s) ? '' : s;
}

function clampInt(value, min, max, fallback) {
  var n = parseInt(value, 10);
  if (!isFinite(n)) return fallback;
  if (n < min) return min;
  if (n > max) return max;
  return n;
}

function hashString(str) {
  var h = 2166136261;
  var s = String(str);
  for (var i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeSeed(parts) {
  return hashString(parts.join('|'));
}

function mulberry32(seed) {
  var t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    var r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(arr, rand) {
  if (!arr || !arr.length) return '';
  return arr[Math.floor(rand() * arr.length) % arr.length];
}

function render(template, ctx) {
  return String(template).replace(/\{(\w+)\}/g, function (m, key) {
    return Object.prototype.hasOwnProperty.call(ctx, key) ? String(ctx[key]) : m;
  });
}

function localizeSolo(text) {
  return String(text)
    .replace(/关系里的两个人/g, '关系里的人')
    .replace(/让两个人有机会/g, '让自己有机会')
    .replace(/两个人/g, '一个人')
    .replace(/你们/g, '你')
    .replace(/彼此/g, '自己');
}

function uniquePush(arr, value) {
  if (value && arr.indexOf(value) === -1) arr.push(value);
}

function makeId(prefix) {
  return (
    (prefix || 'life') +
    '-' +
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2, 8)
  );
}

/* ------------------------------------------------------------------ */
/* 输入规范化                                                          */
/* ------------------------------------------------------------------ */

function normalizeProfile(raw) {
  raw = isObject(raw) ? raw : {};
  var currentYear = clampInt(raw.currentYear, 2020, 2100, new Date().getFullYear());
  var mode = raw.mode === 'solo' ? 'solo' : 'couple';
  var horizon = HORIZONS.indexOf(Number(raw.horizon)) >= 0 ? Number(raw.horizon) : 20;

  var inputNames = Array.isArray(raw.names) ? raw.names : [];
  var names = [];
  for (var i = 0; i < (mode === 'couple' ? 2 : 1); i++) {
    var n = cleanText(inputNames[i], MAX_NAME);
    names.push(n || (i === 0 ? '你' : 'TA'));
  }

  var city = cleanText(raw.city, MAX_CITY);

  var togetherSince = null;
  if (raw.togetherSince !== null && raw.togetherSince !== undefined && raw.togetherSince !== '') {
    var since = parseInt(raw.togetherSince, 10);
    if (isFinite(since) && since >= 1950 && since <= currentYear) togetherSince = since;
  }

  var birthYears = [];
  var rawBirth = Array.isArray(raw.birthYears) ? raw.birthYears : [];
  for (var j = 0; j < names.length; j++) {
    var by = parseInt(rawBirth[j], 10);
    if (isFinite(by) && by >= 1930 && by <= currentYear - 8) {
      birthYears.push(by);
    } else {
      birthYears.push(null);
    }
  }

  var rawDreams = Array.isArray(raw.dreams) ? raw.dreams : [];
  var dreams = [];
  rawDreams.forEach(function (id) {
    if (DREAM_MAP[id]) uniquePush(dreams, id);
  });
  dreams = dreams.slice(0, 4);
  if (!dreams.length) dreams = ['home', 'travel', 'career'];

  return {
    mode: mode,
    names: names,
    city: city,
    togetherSince: togetherSince,
    birthYears: birthYears,
    dreams: dreams,
    horizon: horizon,
    currentYear: currentYear,
    startYear: currentYear,
    endYear: currentYear + horizon - 1
  };
}

/* ------------------------------------------------------------------ */
/* 性格解读                                                            */
/* ------------------------------------------------------------------ */

function chooseArchetypes(profile, rand) {
  var first = Math.floor(rand() * ARCHETYPES.length);
  if (profile.mode === 'solo') return [ARCHETYPES[first]];
  var second = (first + 1 + Math.floor(rand() * (ARCHETYPES.length - 1))) % ARCHETYPES.length;
  return [ARCHETYPES[first], ARCHETYPES[second]];
}

function pairLine(a, b) {
  if (!b) return '先把自己活成一片好风景，再等一个愿意同行的人。';
  var key = [a.id, b.id].sort().join('|');
  return PAIR_LINES[key] || '两个不同的人，把日子过成同一条河。';
}

function buildPerson(archetype, name, side) {
  return {
    name: name,
    side: side,
    archetypeId: archetype.id,
    archetype: archetype.name,
    element: archetype.element,
    title: archetype.title,
    face: archetype.face,
    keywords: archetype.keywords.slice(0),
    strengths: archetype.strengths,
    blindspot: archetype.blindspot,
    love: archetype.love,
    role: archetype.role,
    shadow: archetype.shadow
  };
}

function buildPrinciples(profile, rand) {
  var result = [];
  profile.dreams.forEach(function (id) {
    if (id === 'home') uniquePush(result, '先有一个能安心吃饭、好好睡觉的地方，再去谈更大的野心。');
    if (id === 'travel') uniquePush(result, '每年至少一次远行，不必很远，但要离开熟悉的生活看一眼。');
    if (id === 'career') uniquePush(result, '把事业当成一场长跑：选能积累的事，别被短期输赢带走。');
    if (id === 'family') uniquePush(result, '把父母的老去看作计划的一部分，提前了解他们的健康与真实意愿。');
    if (id === 'children') uniquePush(result, '要不要孩子，先对齐真实意愿，再讨论时间表；不要让沉默替你们决定。');
    if (id === 'create') uniquePush(result, '每年留下一个作品，不论大小，让时间有可以回看的东西。');
    if (id === 'freedom') uniquePush(result, '保留一笔「选择权基金」，让自己在不想忍的时候有底气说「不」。');
    if (id === 'health') uniquePush(result, '把睡眠、运动和体检写进日历，健康不是有空才做的事。');
    if (id === 'company') uniquePush(result, '不追求一直热烈，只追求每次走散之后都愿意回来。');
  });
  var pool = PRINCIPLES.slice(0);
  while (result.length < 5 && pool.length) {
    var idx = Math.floor(rand() * pool.length) % pool.length;
    uniquePush(result, pool.splice(idx, 1)[0]);
  }
  return result.slice(0, 5);
}

function buildPhases(profile) {
  var per = profile.horizon / PHASES.length;
  return PHASES.map(function (p, i) {
    var from = profile.startYear + i * per;
    var to = from + per - 1;
    return {
      id: p.id,
      name: p.name,
      line: p.line,
      range: p.range,
      fromYear: from,
      toYear: to,
      fromIndex: i * per,
      toIndex: to - profile.startYear
    };
  });
}

function buildReading(profile, rand, titleSeed) {
  var archetypes = chooseArchetypes(profile, rand);
  var a = archetypes[0];
  var b = archetypes[1] || null;
  var couple = profile.mode === 'couple' && !!b;
  var titlePool = couple ? TITLES : SOLO_TITLES;
  var t = titlePool[titleSeed % titlePool.length];
  var line = pairLine(a, b);
  var score = (couple ? 80 : 86) + Math.floor(rand() * (couple ? 17 : 12));
  var tags = [];
  uniquePush(tags, a.keywords[0]);
  if (b) uniquePush(tags, b.keywords[0]);
  uniquePush(tags, a.keywords[1]);
  if (b) uniquePush(tags, b.keywords[1]);
  uniquePush(tags, a.keywords[2]);

  var people = [buildPerson(a, profile.names[0], 'a')];
  if (b) people.push(buildPerson(b, profile.names[1], 'b'));

  var overview;
  if (couple) {
    overview =
      (profile.city ? '在' + profile.city + '，' : '') +
      profile.names[0] +
      '和' +
      profile.names[1] +
      '的组合，像' +
      line +
      ' ' +
      a.name +
      '的' +
      a.keywords[0] +
      '，遇见' +
      b.name +
      '的' +
      b.keywords[0] +
      '，日子会有摩擦，也会有别人学不来的默契。';
  } else {
    overview =
      (profile.city ? '在' + profile.city + '，' : '') +
      '你给人的第一印象，像' +
      a.title +
      '。' +
      a.strengths +
      ' 接下来的每一年，都可以按自己的节奏来。';
  }

  var relationship;
  if (couple) {
    relationship = {
      title: '我们之间',
      keywords: [a.keywords[0] + ' × ' + b.keywords[0], a.role, b.role],
      chemistry: line + ' ' + profile.names[0] + '是' + a.role + '，' + profile.names[1] + '是' + b.role + '。你们不是谁补谁，而是两套生活逻辑，慢慢长成一套。',
      friction: pick(FRICTIONS, rand),
      advice: [pick(ADVICE, rand), pick(ADVICE, rand)].filter(function (v, i, arr) {
        return arr.indexOf(v) === i;
      }),
      pairLine: line
    };
  } else {
    relationship = {
      title: '你和未来',
      keywords: [a.keywords[0] + ' × 自洽', a.role, '长期主义'],
      chemistry: '你和自己的关系，是所有未来的地基。' + a.strengths + ' 未来不是等来的，是一天天按自己的意愿过出来的。',
      friction: '当' + a.shadow + '出现时，你容易在关键时刻听不见自己的声音。' + a.blindspot,
      advice: [pick(SELF_ADVICE, rand), pick(SELF_ADVICE, rand)].filter(function (v, i, arr) {
        return arr.indexOf(v) === i;
      }),
      pairLine: '先把自己照顾好，再去爱想爱的人。'
    };
  }

  var thesis = THESIS[profile.dreams[0]] || THESIS.home;
  var principles = buildPrinciples(profile, rand);
  if (profile.mode === 'solo') {
    thesis = localizeSolo(thesis);
    principles = principles.map(localizeSolo);
  }
  var strategy = {
    thesis: thesis,
    principles: principles,
    phases: buildPhases(profile)
  };

  return {
    title: t.t,
    subtitle: t.s,
    score: Math.min(score, 98),
    scoreLabel: couple ? '默契指数' : '自洽指数',
    tags: tags,
    overview: overview,
    people: people,
    relationship: relationship,
    strategy: strategy,
    disclaimer:
      '面相与性格解读仅作文化娱乐与自我对话，不具科学依据；未来规划是一份可以修改的草案，不是预言。'
  };
}

/* ------------------------------------------------------------------ */
/* 年度推演                                                            */
/* ------------------------------------------------------------------ */

function selectedBeats(phaseId, n, profile) {
  var beats = BEATS[phaseId];
  var pattern = BEAT_PATTERNS[phaseId][n];
  // 十年模式下「共建」只有两页；如果明确选择了新生命，把这一页留给孩子的话题。
  if (phaseId === 'build' && n === 2 && profile.mode === 'couple' && profile.dreams.indexOf('children') >= 0) {
    pattern = [0, 1];
  }
  var indexes;
  if (pattern) {
    indexes = pattern.slice(0);
  } else {
    indexes = [];
    for (var i = 0; i < n; i++) {
      indexes.push(Math.round((i * (beats.length - 1)) / Math.max(n - 1, 1)));
    }
    indexes = indexes.filter(function (v, idx, arr) {
      return arr.indexOf(v) === idx;
    });
  }
  return indexes.map(function (idx) {
    var beat = beats[idx];
    if (phaseId === 'build' && idx === 1 && profile.mode === 'couple' && profile.dreams.indexOf('children') >= 0) {
      return Object.assign({}, beat, {
        theme: beat.familyTheme,
        milestone: beat.familyMilestone,
        action: beat.familyAction,
        lesson: beat.familyLesson
      });
    }
    return beat;
  });
}

function buildYear(profile, phase, beat, indexInPhase, yearIndex, rand, reading, phaseOffset) {
  var year = profile.startYear + yearIndex;
  var couple = profile.mode === 'couple';
  var we = couple ? '你们' : '你';
  var names = couple ? profile.names[0] + '和' + profile.names[1] : profile.names[0];
  var togetherYear = profile.togetherSince ? year - profile.togetherSince + 1 : null;
  var ageA =
    profile.birthYears[0] && year - profile.birthYears[0] >= 0 && year - profile.birthYears[0] <= 110
      ? year - profile.birthYears[0]
      : null;
  var ageB =
    couple && profile.birthYears[1] && year - profile.birthYears[1] >= 0 && year - profile.birthYears[1] <= 110
      ? year - profile.birthYears[1]
      : null;

  var ctx = {
    we: we,
    your: couple ? '你们的' : '你的',
    nameA: profile.names[0],
    nameB: profile.names[1] || '',
    names: names,
    city: profile.city || '这座城市',
    theme: beat.theme,
    year: year,
    n: yearIndex + 1
  };

  var offset = typeof phaseOffset === 'number' ? phaseOffset : 0;
  var phaseId = phase.id;

  var theme = beat.theme;
  var milestone = beat.milestone;
  var lesson = beat.lesson;
  var summarySource = couple ? PHASE_SUMMARIES[phaseId] : SOLO_SUMMARIES[phaseId];
  var letterSource = couple ? LETTERS[phaseId] : SOLO_LETTERS[phaseId];
  var pickIdx = (offset + indexInPhase) % 4;
  var summary = render(summarySource[(offset + indexInPhase) % summarySource.length], ctx);
  if (BEAT_SUMMARIES[beat.theme]) summary += ' ' + BEAT_SUMMARIES[beat.theme];

  var career = render(DOMAIN_COPY[phaseId].career[pickIdx % DOMAIN_COPY[phaseId].career.length], ctx);
  var love = render(DOMAIN_COPY[phaseId].love[pickIdx % DOMAIN_COPY[phaseId].love.length], ctx);
  var wealth = render(DOMAIN_COPY[phaseId].wealth[pickIdx % DOMAIN_COPY[phaseId].wealth.length], ctx);
  var health = render(DOMAIN_COPY[phaseId].health[pickIdx % DOMAIN_COPY[phaseId].health.length], ctx);
  var growth = render(DOMAIN_COPY[phaseId].growth[pickIdx % DOMAIN_COPY[phaseId].growth.length], ctx);
  var letter = render(letterSource[(offset + indexInPhase) % letterSource.length], ctx);

  var actionIndex = (offset + indexInPhase) % PHASE_ACTIONS[phaseId].length;
  var phaseAction = PHASE_ACTIONS[phaseId][actionIndex];
  var action = [
    '把「' + milestone + '」排进日历',
    beat.action,
    phaseAction
  ].filter(function (v, i, arr) {
    return v && arr.indexOf(v) === i;
  });

  var weather = WEATHERS[phaseId][(offset + indexInPhase) % WEATHERS[phaseId].length];

  if (!couple) {
    summary = localizeSolo(summary);
    theme = localizeSolo(theme);
    milestone = localizeSolo(milestone);
    lesson = localizeSolo(lesson);
    career = localizeSolo(career);
    love = localizeSolo(love);
    wealth = localizeSolo(wealth);
    health = localizeSolo(health);
    growth = localizeSolo(growth);
    letter = localizeSolo(letter);
    action = action.map(localizeSolo);
  }

  return {
    index: yearIndex + 1,
    year: year,
    phaseId: phaseId,
    phaseName: phase.name,
    phaseLine: phase.line,
    keyword: beat.keyword,
    weather: weather,
    theme: theme,
    summary: summary,
    challenge: lesson,
    career: career,
    love: love,
    wealth: wealth,
    health: health,
    growth: growth,
    milestone: milestone,
    action: action,
    letter: letter,
    focus: beat.focus,
    focusLabel: FOCUS_LABELS[beat.focus] || '生活',
    ageA: ageA,
    ageB: ageB,
    togetherYear: togetherYear,
    names: profile.names.slice(0),
    mode: profile.mode
  };
}

function buildYears(profile, reading, rand) {
  var years = [];
  var phases = buildPhases(profile);
  var per = profile.horizon / PHASES.length;
  phases.forEach(function (phase) {
    var beats = selectedBeats(phase.id, per, profile);
    var phaseOffset = Math.floor(rand() * 4);
    for (var i = 0; i < per; i++) {
      var beat = beats[i];
      var index = years.length;
      years.push(buildYear(profile, phase, beat, i, index, rand, reading, phaseOffset));
    }
  });
  return years;
}

/* ------------------------------------------------------------------ */
/* 对外入口                                                            */
/* ------------------------------------------------------------------ */

function generate(rawProfile, opts) {
  opts = opts || {};
  var profile = normalizeProfile(rawProfile);
  var seed = makeSeed([
    opts.seed || '',
    profile.mode,
    profile.names.join(','),
    profile.city,
    profile.dreams.join(','),
    profile.horizon,
    profile.startYear
  ]);
  var rand = mulberry32(seed);
  var titleSeed = Math.floor(rand() * 97);
  var reading = buildReading(profile, rand, titleSeed);
  if (opts.engine !== 'ai') {
    reading.people.forEach(function (person) {
      person.face =
        '这是一段不读取照片的气质想象：' +
        String(person.face).replace(/照片里的你/g, '你');
    });
  }
  var years = buildYears(profile, reading, rand);

  return {
    id: opts.id || makeId('life'),
    createdAt: new Date().toISOString(),
    engine: opts.engine || 'local',
    engineNote: opts.engineNote || '',
    profile: profile,
    reading: reading,
    years: years,
    meta: {
      startYear: profile.startYear,
      endYear: profile.endYear,
      horizon: profile.horizon,
      generatedAt: new Date().toISOString(),
      version: 1
    }
  };
}

/**
 * 将 AI 的性格解读合并进本地骨架。
 * 只接受白名单字段，任何缺失都由本地内容补齐。
 */
function mergeReading(base, ai, rawProfile) {
  ai = isObject(ai) ? ai : {};
  var profile = normalizeProfile(rawProfile || base.profile);
  var result = JSON.parse(JSON.stringify(base.reading));

  var title = safeText(ai.title, 12);
  var subtitle = safeText(ai.subtitle, 40);
  if (title) result.title = title;
  if (subtitle) result.subtitle = subtitle;

  var score = clampInt(ai.score, 60, 99, result.score);
  result.score = score;

  var overview = safeText(ai.overview, 220);
  if (overview) result.overview = overview;

  if (Array.isArray(ai.people)) {
    for (var i = 0; i < result.people.length; i++) {
      var p = result.people[i];
      var incoming = null;
      // AI 可能调整顺序；优先按名字对齐，避免把 A 的脸写成 B 的性格。
      for (var k = 0; k < ai.people.length; k++) {
        if (isObject(ai.people[k]) && cleanText(ai.people[k].name, MAX_NAME) === p.name) {
          incoming = ai.people[k];
          break;
        }
      }
      if (!incoming) incoming = ai.people[i];
      if (!isObject(incoming)) continue;
      p.face = safeText(incoming.face || incoming.impression, 220) || p.face;
      p.strengths = safeText(incoming.strengths, 160) || p.strengths;
      p.blindspot = safeText(incoming.blindspot, 160) || p.blindspot;
      p.love = safeText(incoming.love || incoming.loveStyle, 160) || p.love;
      p.role = safeText(incoming.role, 24) || p.role;
      var kws = Array.isArray(incoming.keywords)
        ? incoming.keywords.map(function (k) { return safeText(k, 8); }).filter(Boolean).slice(0, 4)
        : [];
      if (kws.length) p.keywords = kws;
      var arch = safeText(incoming.archetype, 10);
      if (arch) p.archetype = arch;
    }
  }

  var rel = isObject(ai.relationship) ? ai.relationship : isObject(ai.we) ? ai.we : {};
  if (isObject(rel)) {
    result.relationship.chemistry = safeText(rel.chemistry, 240) || result.relationship.chemistry;
    result.relationship.friction = safeText(rel.friction, 200) || result.relationship.friction;
    var relKws = Array.isArray(rel.keywords)
      ? rel.keywords.map(function (k) { return safeText(k, 14); }).filter(Boolean).slice(0, 4)
      : [];
    if (relKws.length) result.relationship.keywords = relKws;
    if (Array.isArray(rel.advice)) {
      var adv = rel.advice.map(function (a) { return safeText(a, 120); }).filter(Boolean).slice(0, 3);
      if (adv.length) result.relationship.advice = adv;
    } else {
      var one = safeText(rel.advice, 160);
      if (one) result.relationship.advice = [one];
    }
  }

  var strategy = isObject(ai.strategy) ? ai.strategy : {};
  var thesis = safeText(strategy.thesis, 120);
  if (thesis) result.strategy.thesis = thesis;
  if (Array.isArray(strategy.principles)) {
    var ps = strategy.principles.map(function (p) { return safeText(p, 100); }).filter(Boolean).slice(0, 6);
    if (ps.length >= 3) result.strategy.principles = ps;
  }

  var tags = Array.isArray(ai.tags) ? ai.tags.map(function (t) { return safeText(t, 8); }).filter(Boolean).slice(0, 5) : [];
  if (tags.length) result.tags = tags;
  result.scoreLabel = profile.mode === 'couple' ? '默契指数' : '自洽指数';
  return result;
}

/**
 * 将 AI 扩写的年度内容合并到骨架上。
 * aiYears 中的每一项按 year 对齐；缺失、空白或格式错误的年份保留本地文本。
 */
function mergeYears(base, aiYears) {
  if (!Array.isArray(aiYears)) return base.years;
  var byYear = {};
  aiYears.forEach(function (y) {
    if (!isObject(y)) return;
    var year = parseInt(y.year, 10);
    if (isFinite(year)) byYear[year] = y;
  });

  base.years.forEach(function (localYear) {
    var incoming = byYear[localYear.year];
    if (!incoming) return;
    var fields = ['summary', 'career', 'love', 'wealth', 'health', 'growth', 'milestone', 'challenge', 'weather'];
    fields.forEach(function (key) {
      var value = safeText(incoming[key], key === 'summary' ? 240 : 200);
      if (value) localYear[key] = value;
    });
    if (Array.isArray(incoming.action)) {
      var actions = incoming.action.map(function (a) { return safeText(a, 100); }).filter(Boolean).slice(0, 4);
      if (actions.length >= 2) localYear.action = actions;
    }
    var letter = safeText(incoming.letter, 260);
    if (letter) localYear.letter = letter;
    var theme = safeText(incoming.theme, 30);
    if (theme) localYear.theme = theme;
    var keyword = safeText(incoming.keyword, 8);
    if (keyword) localYear.keyword = keyword;
    localYear.ai = true;
  });
  return base.years;
}

var LifeEngine = {
  DREAMS: DREAMS,
  HORIZONS: HORIZONS,
  ARCHETYPES: ARCHETYPES,
  PHASES: PHASES,
  normalizeProfile: normalizeProfile,
  generate: generate,
  mergeReading: mergeReading,
  mergeYears: mergeYears,
  hashString: hashString,
  makeSeed: makeSeed,
  cleanText: cleanText
};

/* 网页端：engine.js 由 life/index.html 以普通 <script> 引入。
   这里只补一个浏览器导出，引擎逻辑与 E:\小程序\shared\engine.js 完全一致。 */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = LifeEngine;
}
if (typeof window !== 'undefined') {
  window.LifeEngine = LifeEngine;
}
