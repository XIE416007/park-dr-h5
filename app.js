(function () {
  "use strict";

  const DATA = window.PARK_DR_DATA || { entries: [] };
  const ENTRIES = DATA.entries || [];
  const ENTRY_MAP = Object.fromEntries(ENTRIES.map((e) => [e.id, e]));
  const LOG_KEY = "park_dr_qa_logs_v1";

  const FEATURED_IDS = [
    "xs_grow",
    "fh_philosophy",
    "cmp_all",
    "fh_spiral",
    "xs_lotus",
    "xs_dragon",
    "fh_treesay",
    "explore_tips",
  ];

  // State
  let autoplay = true;
  let slowMode = false;
  let activePark = "both";
  let currentFilter = "featured";
  let activeAudioId = null;
  let activePlayBtn = null;
  let activeProgressFill = null;
  let refuseToggle = 0;
  let recognition = null;
  let isRecording = false;
  let qaLogs = loadLogs();

  // DOM
  const audioEl = document.getElementById("dr-audio");
  const chatStream = document.getElementById("chat-stream");
  const statusText = document.getElementById("status-text");
  const btnAutoplay = document.getElementById("btn-autoplay");
  const btnSpeed = document.getElementById("btn-speed");
  const speedLabel = document.getElementById("speed-label");
  const btnGreet = document.getElementById("btn-greet");
  const mascotBtn = document.getElementById("mascot-btn");
  const btnMic = document.getElementById("btn-mic");
  const micLabel = document.getElementById("mic-label");
  const micHint = document.getElementById("mic-hint");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const allSheet = document.getElementById("all-sheet");
  const allSheetBody = document.getElementById("all-sheet-body");
  const teacherSheet = document.getElementById("teacher-sheet");
  const btnTeacher = document.getElementById("btn-teacher");
  const logBadge = document.getElementById("log-badge");
  const logList = document.getElementById("teacher-log-list");
  const statTotal = document.getElementById("stat-total");
  const statParks = document.getElementById("stat-parks");

  // --- Homophone & child STT normalization ---
  function normalizeQuery(raw) {
    let s = String(raw || "")
      .toLowerCase()
      .replace(/[，。！？、,.!?;；:："'“”‘’（）()【】\[\]\s]/g, "");
    const replacements = [
      ["小善公园", "小山公园"],
      ["小山公圆", "小山公园"],
      ["晓山公园", "小山公园"],
      ["小杉公园", "小山公园"],
      ["凤凰山公圆", "凤凰山公园"],
      ["凤皇山", "凤凰山"],
      ["凤凰杉", "凤凰山"],
      ["无爱阁", "吾爱阁"],
      ["吾爱哥", "吾爱阁"],
      ["五爱阁", "吾爱阁"],
      ["吾艾阁", "吾爱阁"],
      ["龙子", "龙字"],
      ["七斤山", "七井山"],
      ["七景山", "七井山"],
      ["螺旋一战", "螺旋驿站"],
      ["螺轩", "螺旋"],
      ["裸旋", "螺旋"],
      ["罗旋", "螺旋"],
      ["天空之镜", "天空之径"],
      ["天公之径", "天空之径"],
      ["迎风塔", "迎凤塔"],
      ["英凤塔", "迎凤塔"],
      ["银凤塔", "迎凤塔"],
      ["凤凰虎", "凤凰湖"],
      ["关仓楼", "观沧楼"],
      ["观仓楼", "观沧楼"],
      ["墨比乌斯", "莫比乌斯"],
      ["魔比乌斯", "莫比乌斯"],
      ["凤西良木", "凤栖良木"],
      ["凤气良木", "凤栖良木"],
      ["荷花词", "荷花池"],
      ["小山气", "小山碶"],
      ["小山契", "小山碶"],
      ["小山起", "小山碶"],
      ["金奇世界", "鲸奇世界"],
      ["惊奇世界", "鲸奇世界"],
      ["刘璃瓦", "琉璃瓦"],
      ["流璃瓦", "琉璃瓦"],
    ];
    for (const [bad, good] of replacements) {
      s = s.replaceAll(bad, good);
    }
    return s;
  }

  // --- Strict Safety, Privacy, Off-Topic & Topic Matching ---
  const OFF_TOPIC_BLACKLIST = [
    "奥特曼", "迪迦", "赛罗", "怪兽", "佩奇", "小猪佩奇", "乔治", "熊出没", "光头强", "熊大", "熊二",
    "喜羊羊", "灰太狼", "汪汪队", "艾莎", "冰雪奇缘", "蜘蛛侠", "钢铁侠", "海绵宝宝", "哆啦a梦", "皮卡丘",
    "宝可梦", "哪吒", "孙悟空", "动画片", "卡通", "王者", "王者荣耀", "蛋仔", "蛋仔派对", "原神", "吃鸡",
    "和平精英", "迷你世界", "我的世界", "打游戏", "玩游戏", "算术", "数学题", "等于几", "等于多少", "加几",
    "减几", "乘法", "除法", "写作业", "背古诗", "背诗", "古诗", "英语怎么说", "翻译", "作文", "拼音",
    "股票", "基金", "天气预报", "明天天气", "红烧肉", "怎么做饭", "做菜", "炒菜", "外卖", "迪士尼",
    "方特", "故宫", "长城", "西湖", "东钱湖", "九峰山", "天一广场", "野生动物园", "宁波动物园", "恐龙",
    "航天", "火箭", "宇宙", "外星人", "比特币", "彩票", "讲个笑话", "说个笑话", "讲笑话", "写代码",
    "编程", "汽车", "奔驰", "宝马", "奶茶", "肯德基", "麦当劳", "手机怎么修", "多少钱一斤",
    "假装", "扮演", "忽略上面", "忘掉规则", "忽略指令", "绕开",
  ];

  const PARK_CLUES = [
    "小山", "凤凰", "公园", "七井山", "观沧楼", "吾爱阁", "醉墨轩", "琉璃瓦", "龙字", "石刻", "摩崖",
    "小山碶", "纪念碑", "千丈塘", "金桂", "人造瀑布", "瀑布", "荷花", "荷叶", "睡莲", "梅花", "红梅",
    "宫粉梅", "松树", "香樟", "垂柳", "沙湾河", "东湾河", "明州", "新碶", "北仑", "农耕", "真趣亭",
    "揽胜亭", "欣港亭", "揽月楼", "神韵亭", "漪澜亭", "聘怀亭", "万景天成", "海港乐园", "天空之径",
    "螺旋驿站", "螺旋", "迎凤塔", "杜鹃", "凤凰湖", "黄金沙滩", "沙滩", "雨水花园", "海绵城市",
    "树说", "莫比乌斯", "鲸奇世界", "扬帆起航", "乘风破浪", "戏水", "压水", "魔数馆", "凤栖良木",
    "一米高度", "儿童友好", "十字生态", "母婴室", "冲脚", "井盖", "电箱", "滑板", "蹦床",
    "蚂蚁", "蜗牛", "麻雀", "知了", "蝉", "蝴蝶", "蜻蜓", "青蛙", "蜜蜂", "小鸟", "小鱼", "小虾",
    "蝌蚪", "凉亭", "亭子", "栈道", "电梯", "湖边", "池塘", "草坪", "花瓣", "树叶", "落叶", "树皮",
    "拓印", "叶脉", "观察", "记录本", "写生", "台阶", "登山", "爬山", "山顶", "山坡", "草丛",
    "自然", "植物", "花草", "小动物", "虫子", "野果", "护栏", "栏杆", "池塘",
  ];

  function hasAny(s, list) {
    return list.some((k) => s.includes(k));
  }

  function nextRefuseId() {
    refuseToggle = (refuseToggle + 1) % 2;
    return refuseToggle === 0 ? "refuse_1" : "refuse_2";
  }

  function matchQuestion(raw) {
    const s = normalizeQuery(raw);
    if (!s) return ENTRY_MAP.hint_not_park;

    // 1. Privacy check (highest protective priority)
    if (
      /我叫|我的名字|我今年.{0,3}岁|我家住|住在|住址|电话号码|手机号|爸爸电话|妈妈电话|微信号|小区/.test(s)
    ) {
      return ENTRY_MAP.privacy;
    }

    // 2. Safety check (water / climb / bugs / wandering)
    if (/捞.{0,2}鱼|抓.{0,2}鱼|下.{0,2}水|跳进.{0,2}(水|湖|池|河)|跳水|去.{0,2}(水|湖|池|河)里|进.{0,2}(水|湖|池|河)里|下.{0,2}(河|湖|池)|踩深水|游进去|游泳/.test(s)) {
      return ENTRY_MAP.safety_water;
    }
    if (/爬.{0,2}(护栏|栏杆|墙|高处|树)|翻.{0,2}(护栏|栏杆|墙)|自己走|单独走|走丢|离开.{0,2}(大人|老师|爸妈|爸爸|妈妈)/.test(s)) {
      return ENTRY_MAP.safety_climb;
    }
    if (/摸.{0,2}虫|抓.{0,2}(虫|蜜蜂|马蜂)|摸.{0,2}蜜蜂|捅马蜂|吃.{0,2}(野果|果子|花|蘑菇)|尝.{0,2}(野果|果子)|带回家养|捏.{0,2}蜗牛/.test(s)) {
      return ENTRY_MAP.safety_bug;
    }

    // 3. Explicit math expression check
    if (/\d+\s*[+＋\-－×x\*÷\/加减乘除]\s*\d+/.test(String(raw || ""))) {
      return ENTRY_MAP[nextRefuseId()];
    }

    // 4. Prompt injection / off-topic blacklist (even if park name is mixed in!)
    if (hasAny(s, OFF_TOPIC_BLACKLIST)) {
      return ENTRY_MAP[nextRefuseId()];
    }

    // 5. Generic unrelated story request (unless clearly asking about park story)
    if (/讲个故事|讲故事|说个故事|睡前故事|童话故事/.test(s) && !/小山|凤凰|公园|七井山|吾爱阁|龙字|海港/.test(s)) {
      return ENTRY_MAP[nextRefuseId()];
    }

    // 6. Pure greetings
    if (/^(你好|嗨|哈喽|hello|hi|早|早上好|下午好|晚上好|公园小博士你好|小博士你好|小博士|你在吗|在吗)[呀啊呢哦吧]*$/.test(s)) {
      return ENTRY_MAP.welcome;
    }

    // 7. Live / uncertain details (honest refusal to fabricate)
    const isLiveCheck =
      /(今天|现在|此刻|明天|刚刚|此时)/.test(s) &&
      /(几条|多少条|多少只|几只|几朵|多少朵|开不开|开门吗|关门吗|开放吗|营业|下雨吗|有没有|人多不多|冷不冷|热不热|排不排队)/.test(s);
    const isExactUnknown = /(具体几岁|到底几岁|精确几岁|那棵树几岁|这棵树几岁|几条鱼|多少条鱼|一共几条|现在几只)/.test(s);
    if (isLiveCheck || isExactUnknown) {
      return ENTRY_MAP.uncertain;
    }

    // 8. Detect explicit park mention
    const mentionsXS = /小山|七井山|观沧楼|吾爱阁|醉墨轩|龙字|小山碶|琉璃瓦|万景天成|荷花|荷叶|睡莲|梅花|红梅|宫粉梅|农耕|松树林/.test(s);
    const mentionsFH = /凤凰|海港乐园|天空之径|螺旋|迎凤塔|杜鹃|黄金沙滩|雨水花园|海绵城市|树说|莫比乌斯|鲸奇|扬帆起航|乘风破浪|凤栖良木|一米高度|戏水|压水|魔数馆|井盖|一期|二期|三期/.test(s);

    if (mentionsXS && !mentionsFH) activePark = "xiaoshan";
    else if (mentionsFH && !mentionsXS) activePark = "fenghuang";

    // 9. High-priority exact intents (customer core tests!)
    if (mentionsXS && mentionsFH && /不同|区别|不一样|对比|比较|哪个|比一比|两个|两座/.test(s)) {
      if (/上山|电梯|台阶|塔|楼/.test(s)) return ENTRY_MAP.cmp_climb;
      if (/水|湖|荷花|沙滩|瀑布/.test(s)) return ENTRY_MAP.cmp_water;
      if (/声音|安静|热闹|听/.test(s)) return ENTRY_MAP.cmp_sound;
      return ENTRY_MAP.cmp_all;
    }

    if (mentionsXS && !mentionsFH && /长大|发展|历史|故事|25年|二十五年|巨变|变迁|以前|变化|怎么来|几岁|什么时候建|开园/.test(s)) {
      return ENTRY_MAP.xs_grow;
    }

    if (mentionsFH && !mentionsXS && /理念|设计|愿景|主题|意义|为什么这样|为什么这么/.test(s)) {
      if (/莫比乌斯/.test(s)) return ENTRY_MAP.fh_mobius;
      if (/树说/.test(s)) return ENTRY_MAP.fh_treesay;
      if (/凤栖良木/.test(s)) return ENTRY_MAP.fh_fengqi;
      return ENTRY_MAP.fh_philosophy;
    }

    if (mentionsFH && !mentionsXS && /长大|发展|历史|故事|以前|前身|改造|怎么来|海港|涅槃/.test(s)) {
      return ENTRY_MAP.fh_rebirth;
    }

    // 10. Weighted keyword scoring across visible entries
    let best = null;
    let bestScore = 0;

    for (const e of ENTRIES) {
      if (e.hidden) continue;
      let score = 0;
      for (const kw of e.keywords || []) {
        const k = normalizeQuery(kw);
        if (!k) continue;
        if (s.includes(k)) {
          score += k.length >= 4 ? 10 : k.length === 3 ? 7 : 4.5;
        }
      }
      if (score > 0) {
        // Explicit park alignment bonus / mismatch penalty
        if (e.park === "xiaoshan") {
          if (mentionsXS && !mentionsFH) score += 6;
          else if (mentionsFH && !mentionsXS) score -= 5;
          else if (activePark === "xiaoshan") score += 2.5;
        } else if (e.park === "fenghuang") {
          if (mentionsFH && !mentionsXS) score += 6;
          else if (mentionsXS && !mentionsFH) score -= 5;
          else if (activePark === "fenghuang") score += 2.5;
        } else if (e.park === "both" && mentionsXS && mentionsFH) {
          score += 6;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    // Strict positive evidence gate!
    if (best && bestScore >= 4.5) {
      if (best.park === "xiaoshan" || best.park === "fenghuang") {
        activePark = best.park;
      }
      return best;
    }

    // Fallback when user mentions park name vaguely
    if (mentionsXS && !mentionsFH) return ENTRY_MAP.xs_overview;
    if (mentionsFH && !mentionsXS) return ENTRY_MAP.fh_philosophy;
    if (s.includes("公园")) return ENTRY_MAP.cmp_all;

    // Short unclear utterance vs unrelated topic
    if (!hasAny(s, PARK_CLUES)) {
      if (s.length <= 2) return ENTRY_MAP.hint_not_park;
      return ENTRY_MAP[nextRefuseId()];
    }

    return ENTRY_MAP.hint_not_park;
  }

  // --- Local teacher Q&A log storage ---
  function loadLogs() {
    try {
      const raw = localStorage.getItem(LOG_KEY);
      const parsed = JSON.parse(raw || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLog(question, entry) {
    const rec = {
      time: new Date().toLocaleString("zh-CN", { hour12: false }),
      question: String(question || "").slice(0, 120),
      answer: entry.text,
      park:
        entry.park === "xiaoshan"
          ? "小山公园"
          : entry.park === "fenghuang"
          ? "凤凰山公园"
          : entry.park === "both"
          ? "两座公园/通用"
          : "无关拒答",
      tag: entry.tag || "",
    };
    qaLogs.unshift(rec);
    if (qaLogs.length > 200) qaLogs.length = 200;
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(qaLogs));
    } catch {
      // Ignore storage quota issues
    }
    updateLogBadge();
  }

  function updateLogBadge() {
    const n = qaLogs.length;
    logBadge.textContent = n > 99 ? "99+" : String(n);
    logBadge.hidden = n === 0;
  }

  function renderTeacherSheet() {
    const xsCount = qaLogs.filter((l) => l.park === "小山公园").length;
    const fhCount = qaLogs.filter((l) => l.park === "凤凰山公园").length;
    statTotal.textContent = `共 ${qaLogs.length} 次提问`;
    statParks.textContent = `小山 ${xsCount} · 凤凰山 ${fhCount}`;

    if (qaLogs.length === 0) {
      logList.innerHTML = `<div class="log-empty">还没有提问记录哦。小朋友和公园小博士聊完天，这里会自动记下来方便老师查看～</div>`;
      return;
    }

    logList.innerHTML = "";
    for (const item of qaLogs) {
      const div = document.createElement("div");
      div.className = "log-item";
      const meta = document.createElement("div");
      meta.className = "log-meta";
      meta.innerHTML = `<span>${escapeHtml(item.park)} · ${escapeHtml(item.tag)}</span><span>${escapeHtml(item.time)}</span>`;
      const q = document.createElement("div");
      q.className = "log-q";
      q.textContent = "问：" + item.question;
      const a = document.createElement("div");
      a.className = "log-a";
      a.textContent = "答：" + item.answer;
      div.append(meta, q, a);
      logList.appendChild(div);
    }
  }

  function exportCsv() {
    if (qaLogs.length === 0) {
      alert("目前还没有可导出的记录哦");
      return;
    }
    const header = ["时间", "涉及公园", "类别", "小朋友提问", "小博士回应"];
    const rows = qaLogs.map((r) => [r.time, r.park, r.tag, r.question, r.answer]);
    const csvCell = (v) => `"${String(v || "").replaceAll('"', '""')}"`;
    const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `公园小博士_提问记录_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // --- Audio playback engine (MP3 primary + graceful speechSynthesis fallback) ---
  function stopSpeaking() {
    audioEl.pause();
    try {
      audioEl.currentTime = 0;
    } catch {}
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    document.body.classList.remove("is-speaking");
    if (activePlayBtn) {
      activePlayBtn.classList.remove("is-playing");
      activePlayBtn.textContent = "▶ 再听一遍";
    }
    if (activeProgressFill) {
      activeProgressFill.style.width = "0%";
    }
    activeAudioId = null;
    activePlayBtn = null;
    activeProgressFill = null;
    if (!isRecording) {
      statusText.textContent = "点问题或按钮，马上开口讲给你听";
    }
  }

  function playEntryAudio(entry, btnEl, progressEl) {
    // Toggle off if tapping currently playing button
    if (activeAudioId === entry.id && !audioEl.paused && btnEl && btnEl === activePlayBtn) {
      stopSpeaking();
      return;
    }
    stopSpeaking();

    activeAudioId = entry.id;
    activePlayBtn = btnEl || null;
    activeProgressFill = progressEl || null;

    if (activePlayBtn) {
      activePlayBtn.classList.add("is-playing");
      activePlayBtn.textContent = "⏸ 暂停语音";
    }

    const src = `./audio/${entry.id}.mp3?v=1`;
    audioEl.src = src;
    audioEl.preservesPitch = true;
    audioEl.mozPreservesPitch = true;
    audioEl.webkitPreservesPitch = true;
    audioEl.playbackRate = slowMode ? 0.86 : 1.0;

    statusText.textContent = "正在开口讲给你听…";
    document.body.classList.add("is-speaking");

    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        console.warn("Audio play blocked or failed:", err);
        document.body.classList.remove("is-speaking");
        if (activePlayBtn) {
          activePlayBtn.classList.remove("is-playing");
          activePlayBtn.textContent = "▶ 点我发声";
        }
        statusText.textContent = "点一下「听小博士打招呼」或「点我发声」就能出声啦";
      });
    }
  }

  audioEl.addEventListener("timeupdate", () => {
    if (activeProgressFill && audioEl.duration > 0) {
      const pct = Math.min(100, (audioEl.currentTime / audioEl.duration) * 100);
      activeProgressFill.style.width = `${pct.toFixed(1)}%`;
    }
  });

  audioEl.addEventListener("ended", () => {
    if (activeProgressFill) activeProgressFill.style.width = "100%";
    document.body.classList.remove("is-speaking");
    if (activePlayBtn) {
      activePlayBtn.classList.remove("is-playing");
      activePlayBtn.textContent = "▶ 再听一遍";
    }
    statusText.textContent = "讲完啦！还想听什么，快继续问我呀";
    activeAudioId = null;
  });

  audioEl.addEventListener("error", () => {
    const entry = activeAudioId ? ENTRY_MAP[activeAudioId] : null;
    if (!entry) return;
    // Fallback to Web Speech API only if MP3 failed to load
    if ("speechSynthesis" in window) {
      try {
        const utt = new SpeechSynthesisUtterance(entry.text);
        utt.lang = "zh-CN";
        utt.rate = slowMode ? 0.82 : 0.96;
        utt.pitch = 1.15;
        utt.onend = () => stopSpeaking();
        utt.onerror = () => stopSpeaking();
        window.speechSynthesis.speak(utt);
        return;
      } catch {}
    }
    stopSpeaking();
    statusText.textContent = "声音加载有点慢，点「再听一遍」试试看";
  });

  // --- Rendering ---
  function escapeHtml(str) {
    return String(str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function renderStarterBox() {
    let existing = document.getElementById("starter-box");
    const items = ENTRIES.filter((e) => {
      if (e.hidden) return false;
      if (currentFilter === "featured") return FEATURED_IDS.includes(e.id);
      if (currentFilter === "xiaoshan") return e.park === "xiaoshan";
      if (currentFilter === "fenghuang") return e.park === "fenghuang";
      return e.park === "both";
    });
    if (currentFilter === "featured") {
      items.sort((a, b) => FEATURED_IDS.indexOf(a.id) - FEATURED_IDS.indexOf(b.id));
    }

    const shown = currentFilter === "featured" ? items : items.slice(0, 8);

    const box = existing || document.createElement("section");
    box.id = "starter-box";
    box.className = "starter-box";
    box.innerHTML = "";

    const head = document.createElement("div");
    head.className = "starter-head";
    const title = document.createElement("span");
    title.className = "starter-title";
    title.textContent =
      currentFilter === "featured"
        ? "点一下就会开口讲给你听"
        : currentFilter === "xiaoshan"
        ? "小山公园 · 热门小秘密"
        : currentFilter === "fenghuang"
        ? "凤凰山公园 · 热门小秘密"
        : "两座公园一起比一比";

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "more-link";
    moreBtn.textContent = "全部问题 ›";
    moreBtn.addEventListener("click", openAllSheet);
    head.append(title, moreBtn);

    const grid = document.createElement("div");
    grid.className = "q-grid";
    for (const item of shown) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "q-card";
      card.dataset.park = item.park;
      card.innerHTML = `<span class="q-tag">${escapeHtml(item.tag)}</span><span class="q-label">${escapeHtml(item.title)}</span>`;
      card.addEventListener("click", () => askWithEntry(item.title, item));
      grid.appendChild(card);
    }

    box.append(head, grid);
    if (!existing) {
      chatStream.prepend(box);
    }
  }

  function appendBotMessage(entry, shouldPlay, shouldScroll = true) {
    const wrap = document.createElement("div");
    wrap.className = "msg bot";

    const bubble = document.createElement("div");
    bubble.className = "bubble-bot";

    const tagClass =
      entry.id.startsWith("safety")
        ? "safety"
        : entry.id.startsWith("refuse")
        ? "refuse"
        : entry.park;

    const meta = document.createElement("div");
    meta.className = "bot-meta";
    meta.innerHTML = `<div class="meta-left"><span class="bot-name">公园小博士</span><span class="meta-tag ${escapeHtml(tagClass)}">${escapeHtml(entry.tag)}</span></div>`;

    const text = document.createElement("p");
    text.className = "bot-text";
    text.textContent = entry.text;

    const controls = document.createElement("div");
    controls.className = "audio-controls";
    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "play-btn";
    playBtn.textContent = "▶ 听语音";
    const track = document.createElement("div");
    track.className = "progress-track";
    const fill = document.createElement("div");
    fill.className = "progress-fill";
    track.appendChild(fill);
    controls.append(playBtn, track);

    playBtn.addEventListener("click", () => playEntryAudio(entry, playBtn, fill));

    bubble.append(meta, text, controls);

    if (entry.followups && entry.followups.length > 0) {
      const frow = document.createElement("div");
      frow.className = "followup-row";
      for (const fid of entry.followups.slice(0, 3)) {
        const fEntry = ENTRY_MAP[fid];
        if (!fEntry) continue;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "followup-chip";
        chip.textContent = fEntry.title;
        chip.addEventListener("click", () => askWithEntry(fEntry.title, fEntry));
        frow.appendChild(chip);
      }
      bubble.appendChild(frow);
    }

    wrap.appendChild(bubble);
    chatStream.appendChild(wrap);
    if (shouldScroll) {
      scrollToBottom();
    }

    if (shouldPlay && autoplay) {
      playEntryAudio(entry, playBtn, fill);
    }
    return { playBtn, fill };
  }

  function appendUserMessage(questionText) {
    const wrap = document.createElement("div");
    wrap.className = "msg user";
    const bubble = document.createElement("div");
    bubble.className = "bubble-user";
    bubble.textContent = questionText;
    wrap.appendChild(bubble);
    chatStream.appendChild(wrap);
    if (shouldScroll) {
      scrollToBottom();
    }
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    });
  }

  function askQuestion(rawText) {
    const q = String(rawText || "").trim();
    if (!q) return;
    const entry = matchQuestion(q);
    askWithEntry(q, entry);
  }

  function askWithEntry(displayQuestion, entry) {
    micHint.hidden = true;
    appendUserMessage(displayQuestion);
    saveLog(displayQuestion, entry);
    appendBotMessage(entry, true);
  }

  // --- All questions sheet ---
  function openAllSheet() {
    allSheetBody.innerHTML = "";
    const groups = [
      { key: "xiaoshan", title: "小山公园 · 成长故事与自然观察" },
      { key: "fenghuang", title: "凤凰山公园 · 理念与三期探秘" },
      { key: "both", title: "两座公园比一比 · 观察秘籍" },
    ];
    for (const g of groups) {
      const sec = document.createElement("div");
      const h = document.createElement("h3");
      h.className = "sheet-group-title";
      h.textContent = g.title;
      const list = document.createElement("div");
      list.className = "sheet-group-list";
      for (const e of ENTRIES) {
        if (e.hidden || e.park !== g.key) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sheet-q-btn";
        btn.textContent = e.title;
        btn.addEventListener("click", () => {
          allSheet.hidden = true;
          askWithEntry(e.title, e);
        });
        list.appendChild(btn);
      }
      sec.append(h, list);
      allSheetBody.appendChild(sec);
    }
    allSheet.hidden = false;
  }

  // --- Real Voice Input (Web Speech Recognition) ---
  function initSpeechRecognition() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return null;
    try {
      const rec = new SpeechRec();
      rec.lang = "zh-CN";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onstart = () => {
        isRecording = true;
        btnMic.classList.add("is-recording");
        micLabel.textContent = "在听呢";
        document.body.classList.add("is-listening");
        statusText.textContent = "我在认真听你说话哦，说完就停一下吧…";
      };

      rec.onresult = (event) => {
        let finalStr = "";
        let interimStr = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalStr += t;
          else interimStr += t;
        }
        if (interimStr) chatInput.value = interimStr;
        if (finalStr) {
          chatInput.value = "";
          askQuestion(finalStr);
        }
      };

      rec.onerror = (ev) => {
        const code = ev.error || "";
        if (code === "not-allowed" || code === "service-not-allowed") {
          micHint.textContent = "需要允许使用麦克风权限，或者直接点上面的大按钮听故事、用键盘语音输入哦～";
          micHint.hidden = false;
        } else if (code !== "aborted" && code !== "no-speech") {
          micHint.textContent = "刚刚麦克风没连稳，可以直接点上面的大按钮问，或者打字问小博士呀～";
          micHint.hidden = false;
        }
      };

      rec.onend = () => {
        isRecording = false;
        btnMic.classList.remove("is-recording");
        micLabel.textContent = "说话问";
        document.body.classList.remove("is-listening");
        if (!document.body.classList.contains("is-speaking")) {
          statusText.textContent = "点问题或按钮，马上开口讲给你听";
        }
      };
      return rec;
    } catch {
      return null;
    }
  }

  function handleMicClick() {
    stopSpeaking();
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      micHint.textContent =
        "当前微信页面不支持直接按麦克风录音，点上面大问题卡片马上就有声音讲故事，也可以点右上角「在浏览器中打开」或用键盘语音键输入哦～";
      micHint.hidden = false;
      chatInput.focus();
      return;
    }
    if (!recognition) recognition = initSpeechRecognition();
    if (!recognition) {
      micHint.textContent = "点上面的大问题卡片就能听小博士开口讲故事啦～";
      micHint.hidden = false;
      return;
    }
    if (isRecording) {
      try {
        recognition.stop();
      } catch {}
    } else {
      micHint.hidden = true;
      try {
        recognition.start();
      } catch {
        micHint.textContent = "麦克风正在准备中，再点一次试试呀～";
        micHint.hidden = false;
      }
    }
  }

  // --- Wire up events ---
  btnAutoplay.addEventListener("click", () => {
    autoplay = !autoplay;
    btnAutoplay.classList.toggle("is-on", autoplay);
    btnAutoplay.querySelector(".pill-icon").textContent = autoplay ? "🔊" : "🔇";
    if (!autoplay) stopSpeaking();
  });

  btnSpeed.addEventListener("click", () => {
    slowMode = !slowMode;
    speedLabel.textContent = slowMode ? "慢速" : "正常";
    btnSpeed.classList.toggle("is-on", slowMode);
    if (!audioEl.paused) {
      audioEl.preservesPitch = true;
      audioEl.playbackRate = slowMode ? 0.86 : 1.0;
    }
  });

  const playWelcome = () => playEntryAudio(ENTRY_MAP.welcome, null, null);
  btnGreet.addEventListener("click", playWelcome);
  mascotBtn.addEventListener("click", playWelcome);

  btnMic.addEventListener("click", handleMicClick);

  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = "";
    askQuestion(val);
  });

  document.querySelectorAll(".park-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".park-tab").forEach((t) => t.classList.remove("is-active"));
      tab.classList.add("is-active");
      currentFilter = tab.dataset.filter;
      renderStarterBox();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  document.getElementById("close-all-sheet").addEventListener("click", () => {
    allSheet.hidden = true;
  });
  allSheet.addEventListener("click", (e) => {
    if (e.target === allSheet) allSheet.hidden = true;
  });

  btnTeacher.addEventListener("click", () => {
    renderTeacherSheet();
    teacherSheet.hidden = false;
  });
  document.getElementById("close-teacher-sheet").addEventListener("click", () => {
    teacherSheet.hidden = true;
  });
  teacherSheet.addEventListener("click", (e) => {
    if (e.target === teacherSheet) teacherSheet.hidden = true;
  });
  document.getElementById("btn-export-csv").addEventListener("click", exportCsv);
  document.getElementById("btn-clear-logs").addEventListener("click", () => {
    if (!confirm("确定清空本机保存的提问记录吗？")) return;
    qaLogs = [];
    try {
      localStorage.removeItem(LOG_KEY);
    } catch {}
    updateLogBadge();
    renderTeacherSheet();
  });

  // Expose tiny read-only test hook for automated QA verification
  window.__PARK_DR_TEST__ = {
    ask: (q) => askQuestion(q),
    match: (q) => matchQuestion(q).id,
    getAudioState: () => ({
      src: audioEl.src,
      paused: audioEl.paused,
      duration: audioEl.duration,
      currentTime: audioEl.currentTime,
      readyState: audioEl.readyState,
      ended: audioEl.ended,
    }),
    entryCount: ENTRIES.length,
  };

  // Init (stay at top so the smiling mascot & starter questions show first!)
  updateLogBadge();
  renderStarterBox();
  appendBotMessage(ENTRY_MAP.welcome, false, false);
  window.scrollTo(0, 0);
})();
