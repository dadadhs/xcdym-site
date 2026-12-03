/* ============================================================
   面读 · 从一张照片，读到往后每一年
   1) 浏览器本地用 MediaPipe 468 关键点量面部比例
   2) 把比例翻译成相学语言 / 性格底色
   3) 交给 engine.js（与小程序共用的推演引擎）逐年写满
   ============================================================ */
(function () {
  'use strict';

  var E = window.LifeEngine;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var MODEL_ASSET = './models/face_landmarker.task';
  var WASM_DIR = './vendor/wasm';
  var BUNDLE = './vendor/vision_bundle.mjs';

  /* ---------------- 小工具 ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function scale(v, a, b) { // a→0, b→100（可反向）
    if (a === b) return 50;
    return clamp(((v - a) / (b - a)) * 100, 0, 100);
  }
  function n1(v) { return Math.round(v * 10) / 10; }
  function d2(a, b) { return Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)); }
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 3200);
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* ---------------- 关键点索引（FaceMesh 468） ---------------- */
  var L = {
    top: 10, chin: 152, cheekL: 234, cheekR: 454, templeL: 127, templeR: 356,
    glabella: 168, bridge: 6, noseTip: 4, subnasale: 2, alaL: 98, alaR: 327,
    eyeLo: 33, eyeLi: 133, eyeRi: 362, eyeRo: 263,
    lidLT: 159, lidLB: 145, lidRT: 386, lidRB: 374,
    mouthL: 61, mouthR: 291, lipTop: 0, lipBottom: 17,
    jawL: 172, jawR: 397, jawLn: 132, jawRn: 361, cheekPtL: 50, cheekPtR: 280,
    browL: 105, browR: 334, browInL: 107, browInR: 336,
    foreheadC: 9, chinC: 175
  };

  /* ---------------- 内容库：脸型 ---------------- */
  var SHAPES = {
    long: {
      name: '长脸 · 木型', short: '长脸', element: '木',
      line: '木型人清瘦挺拔，像一棵往上长的树。',
      desc: '脸的纵向比例明显压过横向，轮廓干净、下颌收得利落。相学里把这一类叫木型：主思虑、主长期，做事习惯先想清楚再动，缺点是有时候想得太久。',
      kw: ['清瘦', '慢热', '想得远'], note: '想清楚再动'
    },
    round: {
      name: '圆脸 · 水型', short: '圆脸', element: '水',
      line: '水型人圆润含光，像一块被水磨过的石头。',
      desc: '面部横向饱满、转折柔和，下颌不显棱角。相学里叫水型：主包容、主流动，跟人相处不费力，容易被当成好说话的那一个，但心里其实有自己的水位。',
      kw: ['圆融', '好相处', '心里有数'], note: '不争，但不让'
    },
    square: {
      name: '方脸 · 土型', short: '方脸', element: '土',
      line: '土型人厚重有骨，像一块压得住的地基。',
      desc: '下颌与颧骨几乎同宽，脸型像一块立着的砖。相学里叫土型：主承载、主耐力，是那种说了就做、不轻易改口的人，缺点是转弯慢半拍。',
      kw: ['稳', '有骨', '认死理'], note: '慢一点，但会到'
    },
    heart: {
      name: '心形脸 · 火型', short: '心形脸', element: '火',
      line: '火型人上阔下收，像一簇往上走的火。',
      desc: '额头宽、颧骨在，下巴收得尖，整个轮廓像倒三角。相学里叫火型：主明亮、主表达，注意力来得快去得也快，被人记住的往往是那股劲，而不是细节。',
      kw: ['明亮', '上身快', '要新鲜'], note: '先点燃，再守住'
    },
    diamond: {
      name: '菱形脸 · 金型', short: '菱形脸', element: '金',
      line: '金型人骨相分明，像一把收在鞘里的刀。',
      desc: '颧骨是全脸最宽的位置，额头与下颌都往里收。相学里叫金型：主判断、主分寸，看人看事有自己的一套尺子，不轻易被说动，也不轻易表态。',
      kw: ['有分寸', '眼光准', '不外露'], note: '锋利要收好'
    },
    oval: {
      name: '鹅蛋脸 · 木水之间', short: '鹅蛋脸', element: '木水',
      line: '木水之间的人，骨相与肉感刚好打了个平手。',
      desc: '轮廓顺、比例匀，没有哪一处抢戏，这是最「平均」的一种脸。相学里说这种面相主调和：既能想得远，也能落地，最大的课题反而是——你得自己选一个方向。',
      kw: ['均衡', '好调停', '选择多'], note: '平均的人要自己拿主意'
    }
  };

  /* ---------------- 内容库：五官分支 ---------------- */
  var FEATURES = {
    brow: {
      name: '眉', classic: '保寿官',
      buckets: [
        { tag: '眉展过目', text: '眉比眼长出一截，做事肯铺开，也肯替别人多留一步。这类人不太会当面翻脸，但记账记得很久。' },
        { tag: '眉短而聚', text: '眉形收得紧，注意力很集中，讨厌被打断。好处是效率高，坏处是一件事没做完就不太听得进别的。' },
        { tag: '眉平而缓', text: '眉线走得平，情绪起落不大，属于「先看着，再说话」的类型。别人以为你没意见，其实你在等一个更合适的时机。' }
      ]
    },
    eye: {
      name: '眼', classic: '监察官',
      buckets: [
        { tag: '目圆神定', text: '眼睛开度大，看人的时候很直接，容易让人放下戒备。也因此容易被会说话的人带走，记得给判断多留一晚。' },
        { tag: '目长而静', text: '眼形偏长、开度不大，看起来总像在想事情。你不太主动解释自己，熟人知道你可靠，生人要先花点时间。' },
        { tag: '目秀有神', text: '眼型秀气，眼尾略挑，第一眼容易让人记住。你擅长把话说得漂亮，但真正让人信服的，还是你做完的那件事。' }
      ]
    },
    nose: {
      name: '鼻', classic: '审辨官',
      buckets: [
        { tag: '鼻头有肉', text: '鼻头圆、鼻翼有厚度，相学里说「鼻头有肉，心中无毒」。你处理钱和关系都偏实在，不爱空口许诺。' },
        { tag: '鼻梁秀挺', text: '鼻梁直、鼻头收，主见强，不太肯为了合群改口。适合做需要判断的事，也要注意别把「我有道理」当成「我说了算」。' },
        { tag: '鼻翼舒展', text: '鼻翼开得比较阔，对钱的感觉是流动的：花得出去，也赚得回来。注意给自己留一笔不动用的底钱。' }
      ]
    },
    mouth: {
      name: '口', classic: '出纳官',
      buckets: [
        { tag: '口阔唇厚', text: '嘴比一般人宽，唇也有厚度，表达欲和胃口都不小。你适合把想法说出来，憋着反而容易委屈。' },
        { tag: '唇形分明', text: '上下唇线清楚，说话有条理，也很在意「说得对不对」。有时候为了准确，把一句暖话讲成了结论。' },
        { tag: '口小而紧', text: '嘴收得小，话不多，但每句都有分量。你不喜欢在人多的地方表态，更喜欢事后单独把事说透。' }
      ]
    },
    jaw: {
      name: '颏', classic: '地阁',
      buckets: [
        { tag: '地阁方圆', text: '下颌有肉有角，属于越往后越稳的类型。年轻时的钝感，会在三十岁后变成别人羡慕的「沉得住」。' },
        { tag: '下庭清瘦', text: '下颌线条清瘦，对生活的要求偏精致，宁可少一点也不要将就。注意别把「讲究」变成「挑剔」。' },
        { tag: '下庭收窄', text: '下巴收得比较尖，思路快、审美敏感，接受新东西比同龄人早半步。这类人最需要的是把想法做完，而不是换一个新想法。' }
      ]
    },
    forehead: {
      name: '额', classic: '天庭',
      buckets: [
        { tag: '天庭开阔', text: '额头宽而平满，想事情愿意从大处入手，也容易得到长辈和上司的信任。缺点是眼高手低的时刻会来得比别人早。' },
        { tag: '额角收拢', text: '额头两侧收得比较明显，做事偏独立，不太依赖平台。适合靠手艺和作品说话，不太适合在层级很深的组织里熬。' },
        { tag: '额正而端', text: '额头端正、起伏不大，属于按部就班长起来的类型。你的优势不是爆发，而是十年之后还在原地，且水位更高。' }
      ]
    }
  };

  /* ---------------- 内容库：性格维度 ---------------- */
  var DIMS = [
    {
      id: 'expr', name: '表达力',
      hi: '你想说的话基本都说出去了，很少让别人猜。这让你省下很多误会，也要注意有些话晚三天说效果更好。',
      mid: '你能说，但不抢着说；愿意在熟人面前放开，在生人面前先听。这是很省力的相处方式。',
      lo: '你更习惯用做事代替表态。好处是可靠，代价是别人常常不知道你在想什么，需要偶尔主动交底。'
    },
    {
      id: 'will', name: '决断力',
      hi: '定了就不太回头，别人还在讨论的时候你已经在做了。这种劲适合开新局，但要在「认错」这件事上多留一扇门。',
      mid: '你会权衡，也肯在关键时刻拍板。真正的短板往往不是犹豫，而是拍完板之后还想再听两个人的意见。',
      lo: '你倾向于把选择权留给时间和别人。少做错事，也少拿到本来该属于你的东西——有些门只会开一次。'
    },
    {
      id: 'warm', name: '亲和力',
      hi: '你身上有一种让人放松的东西，陌生人愿意跟你多说两句。这份天赋会带来很多机会，也会带来不太好拒绝的请求。',
      mid: '你不算特别热络，但相处起来舒服。你更擅长长期关系，而不是第一次见面就把场子热起来。',
      lo: '你身上有一点距离感，不熟的人会觉得你不好接近。其实你只是慢，把这份慢说清楚，会省掉很多误会。'
    },
    {
      id: 'focus', name: '专注力',
      hi: '你能在一件事上待很久，这是很稀缺的能力。注意别把「专注」用在一件已经不值得的事上。',
      mid: '你能进入状态，但需要一点仪式感：关掉通知，泡一杯茶。找到那个开关，你的效率会翻倍。',
      lo: '你的注意力容易被新鲜事带走，这不是缺点，但需要一个「收口」的机制——比如每周只允许自己开一个新坑。'
    },
    {
      id: 'imag', name: '想象力',
      hi: '你习惯在事情之外再想一层，容易看到别人看不到的连接。把它落成一个具体的东西，否则它会一直只是感觉。',
      mid: '你有想法，也愿意按现实修正。这种平衡难得，适合做需要既懂表达又懂执行的事。',
      lo: '你更信任确定的东西，不喜欢空谈。这让你少走弯路，也要小心别把「没见过」直接当成「不可能」。'
    }
  ];

  /* ---------------- 十二宫（取六宫） ---------------- */
  function palaceReaders(m) {
    var out = [];

    // 命宫 · 印堂
    var yintang = m.browInner / m.eyeW;
    out.push(yintang > 1.16
      ? { name: '命宫', at: '印堂', verdict: '开阔', tone: 'good', text: '两眉之间留得宽，心里装得下事，也装得下别人的说法。遇事不太钻牛角尖，但决定下得比别人慢一点。' }
      : yintang < 0.98
        ? { name: '命宫', at: '印堂', verdict: '紧致', tone: 'care', text: '印堂收得紧，注意力强，一件事没想通就不太放得下。这种劲头能做深，代价是容易自己跟自己较劲。' }
        : { name: '命宫', at: '印堂', verdict: '适中', tone: 'flat', text: '印堂宽窄适中，遇事能松能紧。你不太走极端，也不太容易被情绪推着做决定。' });

    // 官禄宫 · 天庭
    var upVmax = Math.max(m.upPct, m.midPct, m.lowPct);
    out.push(m.upPct >= upVmax * 0.96
      ? { name: '官禄宫', at: '天庭', verdict: '平满', tone: 'good', text: '上停占得住比例，属于早熟的一类：很早就开始想「我要成为什么样的人」。适合做需要长期规划的事。' }
      : m.upPct < upVmax * 0.55
        ? { name: '官禄宫', at: '天庭', verdict: '略收', tone: 'flat', text: '上停不占优势，说明你的路更多是走出来而不是想出来的。别急着做五年规划，先把眼前三个月做到最好。' }
        : { name: '官禄宫', at: '天庭', verdict: '端正', tone: 'flat', text: '天庭比例端正，按部就班也能往上走。你的上升不靠一次跳跃，靠的是没有断档。' });

    // 财帛宫 · 鼻
    out.push(m.noseW > 0.256
      ? { name: '财帛宫', at: '鼻', verdict: '丰厚', tone: 'good', text: '鼻头与鼻翼都有厚度，对钱的感受是具体的：你更相信赚到的，而不是听到的。适合做有积累的生意或手艺。' }
      : m.noseW < 0.232
        ? { name: '财帛宫', at: '鼻', verdict: '清秀', tone: 'flat', text: '鼻形秀气，对钱的态度偏轻盈，不太愿意为钱委屈自己。好处是自在，要注意别把「计划」一直往后拖。' }
        : { name: '财帛宫', at: '鼻', verdict: '匀称', tone: 'flat', text: '鼻形匀称，收支有度。你不是暴富型，但也不太会破财，慢慢攒是最适合你的路。' });

    // 夫妻宫 · 眼尾
    out.push(m.eyeOpen > 0.30
      ? { name: '夫妻宫', at: '眼尾', verdict: '舒展', tone: 'good', text: '眼形开得舒展，感情里给得起空间。你不喜欢黏，也不喜欢被黏，长久的相处反而更适合你。' }
      : m.eyeOpen < 0.24
        ? { name: '夫妻宫', at: '眼尾', verdict: '内敛', tone: 'flat', text: '眼形收得紧，感情上偏谨慎，先观察很久才肯靠近。一旦认了，反而比谁都稳。' }
        : { name: '夫妻宫', at: '眼尾', verdict: '适中', tone: 'flat', text: '眼尾不张扬也不躲闪，关系里你更在意节奏对不对，而不是热闹不热闹。' });

    // 田宅宫 · 眉眼之间
    out.push(m.browEyeGap > 0.15
      ? { name: '田宅宫', at: '眉眼间', verdict: '宽', tone: 'good', text: '眉眼之间留白大，心宽、住处讲究，对「家」的要求比对自己高。你愿意为舒服的生活多付一点钱。' }
      : m.browEyeGap < 0.125
        ? { name: '田宅宫', at: '眉眼间', verdict: '窄', tone: 'care', text: '眉眼贴得近，事情一来就先上心，属于很难真正放松的类型。要刻意练习「今天不想事」的能力。' }
        : { name: '田宅宫', at: '眉眼间', verdict: '中', tone: 'flat', text: '眉眼之间的距离适中，你对生活的讲究刚刚好：不将就，也不折腾。' });

    // 福德宫 · 地阁
    out.push(m.lowPct > 43
      ? { name: '福德宫', at: '地阁', verdict: '有承', tone: 'good', text: '下停饱满，越往后越有福气的那种长相。年轻时容易显得钝，中年以后会变成定力。' }
      : m.lowPct < 39
        ? { name: '福德宫', at: '地阁', verdict: '清简', tone: 'flat', text: '下庭清简，对享受的要求不高，更在意心里安不安。这类人不太需要热闹，需要的是有意义的日常。' }
        : { name: '福德宫', at: '地阁', verdict: '端正', tone: 'flat', text: '地阁端正，晚年的底气来自中年时攒下的关系与习惯，不用刻意求福，把日子过稳就好。' });

    return out;
  }

  /* ---------------- 气色 ---------------- */
  function auraOf(luma, warmth) {
    if (luma > 168) return { tag: '明润', text: '是休息得还不错的样子。眼下这段时间你大概处在「事情多但还撑得住」的状态，趁这个劲把要紧的事往前推一格。' };
    if (luma > 132) return { tag: '温和', text: '看不出大起大落，属常态。看不出大起大落，说明你最近的日子是有节奏的——保持这个节奏，比突然发狠更有用。' };
    if (luma > 96) return { tag: '略沉', text: '偏沉一点，可能是这段时间睡得晚、想得多。这一年最重要的不是加把劲，而是把睡眠和一顿正经饭吃回来。' };
    return { tag: '清冷', text: '光线偏暗，气色看起来清冷。如果最近确实累，别硬撑：把最耗人的那件事往后放两周，天不会塌。' };
  }

  /* ---------------- 测量 ---------------- */
  // 全部在真实像素坐标里量，保证「横向/纵向」可比
  function measure(lms, imgW, imgH, faceBox, pixStat) {
    var p = function (i) { return { x: lms[i].x * imgW, y: lms[i].y * imgH }; };
    var y = function (i) { return lms[i].y * imgH; };
    var x = function (i) { return lms[i].x * imgW; };

    var faceH = Math.abs(y(L.top) - y(L.chin));
    var faceW = d2(p(L.cheekL), p(L.cheekR));
    var r = faceW / faceH;

    var browY = (y(L.browL) + y(L.browR)) / 2;
    var up = Math.max(browY - y(L.top), 1);
    var mid = Math.max(y(L.subnasale) - browY, 1);
    var low = Math.max(y(L.chin) - y(L.subnasale), 1);
    var sum = up + mid + low;

    var eyeWL = d2(p(L.eyeLo), p(L.eyeLi));
    var eyeWR = d2(p(L.eyeRi), p(L.eyeRo));
    var eyeW = (eyeWL + eyeWR) / 2;
    var lidL = d2(p(L.lidLT), p(L.lidLB));
    var lidR = d2(p(L.lidRT), p(L.lidRB));
    var eyeMidY = (y(L.lidLT) + y(L.lidLB) + y(L.lidRT) + y(L.lidRB)) / 4;

    var midX = (x(L.cheekL) + x(L.cheekR)) / 2;
    var symErr = 0;
    [[L.eyeLo, L.eyeRo], [L.eyeLi, L.eyeRi], [L.mouthL, L.mouthR], [L.jawL, L.jawR], [L.cheekPtL, L.cheekPtR]]
      .forEach(function (pair) {
        symErr += Math.abs((midX - x(pair[0])) - (x(pair[1]) - midX));
      });
    symErr = symErr / 5 / faceW;

    // 眼尾到脸缘的余量（夫妻宫）
    var outerL = Math.min(x(L.eyeLo), x(L.eyeLi));
    var outerR = Math.max(x(L.eyeRo), x(L.eyeRi));

    return {
      r: r,
      upPct: (up / sum) * 100,
      midPct: (mid / sum) * 100,
      lowPct: (low / sum) * 100,
      upRaw: up, midRaw: mid, lowRaw: low,
      fiveEyes: faceW / eyeW,
      eyeW: eyeW,
      eyeWr: eyeW / faceW,
      eyeOpen: ((lidL + lidR) / 2) / eyeW,
      eyeGap: d2(p(L.eyeLi), p(L.eyeRi)) / faceW,
      eyeTailGap: (faceW / 2 - Math.max(midX - outerL, outerR - midX)) / faceW,
      browW: d2(p(L.browL), p(L.browR)) / faceW,
      browInner: d2(p(L.browInL), p(L.browInR)),
      browEyeGap: (eyeMidY - browY) / faceH,
      noseLen: Math.abs(y(L.subnasale) - y(L.glabella)) / faceH,
      noseW: d2(p(L.alaL), p(L.alaR)) / faceW,
      mouthW: d2(p(L.mouthL), p(L.mouthR)) / faceW,
      lipThick: d2(p(L.lipTop), p(L.lipBottom)) / faceH,
      jawW: d2(p(L.jawL), p(L.jawR)) / faceW,
      chinW: d2(p(L.jawLn), p(L.jawRn)) / faceW,
      cheekPtW: d2(p(L.cheekPtL), p(L.cheekPtR)) / faceW,
      foreheadW: d2(p(L.templeL), p(L.templeR)) / faceW,
      symErr: symErr,
      boxFrac: faceBox.h,
      yaw: Math.abs(x(L.noseTip) - midX) / (faceW / 2),
      roll: Math.abs(y(L.eyeLo) - y(L.eyeRo)) / faceW,
      smile: (pixStat.smile || 0),
      luma: pixStat.luma,
      warmth: pixStat.warmth
    };
  }

  /* ---------------- 判型（阈值按实测人群分布校准） ---------------- */
  function pickShape(m) {
    var r = m.r, jw = m.jawW;
    var id;
    if (r < 0.818) id = 'long';
    else if (jw >= 0.803) id = 'square';
    else if (r >= 0.84 && jw < 0.788) id = 'diamond';
    else if (r >= 0.853) id = 'round';
    else if (r >= 0.826 && jw < 0.792) id = 'heart';
    else id = 'oval';
    return { id: id, data: SHAPES[id] };
  }

  /* ---------------- 性格五维 ---------------- */
  function personaOf(m) {
    var s = {
      expr: 0.5 * scale(m.mouthW, 0.345, 0.465) + 0.22 * scale(m.eyeOpen, 0.20, 0.335) + 0.28 * scale(m.smile, 0.02, 0.6),
      will: 0.45 * scale(m.jawW, 0.776, 0.812) + 0.3 * scale(m.r, 0.802, 0.875) + 0.25 * scale(m.browW, 0.585, 0.635),
      warm: 0.4 * scale(m.smile, 0.02, 0.55) + 0.22 * scale(m.lipThick, 0.10, 0.18) + 0.38 * scale(m.r, 0.80, 0.875),
      focus: 0.3 * scale(m.eyeOpen, 0.34, 0.21) + 0.34 * scale(m.jawW, 0.776, 0.812) + 0.36 * scale(m.browEyeGap, 0.11, 0.165),
      imag: 0.4 * scale(m.r, 0.885, 0.805) + 0.3 * scale(m.eyeWr, 0.16, 0.20) + 0.3 * scale(m.symErr, 0.01, 0.13)
    };
    var arr = DIMS.map(function (d) {
      var val = Math.round(42 + clamp(s[d.id], 0, 100) * 0.46); // 42 ~ 88
      var level = val >= 72 ? 'hi' : val >= 58 ? 'mid' : 'lo';
      return { id: d.id, name: d.name, value: val, level: level, text: d[level] };
    });
    arr.sort(function (a, b) { return b.value - a.value; });
    return arr;
  }

  /* ---------------- 综合解读：生成 aiLike，交给 engine 合并 ---------------- */
  var DIM_ADJ = {
    expr: '直接', will: '有主见', warm: '好接近', focus: '沉得住', imag: '有想象力'
  };
  function dimWord(d) { return DIM_ADJ[d.id] || d.name; }
  function dimLoText(id) {
    var t = '';
    DIMS.forEach(function (d) { if (d.id === id) t = d.lo; });
    return t;
  }
  function soloizeText(t) {
    return String(t || '')
      .replace(/共同账户之外，各自/g, '账户之外，自己')
      .replace(/各自/g, '自己')
      .replace(/彼此/g, '自己')
      .replace(/你们/g, '你')
      .replace(/两个人/g, '一个人');
  }
  function stopWordOf(m) {
    var vmax = Math.max(m.upPct, m.midPct, m.lowPct);
    if (m.upPct >= vmax * 0.96) return '上停开阔';
    if (m.lowPct >= vmax * 0.96) return '下停有承';
    if (m.midPct >= vmax * 0.96) return '中停饱满';
    return '三停匀停';
  }

  function buildReading(m, shape, persona, palaces, aura, ctx) {
    var top = persona[0], second = persona[1], lowDim = persona[persona.length - 1];
    var shapeD = shape.data;
    var gender = ctx.gender;

    var stopWord = stopWordOf(m);

    var name = ctx.name || '你';
    var fiveEyesWord = m.fiveEyes > 5.2 ? '眼距偏宽，看人看事留得住余地'
      : m.fiveEyes < 4.8 ? '五官排得紧凑，注意力集中，也容易把自己绷紧'
      : '排布接近古法说的那个数，属于耐看型';

    var faceText =
      '照片里的你，是' + shapeD.short + '的骨相，' + stopWord + '，' + aura.tag + '。' +
      '五眼比例约 ' + n1(m.fiveEyes) + '，' + fiveEyesWord + '。' +
      '性格上最外露的是' + top.name + '（' + top.value + '），最收着的是' + lowDim.name + '（' + lowDim.value + '）。';

    var overview;
    if (ctx.mode === 'couple' && ctx.shapeB) {
      overview = (ctx.city ? '在' + ctx.city + '，' : '') +
        name + '是' + shapeD.short + '，' + (ctx.nameB || 'TA') + '是' + ctx.shapeB.short + '。' +
        '一张脸写着「' + shapeD.note + '」，一张写着「' + (ctx.noteB || '按自己的节奏走') + '」——摩擦会有，但刚好互相补上了对方的缺口。' +
        '这份年历按你们两个人的年纪一年一年排下去，读到哪一年觉得不对，改掉就好。';
    } else {
      overview = (ctx.city ? '在' + ctx.city + '，' : '') +
        name + '是' + shapeD.short + '的骨相，' + stopWord + '，气色' + aura.tag + '。' +
        shapeD.line +
        '第一眼给人的印象是' + dimWord(top) + '，熟了以后，别人才会发现你其实' + dimWord(second) + '。' +
        '这份年历按你的年纪一年一年排下去，读到哪一年觉得不对，改掉就好。';
    }

    var strengths = top.text;
    var blindspot = lowDim.text;
    var love = m.smile > 0.25
      ? '你笑起来的时候整张脸会松下来，这是你最好的社交资本。喜欢一个人时，你更愿意用做事表达，而不是用嘴。'
      : '你不太主动示好，感情里偏慢热。真正让你安心的是对方稳定的在场，而不是热烈的表达。';

    var relChem = ctx.mode === 'couple'
      ? '两张脸放在一起，' + shapeD.short + '遇上' + (ctx.shapeB ? ctx.shapeB.short : '另一种骨相') + '。一个' + shapeD.note + '，一个' + (ctx.noteB || '按自己的节奏走') + '，摩擦会有，但刚好互相补上了对方的缺口。'
      : '你和自己的关系，是所有未来的地基。' + shapeD.line + '你要练的不是更努力，而是把' + lowDim.name + '这件事，当成正经事来练。';

    var relFric = '当' + lowDim.name + '不够用的时候，你容易在最关键的那一步停下来，然后告诉自己「还没准备好」。';

    var advices = [
      '把' + top.name + '用在能积累的事上，别浪费在证明自己。',
      '给自己定一个「收口」规则：同时只推进两件事，第三件写下来，明年再说。',
      '每年做一次体检、一次长谈——身体的账和关系的账，都不能拖到最后一起还。'
    ];

    var tags = [shapeD.short, shapeD.element + '型', stopWord, aura.tag, shapeD.kw[0]];


    var out = {
      title: shapeD.element + '型 · ' + shapeD.kw[0],
      subtitle: '三停、五眼与气色，读到的一点点你',
      score: clamp(Math.round(74 + (top.value - 62) * 0.22 + (m.smile > 0.3 ? 3 : 0)), 66, 90),
      overview: overview,
      people: [{
        name: ctx.name,
        face: faceText,
        strengths: strengths,
        blindspot: blindspot,
        love: love,
        keywords: [shapeD.kw[0], top.name, shapeD.kw[1]],
        role: shapeD.note
      }],
      relationship: { chemistry: relChem, friction: relFric, advice: advices, keywords: [shapeD.kw[0] + ' × 长期', shapeD.note] },
      tags: tags
    };

    // 双人模式：把第二张脸也写进去（没检测到就交给引擎推演）
    if (ctx.mode === 'couple' && ctx.B) {
      var bm = ctx.B.m, bs = ctx.B.shape.data, bp = ctx.B.persona;
      var bTop = bp[0], bLow = bp[bp.length - 1];
      out.people.push({
        name: ctx.nameB,
        face: '照片里的' + ctx.nameB + '，是' + bs.short + '的骨相，' + stopWordOf(bm) + '，' + ctx.B.aura.tag + '。' +
          '最外露的是' + bTop.name + '（' + bTop.value + '），最收着的是' + bLow.name + '（' + bLow.value + '）。',
        strengths: bTop.text,
        blindspot: dimLoText(bLow.id),
        love: bm.smile > 0.25 ? '笑起来的时候整张脸会松下来，是你最好看也最容易被记住的样子。' : '不太主动示好，但认定了就很稳。',
        keywords: [bs.kw[0], bTop.name, bs.kw[1]],
        role: bs.note
      });
    }
    return out;
  }

  /* ---------------- 图片与像素统计 ---------------- */
  function drawToCanvas(src, maxSide) {
    var w = src.width, h = src.height;
    var k = Math.min(1, maxSide / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  function pixelStat(canvas, box) {
    var ctx = canvas.getContext('2d');
    var x0 = Math.max(0, Math.floor(box.x * canvas.width));
    var y0 = Math.max(0, Math.floor(box.y * canvas.height));
    var w = Math.max(4, Math.floor(box.w * canvas.width));
    var h = Math.max(4, Math.floor(box.h * canvas.height));
    w = Math.min(w, canvas.width - x0);
    h = Math.min(h, canvas.height - y0);
    var data;
    try { data = ctx.getImageData(x0, y0, w, h).data; } catch (e) { return { luma: 140, warmth: 1 }; }
    var r = 0, g = 0, b = 0, n = 0;
    for (var i = 0; i < data.length; i += 16) {
      r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    }
    if (!n) return { luma: 140, warmth: 1 };
    r /= n; g /= n; b /= n;
    return { luma: 0.299 * r + 0.587 * g + 0.114 * b, warmth: r / (b + 1) };
  }

  /* ---------------- MediaPipe ---------------- */
  var landmarkerPromise = null;
  function getLandmarker() {
    if (landmarkerPromise) return landmarkerPromise;
    landmarkerPromise = (async function () {
      var mod = await import(BUNDLE);
      var fileset = await mod.FilesetResolver.forVisionTasks(WASM_DIR);
      var opts = {
        baseOptions: { modelAssetPath: MODEL_ASSET, delegate: 'GPU' },
        runningMode: 'IMAGE',
        numFaces: 2,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35
      };
      try {
        return await mod.FaceLandmarker.createFromOptions(fileset, opts);
      } catch (e) {
        opts.baseOptions.delegate = 'CPU';
        return await mod.FaceLandmarker.createFromOptions(fileset, opts);
      }
    })();
    landmarkerPromise.catch(function () { landmarkerPromise = null; });
    return landmarkerPromise;
  }

  /* ---------------- 状态 ---------------- */
  var state = {
    file: null, bitmap: null, url: null,
    faces: [],            // [{landmarks, blendshapes, metrics, traits}]
    lastResult: null,
    mode: 'solo',
    horizon: 10,
    dreams: ['home', 'career'],
    gender: '',
    stream: null,
    facing: 'user'
  };

  function show(stage) {
    ['intro', 'camera', 'form', 'loading', 'report'].forEach(function (k) {
      var el = $('#stage-' + k);
      if (!el) return;
      if (k === stage) {
        el.hidden = false;
        el.classList.remove('enter');
        void el.offsetWidth;
        el.classList.add('enter');
      } else {
        el.hidden = true;
      }
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- 照片载入 ---------------- */
  async function loadFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('请选一张图片'); return; }
    state.file = file;
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = URL.createObjectURL(file);
    if (state.bitmap && state.bitmap.close) { try { state.bitmap.close(); } catch (e) {} }
    state.bitmap = null;

    var img = $('#photo-preview');
    img.src = state.url;

    try {
      if (window.createImageBitmap) {
        state.bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      }
    } catch (e) { state.bitmap = null; }

    if (!state.bitmap) {
      state.bitmap = await new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () { res(im); };
        im.onerror = rej;
        im.src = state.url;
      });
    }

    show('form');
    await analyzePhoto();
  }

  /* ---------------- 分析（进入填写页就先做一次，好给照片质量反馈） ---------------- */
  async function analyzePhoto() {
    var note = $('#check-note');
    note.className = 'check-note';
    note.textContent = '正在定位面部关键点……（第一次会慢一点）';
    state.faces = [];
    clearOverlay();

    try {
      var lm = await getLandmarker();
      var canvas = drawToCanvas(state.bitmap, 1024);
      state.workCanvas = canvas;
      var res = lm.detect(canvas);
      var list = (res.faceLandmarks || []).slice(0, 2);
      if (!list.length) {
        note.className = 'check-note warn';
        note.textContent = '没找到正脸。换成光线好一点、正对镜头、能看清整张脸的照片再试一次。';
        return;
      }
      var faces = list.map(function (lms, i) {
        var xs = lms.map(function (p) { return p.x; });
        var ys = lms.map(function (p) { return p.y; });
        var box = {
          x: Math.min.apply(null, xs), y: Math.min.apply(null, ys),
          w: Math.max.apply(null, xs) - Math.min.apply(null, xs),
          h: Math.max.apply(null, ys) - Math.min.apply(null, ys)
        };
        var bs = res.faceBlendshapes && res.faceBlendshapes[i]
          ? res.faceBlendshapes[i].categories : [];
        var smile = 0, cnt = 0;
        bs.forEach(function (c) {
          if (c.categoryName === 'mouthSmileLeft' || c.categoryName === 'mouthSmileRight') { smile += c.score; cnt++; }
        });
        smile = cnt ? smile / cnt : 0;
        var ps = pixelStat(canvas, { x: box.x + box.w * 0.2, y: box.y + box.h * 0.4, w: box.w * 0.6, h: box.h * 0.4 });
        ps.smile = smile;
        var m = measure(lms, canvas.width, canvas.height, box, ps);
        return { landmarks: lms, box: box, metrics: m, smile: smile };
      });
      // 按画面从左到右
      faces.sort(function (a, b) { return a.box.x - b.box.x; });
      state.faces = faces;

      var f0 = faces[0].metrics;
      var problems = [];
      if (f0.boxFrac < 0.22) problems.push('脸在画面里偏小');
      if (f0.yaw > 0.13) problems.push('头部有点侧');
      if (f0.roll > 0.07) problems.push('头有点歪');
      if (f0.luma < 62) problems.push('光线偏暗');
      if (f0.luma > 246) problems.push('有点过曝');

      drawOverlay(faces[0]);

      if (problems.length) {
        note.className = 'check-note warn';
        note.textContent = '检测到了，但' + problems.join('、') + '，结果可能不准。建议重拍一张。';
      } else if (state.mode === 'couple' && faces.length < 2) {
        note.className = 'check-note warn';
        note.textContent = '合影里只找到一张脸。想读两个人的话，换一张两个人都清楚的照片；也可以继续，TA 的部分会先按推演补上。';
      } else {
        note.className = 'check-note ok';
        note.textContent = '已定位 ' + (faces.length) + ' 张脸 · ' + SHAPES[pickShape(f0).id].short +
          ' · ' + stopWordOf(f0) + ' · 气色 ' + auraOf(f0.luma, f0.warmth).tag;
      }
    } catch (err) {
      console.error(err);
      note.className = 'check-note warn';
      note.textContent = '识别引擎没加载起来（可能是网络或浏览器不支持 WebAssembly）。这张照片先存在本地，刷新后再试一次。';
    }
  }

  function clearOverlay() {
    var c = $('#overlay');
    c.width = 1; c.height = 1;
  }

  function drawOverlay(face) {
    var img = $('#photo-preview');
    var c = $('#overlay');
    var paint = function () {
      var w = img.clientWidth, h = img.clientHeight;
      if (!w || !h) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = w * dpr; c.height = h * dpr;
      var g = c.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      var lms = face.landmarks;
      var px = function (i) { return { x: lms[i].x * w, y: lms[i].y * h }; };

      g.strokeStyle = 'rgba(255,214,180,.95)';
      g.fillStyle = 'rgba(255,206,166,.98)';
      g.lineWidth = 1.3;
      g.shadowColor = 'rgba(0,0,0,.55)';
      g.shadowBlur = 3;

      // 三停横线
      var browY = (px(L.browL).y + px(L.browR).y) / 2;
      [px(L.top).y, browY, px(L.subnasale).y, px(L.chin).y].forEach(function (yy, i) {
        g.globalAlpha = i === 1 || i === 2 ? 0.95 : 0.55;
        g.beginPath(); g.moveTo(px(L.top).x - w * 0.06, yy); g.lineTo(px(L.top).x + w * 0.06, yy); g.stroke();
      });
      // 中线
      g.globalAlpha = 0.35;
      g.beginPath(); g.moveTo(px(L.top).x, px(L.top).y); g.lineTo(px(L.top).x, px(L.chin).y); g.stroke();

      // 五官点
      g.globalAlpha = 1;
      [[L.eyeLo, L.eyeLi], [L.eyeRi, L.eyeRo], [L.alaL, L.alaR], [L.mouthL, L.mouthR], [L.glabella], [L.noseTip], [L.subnasale]].forEach(function (pair, idx) {
        pair.forEach(function (i) {
          var p = px(i);
          g.beginPath(); g.arc(p.x, p.y, idx < 2 ? 2.6 : 2, 0, Math.PI * 2); g.fill();
        });
      });

      // 面部椭圆
      g.globalAlpha = 0.8;
      g.setLineDash([4, 4]);
      var cx = (px(L.cheekL).x + px(L.cheekR).x) / 2;
      var cy = (px(L.top).y + px(L.chin).y) / 2;
      var rw = Math.abs(px(L.cheekR).x - px(L.cheekL).x) / 2;
      var rh = Math.abs(px(L.chin).y - px(L.top).y) / 2;
      g.beginPath(); g.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      g.shadowBlur = 0;
    };
    if (img.complete && img.clientWidth) paint();
    else img.onload = paint;
  }

  /* ---------------- 相机 ---------------- */
  async function openCamera() {
    show('camera');
    await startStream();
  }
  async function startStream() {
    stopStream();
    try {
      state.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false
      });
      var v = $('#cam-video');
      v.srcObject = state.stream;
      await v.play().catch(function () {});
      $('#cam-video').style.transform = state.facing === 'user' ? 'scaleX(-1)' : 'none';
    } catch (e) {
      toast('打不开摄像头。检查一下浏览器的相机权限，或者直接用「上传一张照片」。', 4200);
      show('intro');
    }
  }
  function stopStream() {
    if (state.stream) {
      state.stream.getTracks().forEach(function (t) { t.stop(); });
      state.stream = null;
    }
  }
  function shoot() {
    var v = $('#cam-video');
    if (!v.videoWidth) { toast('摄像头还没准备好'); return; }
    var c = document.createElement('canvas');
    var size = Math.min(v.videoWidth, v.videoHeight);
    c.width = size; c.height = size;
    var g = c.getContext('2d');
    if (state.facing === 'user') { g.translate(size, 0); g.scale(-1, 1); }
    g.drawImage(v, (v.videoWidth - size) / 2, (v.videoHeight - size) / 2, size, size, 0, 0, size, size);
    c.toBlob(function (blob) {
      stopStream();
      var f = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
      loadFile(f);
    }, 'image/jpeg', 0.92);
  }

  /* ---------------- 表单 ---------------- */
  function bindForm() {
    $('#seg-mode').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $$('#seg-mode button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      state.mode = b.dataset.v;
      document.body.classList.toggle('is-couple', state.mode === 'couple');
      if (state.faces.length) analyzePhoto();
    });
    $('#seg-horizon').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $$('#seg-horizon button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      state.horizon = parseInt(b.dataset.v, 10);
    });
    $('#chips-dreams').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var id = b.dataset.v;
      var i = state.dreams.indexOf(id);
      if (i >= 0) {
        if (state.dreams.length === 1) { toast('至少留一个愿望'); return; }
        state.dreams.splice(i, 1); b.classList.remove('on');
      } else {
        if (state.dreams.length >= 4) { toast('最多选 4 个，太多就不像愿望了'); return; }
        state.dreams.push(id); b.classList.add('on');
      }
    });
    $('#in-gender').addEventListener('change', function () { state.gender = this.value; });
  }

  function readForm() {
    var couples = state.mode === 'couple';
    var name1 = ($('#in-name1').value || '').trim() || '你';
    var name2 = ($('#in-name2').value || '').trim() || 'TA';
    var b1 = parseInt($('#in-birth1').value, 10);
    var b2 = parseInt($('#in-birth2').value, 10);
    var err = $('#form-err');
    if (!isFinite(b1) || b1 < 1930 || b1 > 2018) { toast('填一下你的出生年份（1930–2018），年历要按年龄写'); $('#in-birth1').focus(); return null; }
    if (couples && (!isFinite(b2) || b2 < 1930 || b2 > 2018)) { toast('填一下 TA 的出生年份'); $('#in-birth2').focus(); return null; }
    return {
      mode: state.mode,
      names: couples ? [name1, name2] : [name1],
      birthYears: couples ? [b1, b2] : [b1],
      city: ($('#in-city').value || '').trim(),
      dreams: state.dreams.slice(0),
      horizon: state.horizon,
      currentYear: new Date().getFullYear()
    };
  }

  /* ---------------- 生成 ---------------- */
  var LOAD_STEPS = [
    '载入识别引擎',
    '定位面部关键点',
    '量三停、五眼、五官',
    '写性格底色',
    '编排往后每一年，并画出那一年的样子'
  ];

  function setLoadStep(i, doneAll) {
    var list = $('#load-steps');
    $$('li', list).forEach(function (li, k) {
      li.classList.toggle('act', k === i && !doneAll);
      li.classList.toggle('done', k < i || doneAll);
    });
    $('#load-bar-fill').style.width = doneAll ? '100%' : (i / LOAD_STEPS.length) * 100 + '%';
  }

  async function run() {
    var form = readForm();
    if (!form) return;
    if (!state.bitmap) { toast('先选一张照片'); show('intro'); return; }
    if (!state.faces.length) {
      await analyzePhoto();
      if (!state.faces.length) { toast('这张照片里没找到正脸，换一张试试'); return; }
    }

    show('loading');
    var ul = $('#load-steps');
    ul.innerHTML = LOAD_STEPS.map(function (s) { return '<li><span class="dot"></span>' + s + '</li>'; }).join('');
    setLoadStep(0);

    var t0 = Date.now();
    try {
      if (!landmarkerPromise) {
        await getLandmarker();
      } 
      setLoadStep(1);
      // 若换了模式（单人/双人）重新检一次，确保张数正确
      var needFaces = form.mode === 'couple' ? 2 : 1;
      if (state.faces.length < needFaces) await analyzePhoto();

      await wait(260);
      setLoadStep(2);
      var fA = state.faces[0];
      if (!fA) throw new Error('no-face');
      var mA = fA.metrics;

      await wait(260);
      setLoadStep(3);

      var shapeA = pickShape(mA);
      var personaA = personaOf(mA);
      var palacesA = palaceReaders(mA);
      var auraA = auraOf(mA.luma, mA.warmth);

      var fB = state.faces[1] || null;
      var shapeB = fB ? pickShape(fB.metrics) : null;
      var personaB = fB ? personaOf(fB.metrics) : null;

      var ctx = {
        name: form.names[0], nameB: form.names[1] || 'TA', city: form.city, mode: form.mode, gender: state.gender,
        shapeB: shapeB ? shapeB.data : null, noteB: shapeB ? shapeB.data.note : '',
        B: fB ? { m: fB.metrics, shape: shapeB, persona: personaB, aura: auraOf(fB.metrics.luma, fB.metrics.warmth) } : null
      };
      var reading = buildReading(mA, shapeA, personaA, palacesA, auraA, ctx);

      await wait(300);
      setLoadStep(4);

      var seed = [n1(mA.r * 100), n1(mA.mouthW * 1000), n1(mA.jawW * 1000), n1(mA.upPct), n1(mA.eyeOpen * 1000), form.names.join(''), form.birthYears.join('')].join('|');
      var res = E.generate(form, { seed: seed, engine: 'face' });
      res.reading = E.mergeReading(res, reading, form);
      if (form.mode === 'solo') res.years.forEach(soloizeYear);

      // 每年写具体的事（纯本地，依据年龄/梦想/城市）
      if (window.FaceScript) {
        try { window.FaceScript.decorate(res); } catch (e) { console.warn('[face] 年历剧本生成失败：', e); }
      }

      // 每年一张配图：本地抠图，照片不出这台设备
      state.portrait = null;
      if (window.FacePortrait && state.workCanvas && state.faces[0]) {
        try {
          // 加了超时兜底：抠图卡住就退回直接裁切，不让报告卡在加载页
          state.portrait = await Promise.race([
            window.FacePortrait.prepare(state.workCanvas, state.faces[0].box),
            new Promise(function (r) { setTimeout(function () { r(null); }, 6000); })
          ]);
        } catch (e) { console.warn('[face] 配图准备失败：', e); }
      }

      // 风景背景：本地 webp，先取到再渲染，否则第一屏会是空底
      if (window.FacePortrait && window.FacePortrait.warmup) {
        try {
          await Promise.race([
            window.FacePortrait.warmup(),
            new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })
          ]);
        } catch (e) { console.warn('[face] 背景图加载失败：', e); }
      }

      await wait(340);
      setLoadStep(0, true);

      state.lastResult = { res: res, mA: mA, shapeA: shapeA, personaA: personaA, palacesA: palacesA, auraA: auraA, shapeB: shapeB, personaB: personaB, form: form };
      renderReport(state.lastResult);
      show('report');
      setTimeout(function () { window.scrollTo({ top: 0 }); }, 60);
    } catch (err) {
      console.error(err);
      toast('读脸这一步没成功：' + (err && err.message ? err.message : '未知错误') + '。可以换一张更清楚的正脸照，或刷新页面再试。', 5000);
      show('form');
    }
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* 单人模式：把「一起 / 各自 / 彼此」这类双人措辞换掉 */
  function soloizeYear(y) {
    var fix = function (s) {
      if (!s) return s;
      return String(s)
        .replace(/一起挑/g, '挑')
        .replace(/一起/g, '自己')
        .replace(/各自/g, '自己')
        .replace(/彼此/g, '自己')
        .replace(/你们/g, '你')
        .replace(/两个人/g, '一个人')
        .replace(/共同目标/g, '目标')
        .replace(/共同的/g, '自己的')
        .replace(/取交集/g, '圈出最想要的一个')
        .replace(/我们/g, '我');
    };
    y.theme = fix(y.theme);
    y.milestone = fix(y.milestone);
    y.action = (y.action || []).map(fix);
    y.summary = fix(y.summary);
    y.challenge = fix(y.challenge);
    return y;
  }

  /* ---------------- 报告渲染 ---------------- */
  function ganzhi(year) {
    var stem = '甲乙丙丁戊己庚辛壬癸';
    var branch = '子丑寅卯辰巳午未申酉戌亥';
    var i = ((year - 4) % 10 + 10) % 10;
    var j = ((year - 4) % 12 + 12) % 12;
    return stem[i] + branch[j];
  }

  function renderReport(st) {
    var res = st.res, r = res.reading, form = st.form;
    var shapeD = st.shapeA.data;
    var years = res.years;

    $('#r-title').textContent = r.title || '—';
    $('#r-sub').textContent = r.subtitle || '';
    var age = form.birthYears[0] ? form.currentYear - form.birthYears[0] : null;
    var metaNames = form.mode === 'couple' ? form.names.join(' & ') : (form.names[0] || '你');
    var metaAge = form.mode === 'couple'
      ? (form.birthYears[0] ? (form.currentYear - form.birthYears[0]) + ' / ' + (form.currentYear - form.birthYears[1]) + ' 岁' : '')
      : (age ? age + ' 岁' : '');
    $('#r-meta').textContent = metaNames + (form.city ? ' · ' + form.city : '') +
      (metaAge ? ' · ' + metaAge : '') + ' · ' + years[0].year + '—' + years[years.length - 1].year;

    // 分数环
    var score = clamp(r.score || 82, 0, 99);
    $('#r-score-num').textContent = score;
    $('#r-score-label').textContent = r.scoreLabel || '自洽指数';
    var circ = 2 * Math.PI * 52;
    var fg = $('#ring-fg');
    fg.style.strokeDasharray = circ;
    fg.style.strokeDashoffset = circ;
    setTimeout(function () { fg.style.strokeDashoffset = circ * (1 - score / 100); }, 120);

    $('#r-tags').innerHTML = (r.tags || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');
    if (state.url) $('#r-thumb').src = state.url;
    $('#r-overview').textContent = r.overview || '';

    /* 01 面部图谱 */
    $('#shape-name').textContent = (form.mode === 'couple' ? form.names[0] + ' · ' : '') + shapeD.name;
    if (form.mode === 'couple') {
      var h2s = $$('.r-sec h2');
      if (h2s[1]) h2s[1].textContent = '性格底色 · ' + form.names[0];
      if (h2s[2]) h2s[2].textContent = '宫位细读 · ' + form.names[0];
    }
    $('#shape-tags').innerHTML =
      '<span>' + shapeD.element + '型</span>' +
      '<span>' + Math.round(st.mA.fiveEyes * 10) / 10 + ' 眼比例</span>' +
      '<span>' + st.auraA.tag + '</span>';
    var person = r.people[0] || {};
    $('#shape-desc').textContent = shapeD.desc + ' ' + (person.face || '');
    var hostB = $('#shape-b');
    if (hostB) {
      if (form.mode === 'couple' && st.shapeB && r.people[1]) {
        hostB.hidden = false;
        hostB.innerHTML = '<p class="shape-name sm">' + esc(form.names[1] + ' · ' + st.shapeB.data.name) + '</p>' +
          '<p class="shape-desc">' + esc(st.shapeB.data.desc + ' ' + (r.people[1].face || '')) + '</p>';
      } else {
        hostB.hidden = true;
        hostB.innerHTML = '';
      }
    }

    // 三停
    var stops = [
      { n: '上停', v: st.mA.upPct, note: '额 · 早年与思虑' },
      { n: '中停', v: st.mA.midPct, note: '鼻 · 中年与自我' },
      { n: '下停', v: st.mA.lowPct, note: '颏 · 晚境与根基' }
    ];
    var vmax = Math.max.apply(null, stops.map(function (s) { return s.v; }));
    $('#stop-bars').innerHTML = stops.map(function (s) {
      var rel = s.v / vmax;
      var word = rel > 0.95 ? '最长' : rel < 0.62 ? '偏短' : '适中';
      return '<div class="stop-bar"><div class="sb-top"><span class="sb-name">' + s.n + '</span>' +
        '<span class="sb-pct">' + word + '</span></div>' +
        '<div class="sb-track"><i data-w="' + Math.round(rel * 100) + '"></i></div>' +
        '<p class="sb-note">' + s.note + '</p></div>';
    }).join('');

    // 五官
    var feats = [
      FEATURES.brow.buckets[st.mA.browW > 0.622 ? 0 : st.mA.browW < 0.598 ? 1 : 2],
      FEATURES.eye.buckets[st.mA.eyeOpen > 0.30 ? 0 : st.mA.eyeOpen < 0.245 ? 1 : 2],
      FEATURES.nose.buckets[st.mA.noseW > 0.256 ? 0 : st.mA.noseW < 0.232 ? 1 : 2],
      FEATURES.mouth.buckets[st.mA.mouthW > 0.43 ? 0 : st.mA.mouthW < 0.372 ? 2 : 1],
      FEATURES.jaw.buckets[st.mA.jawW > 0.803 ? 0 : st.mA.jawW < 0.788 ? 2 : 1]
    ];
    var names = ['眉', '眼', '鼻', '口', '颏'];
    $('#features').innerHTML = feats.map(function (f, i) {
      return '<div class="feature"><h4>' + names[i] + '<em>' + f.tag + '</em></h4><p>' + esc(f.text) + '</p></div>';
    }).join('');

    $('#aura').innerHTML = '<b>气色 · ' + st.auraA.tag + '</b>　' + esc(st.auraA.text);

    /* 02 性格 */
    $('#persona-title').textContent = (person.archetype ? person.archetype + ' · ' : '') + (person.title || '');
    var top = st.personaA[0], second = st.personaA[1], lowest = st.personaA[st.personaA.length - 1];
    $('#persona-line').textContent =
      '在脸上写得最清楚的是' + top.name + '（' + top.value + '），其次是' + second.name + '（' + second.value + '）；' +
      '最收着的是' + lowest.name + '（' + lowest.value + '）。' + shapeD.note + '——这五个数不是分数，只是你顺手与不顺手的地方。';

    $('#persona-bars').innerHTML = st.personaA.map(function (d) {
      return '<div class="bar-row"><span class="bl">' + d.name + '</span>' +
        '<span class="bar-track"><i data-w="' + d.value + '"></i></span>' +
        '<span class="bv">' + d.value + '</span></div>';
    }).join('');

    $('#persona-strength').textContent = person.strengths || '';
    var lowDimDef = null;
    DIMS.forEach(function (d) { if (d.id === lowest.id) lowDimDef = d; });
    $('#persona-blind').textContent = lowDimDef ? lowDimDef.lo : (person.blindspot || '');

    /* 03 宫位 */
    $('#palaces').innerHTML = st.palacesA.map(function (p) {
      return '<div class="palace"><div class="palace-top"><h4>' + p.name + '<span style="font-size:11px;color:var(--ink-faint);margin-left:6px">' + p.at + '</span></h4>' +
        '<span class="pv ' + (p.tone || '') + '">' + p.verdict + '</span></div><p>' + esc(p.text) + '</p></div>';
    }).join('');

    /* 04 关系 */
    var rel = r.relationship || {};
    $('#rel-title').textContent = rel.title || '关系里的你';
    $('#rel-chem').textContent = rel.chemistry || '';
    $('#rel-fric').textContent = rel.friction || '';
    var relAdv = (rel.advice || []);
    if (form.mode === 'solo') relAdv = relAdv.map(soloizeText);
    $('#rel-advice').innerHTML = relAdv.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('');

    /* 05 年历 */
    var lede = form.mode === 'couple'
      ? '这不是一条必须走完的路。你可以把它当成一张地图，而不是判决书。哪一年不对，划掉改写就好。'
      : '这不是一条必须走完的路。你可以把它当成一张地图，而不是判决书。哪一年不对，划掉改写就好。';
    $('#years-lede').textContent = lede + ' 每一年的事，是按你的年龄和勾选的梦想排出来的，不是从脸上算的；每年的配图在你本机合成，照片没有离开这台设备。';
    renderYears(res);

    /* 06 原则 */
    var prins = (r.strategy && r.strategy.principles) || [];
    if (form.mode === 'solo') prins = prins.map(soloizeText);
    $('#principles').innerHTML = prins.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');

    $('#r-disclaimer').textContent = (r.disclaimer || '') + ' 面部数据只在这台设备的浏览器里计算，照片不上传。';

    // 动画：进度条与环
    requestAnimationFrame(function () {
      $$('[data-w]').forEach(function (el) {
        setTimeout(function () { el.style.width = Math.min(100, parseInt(el.dataset.w, 10)) + '%'; }, 80);
      });
    });
  }

  function renderYears(res) {
    var years = res.years;
    var phases = res.reading.strategy.phases;
    var host = $('#years');
    var tabs = $('#phase-tabs');
    var html = '';
    phases.forEach(function (ph, pi) {
      var ys = years.filter(function (y) { return y.year >= ph.fromYear && y.year <= ph.toYear; });
      html += '<div class="phase" data-phase="' + pi + '">' +
        '<div class="phase-head"><h3>' + ph.name + '</h3><span class="pl">' + ph.line + '</span>' +
        '<span class="pr">' + ph.fromYear + ' — ' + ph.toYear + '</span></div>' +
        ys.map(function (y) { return yearRow(y); }).join('') + '</div>';
    });
    host.innerHTML = html;
    paintYearPics(host, years);
    tabs.innerHTML = phases.map(function (ph, i) {
      return '<button data-i="' + i + '">' + ph.name + '</button>';
    }).join('');

    host.addEventListener('click', function (e) {
      var btn = e.target.closest('.year-btn');
      if (!btn) return;
      var wrap = btn.parentNode;
      var open = wrap.classList.contains('open');
      wrap.classList.toggle('open', !open);
      btn.setAttribute('aria-expanded', String(!open));
    });

    tabs.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      $$('button', tabs).forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      var el = host.querySelector('[data-phase="' + b.dataset.i + '"]');
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
    });

    host.addEventListener('click', function (e) {
      var pic = e.target.closest('.y-pic');
      if (!pic) return;
      e.preventDefault();
      var y = years[parseInt(pic.dataset.i, 10) - 1];
      if (y) openPic(y);
    });
  }

  /* 每年一张图：全部本地绘制 */
  function paintYearPics(host, years) {
    if (!window.FacePortrait) return;
    try { window.FacePortrait.resetBgs(); } catch (e) {}
    $$('.y-pic', host).forEach(function (cv) {
      var y = years[parseInt(cv.dataset.i, 10) - 1];
      if (!y || !y.script) { cv.remove(); return; }
      try {
        var box = cv.parentNode ? cv.parentNode.clientWidth : 0;
        var w = Math.max(240, Math.min(340, Math.round(box || 320)));
        // 背景按这一年的冷暖分配，并记在 y 上，放大时沿用同一张
        var bg = null;
        try { bg = window.FacePortrait.bgFor(y.script.tone); } catch (e) {}
        y.__bg = bg;
        window.FacePortrait.paint(cv, {
          year: y.year,
          age: y.ageA,
          tone: y.script.tone,
          scene: y.script.scene,
          line: y.script.line,
          portrait: state.portrait,
          bg: bg,
          w: w, h: Math.round(w * 210 / 320)
        });
      } catch (e) { cv.remove(); }
    });
  }

  var picLayerEl = null;
  function openPic(y) {
    if (!picLayerEl) {
      picLayerEl = document.createElement('div');
      picLayerEl.className = 'pic-layer';
      picLayerEl.innerHTML = '<canvas class="pic-big"></canvas>';
      picLayerEl.addEventListener('click', function () { picLayerEl.classList.remove('show'); });
      document.body.appendChild(picLayerEl);
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') picLayerEl.classList.remove('show');
      });
    }
    var cv = picLayerEl.querySelector('.pic-big');
    window.FacePortrait.paint(cv, {
      year: y.year,
      age: y.ageA,
      tone: y.script.tone,
      scene: y.script.scene,
      line: y.script.line,
      portrait: state.portrait,
      bg: y.__bg || null,
      w: 900, h: 591, dpr: 1
    });
    picLayerEl.classList.add('show');
  }

  function yearRow(y) {
    var age = y.ageA ? y.ageA + ' 岁' : '';
    return '<div class="year">' +
      '<button class="year-btn" aria-expanded="false">' +
        '<span class="y-year">' + y.year + '</span>' +
        '<span class="y-age">' + age + '</span>' +
        '<span class="y-theme">' + esc(y.theme) + '</span>' +
        '<span class="y-kw">' + esc(y.keyword) + '</span>' +
      '</button>' +
      '<div class="year-body">' +
        '<div class="y-line"><span>' + ganzhi(y.year) + '年</span><span>·</span><span>' + esc(y.focusLabel) + '</span><span>·</span><span>' + esc(y.weather) + '</span></div>' +
        (y.script ? '<div class="y-script">' +
          '<canvas class="y-pic" data-i="' + y.index + '" aria-label="' + y.year + ' 年的样子"></canvas>' +
          '<ul class="y-events">' + y.script.events.map(function (ev) {
            return '<li data-t="' + ev.tone + '"><span class="m">' + esc(ev.month) + '</span>' +
              '<span class="tag">' + esc(ev.tag) + '</span>' +
              '<span class="tx">' + esc(ev.text) + '</span></li>';
          }).join('') + '</ul>' +
        '</div>' : '') +
        '<p class="y-sum">' + esc(y.summary) + '</p>' +
        '<div class="y-domains">' +
          '<div><h5>事业与创造</h5><p>' + esc(y.career) + '</p></div>' +
          '<div><h5>爱与相处</h5><p>' + esc(y.love) + '</p></div>' +
          '<div><h5>钱与日常</h5><p>' + esc(y.wealth) + '</p></div>' +
          '<div><h5>身心</h5><p>' + esc(y.health) + '</p></div>' +
          '<div><h5>成长与内心</h5><p>' + esc(y.growth) + '</p></div>' +
          '<div><h5>这一年的功课</h5><p>' + esc(y.challenge) + '</p></div>' +
        '</div>' +
        '<div class="y-milestone"><b>年度心愿</b>' + esc(y.milestone) + '</div>' +
        '<ol class="y-actions">' + (y.action || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ol>' +
        '<div class="y-letter"><b>写给这一年</b>' + esc(y.letter) + '</div>' +
      '</div>' +
    '</div>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* ---------------- 长图 ---------------- */
  function makePoster() {
    var st = state.lastResult;
    if (!st) return;
    var W = 750, pad = 54;
    var years = st.res.years.slice(0, 12);
    var c = document.createElement('canvas');
    c.width = W; c.height = 2600;
    var g = c.getContext('2d');

    // 背景
    var bg = g.createLinearGradient(0, 0, W * 0.4, 1400);
    bg.addColorStop(0, '#171310');
    bg.addColorStop(0.55, '#120f0d');
    bg.addColorStop(1, '#1a1512');
    g.fillStyle = bg; g.fillRect(0, 0, W, 2600);
    // 圆形微光
    var rg = g.createRadialGradient(W * 0.5, 120, 10, W * 0.5, 120, 520);
    rg.addColorStop(0, 'rgba(214,120,80,.20)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, 700);

    var y = 92;
    g.fillStyle = 'rgba(233,238,246,.42)';
    g.font = '600 15px -apple-system,"PingFang SC",sans-serif';
    g.textAlign = 'center';
    g.fillText('A  R E A D I N G  O F  Y O U', W / 2, y);
    y += 74;

    g.fillStyle = '#f4f1ea';
    g.font = '600 58px "Songti SC","SimSun",serif';
    wrapText(g, st.res.reading.title, W / 2, y, W - pad * 2, 66).forEach(function (line, i) {
      g.fillText(line, W / 2, y + i * 66);
    });
    y += 66 * Math.max(1, wrapText(g, st.res.reading.title, W / 2, y, W - pad * 2, 66).length) + 4;

    g.fillStyle = 'rgba(233,238,246,.55)';
    g.font = '400 22px -apple-system,"PingFang SC",sans-serif';
    g.fillText(st.res.reading.subtitle || '', W / 2, y);
    y += 56;

    // 分数圆
    g.strokeStyle = 'rgba(214,120,80,.25)'; g.lineWidth = 6;
    g.beginPath(); g.arc(W / 2, y + 56, 56, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#d6784f'; g.lineCap = 'round';
    g.beginPath(); g.arc(W / 2, y + 56, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (st.res.reading.score / 100)); g.stroke();
    g.fillStyle = '#f4f1ea'; g.font = '600 40px "Songti SC",serif';
    g.fillText(String(st.res.reading.score), W / 2, y + 70);
    y += 140;

    // 标签
    var tags = st.res.reading.tags || [];
    g.font = '400 20px -apple-system,"PingFang SC",sans-serif';
    var tw = tags.map(function (t) { return g.measureText(t).width + 30; });
    var total = tw.reduce(function (a, b) { return a + b; }, 0) + (tags.length - 1) * 12;
    var tx = (W - total) / 2;
    tags.forEach(function (t, i) {
      g.strokeStyle = 'rgba(233,238,246,.22)';
      roundRect(g, tx, y - 24, tw[i], 38, 19); g.stroke();
      g.fillStyle = 'rgba(233,238,246,.8)';
      g.fillText(t, tx + tw[i] / 2, y + 2);
      tx += tw[i] + 12;
    });
    y += 80;

    // 五官/性格摘要
    g.textAlign = 'left';
    g.fillStyle = 'rgba(214,120,80,.9)';
    g.font = '600 16px -apple-system,"PingFang SC",sans-serif';
    g.fillText('性 格 底 色', pad, y);
    y += 34;
    st.personaA.forEach(function (d) {
      g.fillStyle = 'rgba(233,238,246,.62)';
      g.font = '400 19px -apple-system,"PingFang SC",sans-serif';
      g.fillText(d.name, pad, y + 5);
      g.fillStyle = 'rgba(233,238,246,.12)';
      roundRect(g, pad + 110, y - 4, 430, 6, 3); g.fill();
      g.fillStyle = '#d6784f';
      roundRect(g, pad + 110, y - 4, 430 * (d.value / 100), 6, 3); g.fill();
      g.fillStyle = 'rgba(233,238,246,.45)';
      g.font = '400 17px -apple-system,sans-serif';
      g.textAlign = 'right';
      g.fillText(String(d.value), W - pad, y + 5);
      g.textAlign = 'left';
      y += 38;
    });

    y += 30;
    g.fillStyle = 'rgba(214,120,80,.9)';
    g.font = '600 16px -apple-system,"PingFang SC",sans-serif';
    g.fillText('往 后 每 一 年', pad, y);
    y += 36;

    years.forEach(function (yr) {
      g.fillStyle = 'rgba(233,238,246,.86)';
      g.font = '400 20px -apple-system,"PingFang SC",sans-serif';
      g.fillText(yr.year + '  ' + (yr.ageA ? yr.ageA + '岁' : ''), pad, y);
      g.fillStyle = 'rgba(233,238,246,.66)';
      g.font = '400 20px -apple-system,"PingFang SC",sans-serif';
      var t = yr.theme;
      if (t.length > 18) t = t.slice(0, 18) + '…';
      g.fillText(t, pad + 150, y);
      y += 34;
    });

    y += 24;
    g.fillStyle = 'rgba(233,238,246,.28)';
    g.font = '400 16px -apple-system,"PingFang SC",sans-serif';
    g.textAlign = 'center';
    g.fillText('xcdym.com · 面读　|　照片只在本地计算，不上传', W / 2, y);
    g.fillText('面相为传统文化娱乐，不构成命运判断', W / 2, y + 26);

    // 按实际内容裁切
    var out = document.createElement('canvas');
    out.width = W; out.height = Math.min(2600, Math.round(y + 80));
    out.getContext('2d').drawImage(c, 0, 0);
    if (window.__POSTER_DEBUG__) { window.__POSTER_CANVAS__ = out; return; }
    var a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = 'xcdym-face-' + Date.now() + '.png';
    a.click();
    toast('长图已保存到下载文件夹');
  }

  function wrapText(g, text, x, y, maxW, lh) {
    var lines = [], line = '';
    String(text || '').split('').forEach(function (ch) {
      if (g.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; }
      else line += ch;
    });
    if (line) lines.push(line);
    return lines;
  }
  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('#btn-upload').addEventListener('click', function () { $('#file-input').click(); });
    $('#file-input').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) loadFile(f);
      e.target.value = '';
    });
    $('#btn-camera').addEventListener('click', openCamera);
    $('#btn-cam-cancel').addEventListener('click', function () { stopStream(); show('intro'); });
    $('#btn-cam-flip').addEventListener('click', async function () {
      state.facing = state.facing === 'user' ? 'environment' : 'user';
      await startStream();
    });
    $('#btn-shoot').addEventListener('click', shoot);
    $('#btn-reupload').addEventListener('click', function () { $('#file-input').click(); });
    $('#btn-recamera').addEventListener('click', openCamera);
    $('#btn-go').addEventListener('click', run);
    $('#btn-again').addEventListener('click', function () {
      state.faces = []; state.lastResult = null;
      show('intro');
    });
    $('#btn-poster').addEventListener('click', makePoster);
    $('#btn-expand-all').addEventListener('click', function () {
      var open = this.dataset.open === '1';
      $$('.year').forEach(function (el) { el.classList.toggle('open', !open); });
      this.dataset.open = open ? '0' : '1';
      this.textContent = open ? '全部展开' : '全部收起';
    });

    // 拖拽上传
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type)) loadFile(f);
    });

    // 窗口变化时重画标注
    window.addEventListener('resize', function () {
      if (state.faces.length && !$('#stage-form').hidden) drawOverlay(state.faces[0]);
    });
    window.addEventListener('beforeunload', stopStream);

    bindForm();
    // 初值
    if ($('#in-gender')) state.gender = '';
    $('#in-birth1') && ($('#in-birth1').placeholder = String(new Date().getFullYear() - 30));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();

  window.__FACE__ = { measure: measure, pickShape: pickShape, personaOf: personaOf, state: state, getLandmarker: getLandmarker, drawToCanvas: drawToCanvas, pixelStat: pixelStat, buildReading: buildReading, palaceReaders: palaceReaders, auraOf: auraOf };
})();
