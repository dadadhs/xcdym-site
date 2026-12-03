/* 年历剧本：把「往后每一年」写成具体的事
 * 纯本地计算，不联网、不读照片。依据只有你填的信息：年龄、梦想、城市、单人/双人。
 * 产出挂在每一年的 y.script 上：{ tone, line, scene, events:[{tag,month,text,tone}] }
 */
window.FaceScript = (function () {
  'use strict';

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rngOf(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }

  var MONTHS = ['1—3 月', '3—5 月', '4—6 月', '7—9 月', '9—11 月', '11—12 月', '年初', '年底'];

  function stageOf(age) {
    if (!isFinite(age)) return 'grow';
    if (age <= 24) return 'start';
    if (age <= 30) return 'build';
    if (age <= 37) return 'grow';
    if (age <= 45) return 'peak';
    if (age <= 53) return 'turn';
    return 'calm';
  }

  /* 支线事件池：每阶段五类，正 (up) / 负 (down) / 参半 (mix) */
  var POOL = {
    start: {
      work: [
        { t: 'up', s: '第一份正式工作签下来，通勤一小时你也认了' },
        { t: 'mix', s: '试用期结束，转正谈话比你想的平淡' },
        { t: 'down', s: '入职三个月发现岗位和面试时说的不是一回事' },
        { t: 'up', s: '有人愿意带你了，你开始知道活该怎么干' }
      ],
      money: [
        { t: 'mix', s: '第一次拿全薪，交完房租剩下不到一半' },
        { t: 'down', s: '押一付三把积蓄清空，靠信用卡过渡了两个月' },
        { t: 'up', s: '攒下第一个一万块，虽然不多，但开始有底' },
        { t: 'mix', s: '开始记账，发现外卖占了支出的两成' }
      ],
      love: [
        { t: 'up', s: '认识一个人，聊天能聊到半夜' },
        { t: 'down', s: '一段没开始的关系自然淡了，你没太难过' },
        { t: 'mix', s: '朋友陆续稳定下来，你开始被问有没有对象' },
        { t: 'up', s: '和一个老朋友重新走近，关系变得不一样了' }
      ],
      family: [
        { t: 'mix', s: '第一次过年给家里包红包，数额斟酌了很久' },
        { t: 'down', s: '家里为你的选择吵了一次，谁也没说服谁' },
        { t: 'up', s: '你开始主动给家里打电话，不再只是被问' },
        { t: 'mix', s: '亲戚问工作问收入，你学会了笑着岔开' }
      ],
      self: [
        { t: 'up', s: '捡回一个丢掉的爱好，每周留出两小时' },
        { t: 'down', s: '作息彻底乱掉，体检报告第一次出现箭头' },
        { t: 'mix', s: '你换了发型和穿衣风格，想重新开始' },
        { t: 'up', s: '一个人出门旅行了一次，回来话变少了' }
      ]
    },
    build: {
      work: [
        { t: 'up', s: '第一次独立对外汇报，台下坐着比你高两级的人' },
        { t: 'up', s: '职级往上动了一格，工资条上多了一档' },
        { t: 'mix', s: '组里走了两个人，活分到你头上，你开始带实习生' },
        { t: 'down', s: '项目做到一半被并到别的线上，你成了配合的一方' },
        { t: 'mix', s: '连着几个月加班，你把周末也搭进去了' }
      ],
      money: [
        { t: 'up', s: '年终比预期多一档，你第一次认真算了存款' },
        { t: 'down', s: '一笔钱卡在账上，比你预计的晚到三个月' },
        { t: 'mix', s: '房租涨了一轮，你开始看更远的房子' },
        { t: 'up', s: '你接了个私活，赚得不多，但知道自己能卖钱' }
      ],
      love: [
        { t: 'up', s: '关系往前走了一步，开始商量住哪' },
        { t: 'down', s: '为一件小事冷战了半个月，最后各退一步' },
        { t: 'mix', s: '见了一次家长，饭桌上的气氛比预想的紧' },
        { t: 'up', s: '你们把未来两年的打算摊开聊了一次' }
      ],
      family: [
        { t: 'mix', s: '父母开始旁敲侧击地问你的打算' },
        { t: 'down', s: '家里长辈住了一次院，你请了一周假回去' },
        { t: 'up', s: '你把弟弟妹妹的事接过来一部分，第一次当大人' },
        { t: 'mix', s: '过年回家，你发现自己和家里的话变少了' }
      ],
      self: [
        { t: 'down', s: '颈椎和睡眠先出了问题，你开始贴膏药' },
        { t: 'up', s: '你报了个课，每周三晚上固定去上' },
        { t: 'mix', s: '你删掉了很多社交软件，安静了一阵' },
        { t: 'up', s: '你开始跑步，从三公里到能跑完五公里' }
      ]
    },
    grow: {
      work: [
        { t: 'up', s: '你带的人从两个变成五个，开始给别人打分' },
        { t: 'up', s: '跳了一次槽，title 和薪水都往上走了一截' },
        { t: 'down', s: '一个跟了半年的项目没成，责任落了一部分在你身上' },
        { t: 'mix', s: '你被调去一个新的方向，之前攒的经验一半用不上' },
        { t: 'mix', s: '公司调整，你的汇报线换了人，重新磨合了半年' }
      ],
      money: [
        { t: 'up', s: '第一次有了理财收益，数额不大但心态变了' },
        { t: 'down', s: '一笔投资亏了两成，你割在了半山腰' },
        { t: 'mix', s: '大额支出集中在这一年，你动了储备' },
        { t: 'up', s: '你开始给父母按月打钱，数目固定下来' }
      ],
      love: [
        { t: 'up', s: '你们把证领了，酒席办得很小' },
        { t: 'mix', s: '两个人开始为钱和生活习惯较劲' },
        { t: 'down', s: '一段关系走到了尽头，你花了很久才缓过来' },
        { t: 'up', s: '你们一起做了个重要决定，谁也没退' }
      ],
      family: [
        { t: 'mix', s: '照顾长辈和顾自己开始打架，你两头跑' },
        { t: 'down', s: '家里老人身体查出了问题，你开始查资料排号' },
        { t: 'up', s: '家里添了人，所有人的重心都挪了位置' },
        { t: 'mix', s: '你成了家里那个拿主意的人，没人问过你累不累' }
      ],
      self: [
        { t: 'down', s: '体检查出指标异常，医生让你三个月后复查' },
        { t: 'mix', s: '你开始早睡，但常常躺着睡不着' },
        { t: 'up', s: '你把一件拖了很久的事做完了，心里空出一块' },
        { t: 'up', s: '你学会了拒绝，第一次推掉不想去的局' }
      ]
    },
    peak: {
      work: [
        { t: 'up', s: '你被推上去负责一整块业务，人从五个变成十几个' },
        { t: 'up', s: '收入到了一个你以前不敢想的数，税也高得吓人' },
        { t: 'down', s: '行业风向变了，你熟悉的那套打法开始不灵' },
        { t: 'mix', s: '你开始频繁出差，家里的事几乎全交出去' },
        { t: 'mix', s: '有猎头找你，条件很好，但你算不清代价' }
      ],
      money: [
        { t: 'up', s: '一笔大额的钱落袋，你第一次考虑怎么放' },
        { t: 'down', s: '一笔借出去的钱要不回来，关系也一起赔了' },
        { t: 'mix', s: '孩子的开销开始占大头，你重排了预算' },
        { t: 'up', s: '你把房贷提前还了一部分，月供轻了' }
      ],
      love: [
        { t: 'mix', s: '两个人各忙各的，能坐下来吃饭的次数变少了' },
        { t: 'down', s: '一次长谈把攒了很久的问题摊开，吵得很凶' },
        { t: 'up', s: '你们重新排了优先级，把周末还给了彼此' },
        { t: 'up', s: '一起完成了一件事，关系比之前稳' }
      ],
      family: [
        { t: 'down', s: '父母的身体开始需要长期照顾，你安排了陪护' },
        { t: 'mix', s: '孩子上学的事折腾了半年，最后选了妥协的方案' },
        { t: 'up', s: '孩子有一次主动跟你说心里话，你记了很久' },
        { t: 'mix', s: '你成了两头都要顾的人，自己的事排在最后' }
      ],
      self: [
        { t: 'down', s: '身体给了一次明确的警告，你被迫停了两周' },
        { t: 'mix', s: '你开始规律体检，报告成了每年必看的东西' },
        { t: 'up', s: '你重新捡起一件只为自己做的事' },
        { t: 'mix', s: '你发现自己对很多事不再那么在意了' }
      ]
    },
    turn: {
      work: [
        { t: 'mix', s: '你从一线退半步，开始做判断而不是做执行' },
        { t: 'up', s: '你带出来的人能独当一面了，你少操很多心' },
        { t: 'down', s: '一次组织调整把你挪到边缘位置，权责都小了' },
        { t: 'up', s: '你把经验做成了一套方法，开始对外讲' },
        { t: 'mix', s: '你第一次认真算了退休还有多少年' }
      ],
      money: [
        { t: 'up', s: '被动收入第一次覆盖了一部分固定开销' },
        { t: 'down', s: '一次判断失误，让前几年的积累回吐了一块' },
        { t: 'mix', s: '你开始把钱分成几份，各管各的用途' },
        { t: 'up', s: '大额负债基本清完，睡觉踏实了' }
      ],
      love: [
        { t: 'up', s: '两个人磨合出了默契，争吵变少' },
        { t: 'mix', s: '孩子离家或住校，家里突然安静下来' },
        { t: 'down', s: '一段长期关系里积压的问题集中爆发' },
        { t: 'up', s: '你们重新开始单独出门，像刚认识时那样' }
      ],
      family: [
        { t: 'down', s: '长辈的健康成了固定议题，你开始排班照顾' },
        { t: 'mix', s: '孩子进入叛逆期，你说的话不太管用了' },
        { t: 'up', s: '家里办了一次齐全的聚会，人都到齐了' },
        { t: 'mix', s: '你开始替上一代做决定，这件事比想象中沉' }
      ],
      self: [
        { t: 'mix', s: '你开始锻炼，不是为了好看，是为了能用得久' },
        { t: 'down', s: '一次小手术让你在床上躺了三周' },
        { t: 'up', s: '你找回一个少年时的爱好，做得比当年好' },
        { t: 'up', s: '你不再向所有人解释自己，轻松了很多' }
      ]
    },
    calm: {
      work: [
        { t: 'mix', s: '你把手里的事交出去一部分，节奏慢下来' },
        { t: 'up', s: '你成了别人来问意见的那个人' },
        { t: 'down', s: '你熟悉的岗位被重新定义，需要重新学' },
        { t: 'up', s: '你开始做一件不完全为钱的事' }
      ],
      money: [
        { t: 'mix', s: '收入结构变了，稳定但不再增长' },
        { t: 'up', s: '你算清了一笔长期账，心里有了数' },
        { t: 'down', s: '一次意外支出打乱了原本的规划' },
        { t: 'up', s: '你把一部分钱花在了体验上，不后悔' }
      ],
      love: [
        { t: 'up', s: '两个人一起过日子的默契到了不用说话的程度' },
        { t: 'mix', s: '相处方式需要重新调整，因为生活节奏变了' },
        { t: 'down', s: '一次分离让你重新想清楚要什么' },
        { t: 'up', s: '你们一起去了一趟一直没去成的地方' }
      ],
      family: [
        { t: 'mix', s: '孩子的事你插不上手了，学着退到后面' },
        { t: 'down', s: '家里有长辈离开，你处理了很多从没处理过的事' },
        { t: 'up', s: '家里多了一个新成员，气氛重新活起来' },
        { t: 'mix', s: '你开始整理老照片和老物件，花了很多个下午' }
      ],
      self: [
        { t: 'up', s: '你终于把身体当回事，作息稳定下来' },
        { t: 'mix', s: '你减少了社交，留下的都是能说真话的人' },
        { t: 'down', s: '一次检查让你改变了吃了很多年的习惯' },
        { t: 'up', s: '你写下了些东西，不为给谁看' }
      ]
    }
  };

  /* 主线：按梦想与状态推进，保证跨年连贯（升职有前因后果、生孩子有先后） */
  function careerEvent(st, age, r) {
    if (age < 22) return null;
    if (st.lvl === 0 && r() < 0.6) {
      st.lvl = 1;
      return { tag: '工作', scene: 'desk', t: 'up', s: '你第一次独立负责一个项目，从排期到收尾都是你的' };
    }
    if (st.lvl === 1 && age >= 25 && r() < 0.5) {
      st.lvl = 2;
      return { tag: '工作', scene: 'rise', t: 'up', s: '职级往上动了一格，开始带两三个人' };
    }
    if (st.lvl === 2 && age >= 28 && r() < 0.42) {
      st.lvl = 3;
      return { tag: '工作', scene: 'rise', t: 'up', s: '换了一家公司，title 和薪资一起往上走' };
    }
    if (st.lvl === 3 && age >= 33 && r() < 0.34) {
      st.lvl = 4;
      return { tag: '工作', scene: 'desk', t: 'up', s: '你负责的范围扩了一倍，开始对结果而不只是对过程负责' };
    }
    if (st.lvl >= 1 && r() < 0.22) {
      return { tag: '工作', scene: 'desk', t: 'down', s: '一个做了很久的项目被叫停，你的努力没有被计入' };
    }
    return null;
  }

  function childEvent(st, age, r, wantKid) {
    if (st.kid2 === null && st.kid !== null && st.kid >= 3 && wantKid && r() < 0.33) {
      st.kid2 = -1;
      return { tag: '家', scene: 'crib', t: 'mix', s: '你们决定再要一个，开始把身体和作息调回来' };
    }
    if (st.kid2 === -1) {
      st.kid2 = 0;
      return { tag: '家', scene: 'crib', t: 'mix', s: '老二出生，家里重新回到半夜起床的节奏' };
    }
    if (st.kid2 !== null) st.kid2++;
    if (st.kid === -1) {
      st.kid = 0;
      return { tag: '家', scene: 'crib', t: 'up', s: '孩子出生，你在医院走廊上坐了一整夜' };
    }
    if (st.kid !== null) {
      st.kid++;
      if (st.kid === 3) return { tag: '家', scene: 'crib', t: 'mix', s: '孩子上幼儿园，你第一次体会到接送的时间成本' };
      if (st.kid === 6) return { tag: '家', scene: 'book', t: 'mix', s: '孩子上小学，你开始陪写作业' };
      if (st.kid === 12) return { tag: '家', scene: 'book', t: 'mix', s: '孩子进入青春期，话变少了' };
      if (st.kid === 18) return { tag: '家', scene: 'road', t: 'mix', s: '孩子离家去外地，家里空出一间房' };
      if (st.kid === 2) return { tag: '家', scene: 'crib', t: 'down', s: '连着几个月没睡整觉，你和伴侣都在硬撑' };
    }
    if (st.kid === null && wantKid && age >= 27 && age <= 40 && r() < 0.3) {
      st.kid = -1;
      return { tag: '家', scene: 'crib', t: 'mix', s: '你们开始认真准备要孩子，改了作息也戒了酒' };
    }
    return null;
  }

  function marryEvent(st, age, r, wantOne) {
    if (!st.married && wantOne && age >= 26 && age <= 36 && r() < 0.4) {
      st.married = true;
      return { tag: '关系', scene: 'table', t: 'up', s: '两家人见了面，事情定下来，酒席办得很小' };
    }
    if (st.married && r() < 0.1) {
      return { tag: '关系', scene: 'table', t: 'mix', s: '你们为了住哪、钱怎么花，认真谈了一次' };
    }
    return null;
  }

  function houseEvent(st, age, r, wantHome) {
    if (!st.house && wantHome && age >= 25 && r() < 0.35) {
      st.house = true;
      return { tag: '钱', scene: 'home', t: 'up', s: '首付凑齐，签合同那天手有点抖' };
    }
    if (st.house && r() < 0.14) {
      return { tag: '钱', scene: 'home', t: 'mix', s: '装修拖了两个月，预算超了一成' };
    }
    return null;
  }

  var HEAD = {
    up: ['往前挪了一格', '这一年给你让了路', '拿到的比想要的多一点', '有几件事真的成了'],
    mix: ['一半顺一半卡', '有得有失的一年', '路是往前走的，但不太直', '喜忧各半'],
    down: ['先扛住，再谈别的', '这一年主要是过关', '硬的一年，但你扛过来了', '被推着长大']
  };

  function decorate(res) {
    var p = res.profile || {};
    var years = res.years || [];
    if (!years.length) return res;

    var dreams = p.dreams || [];
    var has = function (id) { return dreams.indexOf(id) >= 0; };
    var wantKid = has('children') || has('family');
    var wantOne = has('company') || p.mode === 'couple';
    var wantHome = has('home');

    var r = rngOf(hash([(p.names || []).join(''), p.city || '', p.startYear || '', dreams.join(','), years.length].join('|')));
    // 起点按当前年龄推断：33 岁不该是「第一次独立负责项目」
    var startAge = years[0].ageA || 30;
    var st = {
      married: startAge >= 33,
      kid: null,
      kid2: null,
      lvl: startAge >= 34 ? 3 : startAge >= 29 ? 2 : startAge >= 25 ? 1 : 0,
      house: startAge >= 34
    };
    if (wantKid && startAge >= 36) st.kid = Math.min(16, Math.max(6, startAge - 30));

    var useCount = {};
    function draw(pool) {
      var min = Infinity, cands = [];
      for (var i = 0; i < pool.length; i++) {
        var c = useCount[pool[i].s] || 0;
        if (c < min) { min = c; cands = [pool[i]]; }
        else if (c === min) cands.push(pool[i]);
      }
      var it = pick(r, cands);
      useCount[it.s] = (useCount[it.s] || 0) + 1;
      return it;
    }

    years.forEach(function (y, i) {
      var age = y.ageA || (p.startYear ? (y.year - p.startYear) : 20 + i);
      var stage = stageOf(age);
      var evs = [];
      var tagSet = {};

      var cands2 = [
        childEvent(st, age, r, wantKid),
        careerEvent(st, age, r),
        marryEvent(st, age, r, wantOne),
        houseEvent(st, age, r, wantHome)
      ].filter(Boolean);
      // 顺序按年龄轻重：家 > 工作 > 关系 > 钱
      if (cands2.length) { evs.push(cands2[0]); tagSet[cands2[0].tag] = 1; }

      // 补足三类：支线池按「用得最少」轮换，避免某一类吃掉全部年份
      var pools = POOL[stage] || POOL.grow;
      var order = ['work', 'money', 'love', 'family', 'self'];
      for (var k = order.length - 1; k > 0; k--) {
        var j = Math.floor(r() * (k + 1));
        var tmp = order[k]; order[k] = order[j]; order[j] = tmp;
      }
      order.forEach(function (dom) {
        if (evs.length >= 3) return;
        var tag = DOM_TAG[dom];
        if (tagSet[tag]) return;
        var pool = pools[dom] || [];
        if (!pool.length) return;
        var it = draw(pool);
        tagSet[tag] = 1;
        evs.push({ tag: tag, scene: DOM_SCENE[dom], t: it.t, s: it.s });
      });
      if (evs.length < 3) {
        var all = (pools.work || []).concat(pools.money || [], pools.love || [], pools.family || [], pools.self || []);
        while (evs.length < 3 && all.length) {
          var it2 = draw(all);
          evs.push({ tag: '自己', scene: 'road', t: it2.t, s: it2.s });
        }
      }

      // 一年之内不排三件负面的事，避免读起来像判决书
      var downCnt = 0;
      evs.forEach(function (e) { if (e.t === 'down') downCnt++; });
      if (downCnt >= 3) {
        var allPool = (pools.work || []).concat(pools.money || [], pools.love || [], pools.family || [], pools.self || []);
        var light = allPool.filter(function (x) { return x.t !== 'down'; });
        if (light.length) {
          var rep = draw(light);
          for (var q2 = evs.length - 1; q2 >= 0; q2--) {
            if (evs[q2].t === 'down') {
              evs[q2] = { tag: evs[q2].tag, scene: evs[q2].scene, t: rep.t, s: rep.s };
              break;
            }
          }
        }
      }

      // 月份打散并排序
      var ms = MONTHS.slice(0);
      for (var q = ms.length - 1; q > 0; q--) {
        var z = Math.floor(r() * (q + 1)); var t2 = ms[q]; ms[q] = ms[z]; ms[z] = t2;
      }
      var months = ms.slice(0, evs.length).sort(function (a, b) {
        return MONTHS.indexOf(a) - MONTHS.indexOf(b);
      });

      var up = 0, down = 0;
      evs.forEach(function (e) { if (e.t === 'up') up++; else if (e.t === 'down') down++; });
      var tone = up > down ? 'up' : (down > up ? 'down' : 'mix');

      y.script = {
        tone: tone,
        line: pick(r, HEAD[tone]),
        scene: evs[0].scene || 'road',
        events: evs.map(function (e, k) {
          return { tag: e.tag, month: months[k], text: e.s, tone: e.t };
        })
      };
    });

    return res;
  }

  var DOM_TAG = { work: '工作', money: '钱', love: '关系', family: '家', self: '自己' };
  var DOM_SCENE = { work: 'desk', money: 'home', love: 'table', family: 'crib', self: 'road' };

  return { decorate: decorate, stageOf: stageOf };
})();
