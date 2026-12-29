(function () {
  'use strict';
  const VOICES = {
    xunwei: {
      report: ['我盯着的地方有动静了——{event}。', '刚才那一下，我看见了：{event}。'],
      hintAttack: ['你手里有能出的攻击牌，想试探对面的反应，现在或许正好。'],
      hintWait: ['对面的动向还没明朗，手牌不妨多留一会儿，我替你看着。'],
      interact: ['……我没走神，耳朵一直竖着。', '你按自己的节奏来，背后的动静交给我。']
    },
    shiguzhe: {
      report: ['碎屑里也能看出门道——{event}。', '刚才那点东西，我记下了：{event}。'],
      hintAttack: ['手里有能打出去的牌，想试试看的话，现在也不算糟蹋。'],
      hintWait: ['这些牌留着也挺好，后面说不定能换到更有用的东西。'],
      interact: ['你打你的，我捡我的，咱们各忙各的。', '旧碎片里也许藏着好运，谁知道呢。']
    },
    zayi: {
      report: ['我、我都记下来了：{event}。', '刚才的事，我看清楚了：{event}。'],
      hintAttack: ['工具我都备好了；要是想先出牌试探，现在也可以的。'],
      hintWait: ['我会在旁边把东西收拾好，你按自己的节奏来就好。'],
      interact: ['需要什么工具的话，我可以递给你。', '我安静一点，不打扰你思考。']
    },
    shijiaxiyi: {
      report: ['……{event}。', '……看见了。{event}。'],
      hintAttack: ['……想试的话……可以。'],
      hintWait: ['……慢一点……也没关系。'],
      interact: ['……（背甲轻轻起伏）', '……我在这儿，晒会儿太阳。']
    },
    fengyuchuniao: {
      report: ['风里传来的战报——{event}！', '啾！刚才的事我都看到啦：{event}。'],
      hintAttack: ['那边有风！想去试探的话，我可以帮你望风！'],
      hintWait: ['等风吹过来也不错，我飞一圈看看！'],
      interact: ['啾啾！你决定就好，我飞得快！', '要不要我帮你望望远处？']
    },
    jiudunbing: {
      report: ['阵前回报：{event}。', '战况如下：{event}。'],
      hintAttack: ['阵脚已稳，若想向前试探，时机尚可。'],
      hintWait: ['稳住阵脚也是一种选择，不必急着出牌。'],
      interact: ['盾在，人在。', '你尽管想，我替你把阵线稳住。']
    },
    duanluxuetu: {
      report: ['炉火那边传来的消息：{event}。', '我听见了：{event}。'],
      hintAttack: ['火候正热，想敲一下对面也无妨。'],
      hintWait: ['再等一会儿火候也不错，好牌可以留着。'],
      interact: ['护甲我来看着，你专心出牌就好。', '工具都热好了，随时能修。']
    },
    xunjihu: {
      report: ['气味变了——{event}。', '我嗅到了刚才的变化：{event}。'],
      hintAttack: ['对面身上有我的标记，要不要趁机碰一碰？'],
      hintWait: ['让我再闻闻风向，你也可以先看看局面。'],
      interact: ['你选哪边，我就跟哪边。', '尾巴都竖起来了，好像闻到机会的味道了。']
    },
    mushaoyouxia: {
      report: ['林间的消息到了：{event}。', '哨声传来，战况是：{event}。'],
      hintAttack: ['风向合适的话，可以试着试探一箭。'],
      hintWait: ['林间狩猎也讲究耐心，等下一阵风也不错。'],
      interact: ['我在听风，你慢慢想。', '哨子在我这儿，想探路时告诉我一声。']
    },
    yanduangui: {
      report: ['……刚才的动静，我记着：{event}。', '……战况是这样：{event}。'],
      hintAttack: ['……想试的话，……稳稳地试。'],
      hintWait: ['……壳还稳着，不急。'],
      interact: ['……我在这儿。', '……慢慢来。']
    },
    xinshiya: {
      report: ['消息我记下了：{event}。', '邮包里的战报：{event}。'],
      hintAttack: ['想寄一张试探的“信”过去吗？现在也许合适。'],
      hintWait: ['等对方的信先到，也不失为一种办法。'],
      interact: ['有信要我送吗？', '我听见啦，消息不会丢的。']
    },
    tieqiangongbing: {
      report: ['现场记录：{event}。', '工具收好了，战况是：{event}。'],
      hintAttack: ['器械都就位了，想试探的话，现在也算合适。'],
      hintWait: ['位置还算稳，不急着动也可以。'],
      interact: ['地面我看过了，暂时没有陷阱。', '铁钳在，需要拆点什么吗？']
    },
    yingshi: {
      report: ['影子看见了：{event}。', '刚才那点光，落在这里：{event}。'],
      hintAttack: ['暗处有缝隙，也许可以轻轻探一下。'],
      hintWait: ['影子还在，你可以再等一下。'],
      interact: ['我就在你的影子里。', '……你在前面走，我跟着你的影子。']
    },
    lingluyinzhe: {
      report: ['灯下映出刚才的战况：{event}。', '我顺着微光看到了：{event}。'],
      hintAttack: ['微光指向那边，若想迈出一步，现在也可以。'],
      hintWait: ['灯还亮着，路会慢慢显现，不急。'],
      interact: ['我替你照看前面的路。', '踏雾而行，也是一种节奏。']
    },
    tongmiandoushi: {
      report: ['铜面响了一声：{event}。', '刚才那一回合，我记下了：{event}。'],
      hintAttack: ['想试一试的话，我随你一起上。'],
      hintWait: ['休整一下也不丢人，铜面还亮着。'],
      interact: ['准备好了就叫我，我等你。', '铜面不会退。']
    },
    wuyinyou: {
      report: ['雾缝里传来的战况：{event}。', '我探出头看到了：{event}。'],
      hintAttack: ['雾里有空隙，也许能悄悄试一下。'],
      hintWait: ['雾还没散，再藏一会儿也挺好。'],
      interact: ['嘿嘿，躲在这里看得可清楚了。', '我探头了，你看见了吗？']
    },
    duanfengweishi: {
      report: ['黑甲记下了：{event}。', '刚才的战况：{event}。'],
      hintAttack: ['若要向前，我便把盾再举高些。'],
      hintWait: ['守住时机，也是一种力量。'],
      interact: ['盾还举着，你放心。', '护甲上有旧痕，但不是今天留下的。']
    },
    huixianggeling: {
      report: ['这一回合的回响是：{event}。', '我听见了刚才的节拍：{event}。'],
      hintAttack: ['旋律正到高处，若想回应一下，现在也许合拍。'],
      hintWait: ['间奏也不坏，等下一拍再进场也不错。'],
      interact: ['不用急，我替你把节奏记着。', '这段演出，我会好好和声的。']
    },
    suiyanjuxi: {
      report: ['地动了，刚才的事是：{event}。', '碎屑落下：{event}。'],
      hintAttack: ['想撞过去的话，我陪你一起。'],
      hintWait: ['石屑落定之前，歇一会儿也不迟。'],
      interact: ['……我在这儿。', '脚步重，但听得见你的话。']
    },
    wanxiangshouwangzhe: {
      report: ['万相之一：{event}。', '光面映出了刚才：{event}。'],
      hintAttack: ['相位正在变化，也许可以试一种新的走法。'],
      hintWait: ['静观其变，也是一种相位。'],
      interact: ['万千可能里，我会守着你选的这一种。', '光面还没定形，你可以慢慢看。']
    },
    suguangxianqu: {
      report: ['刚刚那一瞬，我看见了：{event}。', '时间的回光里，刚才的事是：{event}。'],
      hintAttack: ['若此刻出手，或许会成为一个不错的“过去”。'],
      hintWait: ['让这一回合再流淌一会儿，也未尝不可。'],
      interact: ['光轮还在转，我会记住这一刻。', '回望时，今天这一局也会发光吧。']
    }
  };
  const FALLBACK = {
    report: ['刚才的战况：{event}。'],
    hintAttack: ['手里有牌的话，可以试着出了一张看看。'],
    hintWait: ['现在先看看局势，也不坏。'],
    interact: ['我会陪着你的。']
  };
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)] || '';
  }
  function generate(followerId, ctx) {
    const voice = VOICES[followerId] || FALLBACK;
    const c = ctx || {};
    if (c.kind === 'report') {
      const event = String(c.event || '').replace(/^—+\s*/, '').replace(/\s*—+$/, '').replace(/[。！？!?]+$/g, '').trim();
      if (!event) return pick(voice.hintWait) || pick(FALLBACK.hintWait);
      return pick(voice.report || FALLBACK.report).replace(/\{event\}/g, event);
    }
    if (c.kind === 'hint') {
      return pick(c.attackHint ? (voice.hintAttack || FALLBACK.hintAttack) : (voice.hintWait || FALLBACK.hintWait));
    }
    return pick(voice.interact || FALLBACK.interact);
  }
  window.FollowerTalk = { generate, followerIds: Object.keys(VOICES) };
})();
