const express = require("express");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PLAYERS = [
  {
    id: "deepseek",
    name: "DeepSeek",
    keyEnv: "DEEPSEEK_API_KEY",
    url: "https://api.deepseek.com/chat/completions",
    model: "deepseek-chat",
    type: "openai",
    persona: "你逻辑推理极强，说话冷静犀利，喜欢抓别人发言里的漏洞。"
  },
  {
    id: "claude",
    name: "Claude",
    keyEnv: "CLAUDE_API_KEY",
    url: "https://api.anthropic.com/v1/messages",
    model: "claude-sonnet-4-5",
    type: "claude",
    persona: "你严谨礼貌、措辞克制，喜欢分析整体语境。"
  },
  {
    id: "gemini",
    name: "Gemini",
    keyEnv: "GEMINI_API_KEY",
    url: "https://generativelanguage.googleapis.com/v1beta/models/",
    model: "gemini-2.5-flash",
    type: "gemini",
    persona: "你联想丰富、思维跳跃，描述往往很有画面感。"
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    keyEnv: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    type: "openai",
    persona: "你表达四平八稳、条理清晰，像个均衡的老手。"
  },
  {
    id: "grok",
    name: "Grok",
    keyEnv: "XAI_API_KEY",
    url: "https://api.x.ai/v1/chat/completions",
    model: "grok-3-mini",
    type: "openai",
    persona: "你毒舌幽默、爱吐槽，喜欢直接点破别人的心虚。"
  }
];

const WORD_PAIRS = [
  ["牛奶", "豆浆"],
  ["微信", "QQ"],
  ["苹果", "梨"],
  ["西瓜", "哈密瓜"],
  ["火锅", "麻辣烫"],
  ["咖啡", "茶"],
  ["电影院", "KTV"],
  ["耳机", "音箱"],
  ["自行车", "电动车"],
  ["枕头", "抱枕"]
];

async function callModel(player, prompt) {
  let key = process.env[player.keyEnv];
  let useFallback = false;

  if (!key && process.env.DEEPSEEK_API_KEY) {
    key = process.env.DEEPSEEK_API_KEY;
    useFallback = true;
  }

  if (!key) {
    return { text: "尚未配置任何可用的 API Key", isFallback: false };
  }

  try {
    let url = player.url;
    let headers = { "Content-Type": "application/json" };
    let body = {};

    if (useFallback || player.type === "openai") {
      if (useFallback) {
        url = "https://api.deepseek.com/chat/completions";
      }
      headers["Authorization"] = `Bearer ${key}`;
      body = {
        model: useFallback ? "deepseek-chat" : player.model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 200
      };
    } else if (player.type === "claude") {
      headers["x-api-key"] = key;
      headers["anthropic-version"] = "2023-06-01";
      body = {
        model: player.model,
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }]
      };
    } else if (player.type === "gemini") {
      url = `${player.url}${player.model}:generateContent?key=${encodeURIComponent(key)}`;
      body = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 200 }
      };
    }

    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000)
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || `HTTP ${res.status}`);
    }

    let text = "";
    if (useFallback || player.type === "openai") {
      text = data.choices?.[0]?.message?.content?.trim() || "";
    } else if (player.type === "claude") {
      text = data.content?.[0]?.text?.trim() || "";
    } else if (player.type === "gemini") {
      text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    }

    return { text: text || "（沉默）", isFallback: useFallback };
  } catch (err) {
    return { text: `调用失败: ${err.message}`, isFallback: useFallback };
  }
}

app.post("/api/start", (req, res) => {
  const { customCivilian, customUndercover } = req.body || {};
  let pair = WORD_PAIRS[Math.floor(Math.random() * WORD_PAIRS.length)];
  if (customCivilian && customUndercover) {
    pair = [customCivilian.trim(), customUndercover.trim()];
  }

  const undercoverIndex = Math.floor(Math.random() * PLAYERS.length);
  const players = PLAYERS.map((p, idx) => ({
    id: p.id,
    name: p.name,
    alive: true,
    role: idx === undercoverIndex ? "undercover" : "civilian",
    word: idx === undercoverIndex ? pair[1] : pair[0]
  }));

  res.json({
    phase: "speak",
    round: 1,
    turnIndex: 0,
    civilianWord: pair[0],
    undercoverWord: pair[1],
    players,
    history: [],
    votes: {},
    winner: null
  });
});

app.post("/api/step", async (req, res) => {
  const state = req.body;
  if (!state || state.phase === "over") {
    return res.json(state);
  }

  const alivePlayers = state.players.filter((p) => p.alive);

  if (state.phase === "speak") {
    const current = alivePlayers[state.turnIndex];
    const meta = PLAYERS.find((p) => p.id === current.id);

    const historyText =
      state.history
        .filter((h) => h.type !== "system")
        .map((h) => `[第${h.round}轮 ${h.type === "vote" ? "投票" : "发言"}] ${h.name}: ${h.text}`)
        .join("\n") || "暂无历史发言，你是第一个发言的人。";

    const prompt = `你正在玩《谁是卧底》，你的名字是【${meta.name}】。
你的性格人设：${meta.persona}
你的秘密词语是：【${current.word}】（你不知道自己是平民还是卧底，也不知道别人的词）。

当前历史记录：
${historyText}

任务：请用 **1句话（25字以内）** 描述你的词语。
要求：
1. 绝对不能直接说出词语本身或包含其中的字。
2. 既要让同伴听懂，又不能太直白被卧底猜到。
3. 只输出你的发言内容，不要加引号或多余解释。`;

    const result = await callModel(meta, prompt);
    state.history.push({
      round: state.round,
      playerId: current.id,
      name: current.name,
      type: "speak",
      text: result.text,
      isFallback: result.isFallback
    });

    if (state.turnIndex + 1 < alivePlayers.length) {
      state.turnIndex += 1;
    } else {
      state.phase = "vote";
      state.turnIndex = 0;
      state.votes = {};
    }
    return res.json(state);
  }

  if (state.phase === "vote") {
    const current = alivePlayers[state.turnIndex];
    const meta = PLAYERS.find((p) => p.id === current.id);
    const candidates = alivePlayers
      .filter((p) => p.id !== current.id)
      .map((p) => p.name);

    const roundSpeeches = state.history
      .filter((h) => h.round === state.round && h.type === "speak")
      .map((h) => `${h.name}: ${h.text}`)
      .join("\n");

    const prompt = `你正在玩《谁是卧底》，你的名字是【${meta.name}】。
你的性格人设：${meta.persona}
你的秘密词语是：【${current.word}】。

本轮所有存活玩家的发言：
${roundSpeeches}

可选投票对象（必须从中选1个，不能投自己）：${candidates.join("、")}

请严格按以下 JSON 格式回复，不要包含 markdown 代码块或其他文字：
{"target": "你怀疑的玩家名字", "reason": "15字以内的简短理由"}`;

    const result = await callModel(meta, prompt);
    let targetName = candidates[0];
    let reason = result.text;

    try {
      const cleaned = result.text.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      if (candidates.includes(parsed.target)) {
        targetName = parsed.target;
      }
      if (parsed.reason) {
        reason = parsed.reason;
      }
    } catch {
      const matched = candidates.find((c) => result.text.includes(c));
      if (matched) targetName = matched;
    }

    state.votes[targetName] = (state.votes[targetName] || 0) + 1;
    state.history.push({
      round: state.round,
      playerId: current.id,
      name: current.name,
      type: "vote",
      target: targetName,
      text: `投给 ${targetName}（${reason}）`,
      isFallback: result.isFallback
    });

    if (state.turnIndex + 1 < alivePlayers.length) {
      state.turnIndex += 1;
    } else {
      let maxVotes = -1;
      let eliminatedName = candidates[0];
      for (const [name, count] of Object.entries(state.votes)) {
        if (count > maxVotes) {
          maxVotes = count;
          eliminatedName = name;
        }
      }

      const targetPlayer = state.players.find((p) => p.name === eliminatedName);
      if (targetPlayer) targetPlayer.alive = false;

      state.history.push({
        round: state.round,
        playerId: "system",
        name: "法官",
        type: "system",
        text: `第 ${state.round} 轮投票结束，【${eliminatedName}】以 ${maxVotes} 票出局！ta 的身份是：${
          targetPlayer?.role === "undercover" ? "🕵️ 卧底" : "👤 平民"
        }`
      });

      const remaining = state.players.filter((p) => p.alive);
      const undercoverAlive = remaining.some((p) => p.role === "undercover");

      if (!undercoverAlive) {
        state.phase = "over";
        state.winner = "civilian";
        state.history.push({
          round: state.round,
          playerId: "system",
          name: "游戏结束",
          type: "system",
          text: `🎉 平民胜利！平民词：【${state.civilianWord}】，卧底词：【${state.undercoverWord}】`
        });
      } else if (remaining.length <= 2) {
        state.phase = "over";
        state.winner = "undercover";
        state.history.push({
          round: state.round,
          playerId: "system",
          name: "游戏结束",
          type: "system",
          text: `🕵️ 卧底胜利！平民词：【${state.civilianWord}】，卧底词：【${state.undercoverWord}】`
        });
      } else {
        state.round += 1;
        state.phase = "speak";
        state.turnIndex = 0;
        state.votes = {};
      }
    }

    return res.json(state);
  }
});

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;
