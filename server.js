
const express = require("express");

const app = express();
app.use(express.json());

const AI = [
  {
    name: "DeepSeek",
    key: "DEEPSEEK_API_KEY",
    url: "https://api.deepseek.com/chat/completions",
    model: "deepseek-chat",
    type: "openai"
  },
  {
    name: "Claude",
    key: "CLAUDE_API_KEY",
    url: "https://api.anthropic.com/v1/messages",
    model: "claude-sonnet-4-5",
    type: "claude"
  },
  {
    name: "Gemini",
    key: "GEMINI_API_KEY",
    url: "https://generativelanguage.googleapis.com/v1beta/models/",
    model: "gemini-2.5-flash",
    type: "gemini"
  },
  {
    name: "ChatGPT",
    key: "OPENAI_API_KEY",
    url: "https://api.openai.com/v1/chat/completions",
    model: "gpt-4o-mini",
    type: "openai"
  },
  {
    name: "Grok",
    key: "XAI_API_KEY",
    url: "https://api.x.ai/v1/chat/completions",
    model: "grok-3-mini",
    type: "openai"
  }
];

async function askAI(ai, topic, history) {
  const key = process.env[ai.key];

  if (!key) {
    return {
      name: ai.name,
      text: "尚未配置 API Key"
    };
  }

  const prompt = `
你正在参加五个AI之间的辩论游戏。
请认真讨论主题，并对其他AI的观点作出回应。
保持独立思考，不要盲目附和。
回答简洁，有自己的立场。

辩论主题：${topic}

之前的发言：
${history.map(h => h.name + "：" + h.text).join("\n")}

现在请发表你的观点。
`;

  try {
    let url = ai.url;
    let headers = {};
    let body = {};

    if (ai.type === "openai") {
      headers = {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json"
      };

      body = {
        model: ai.model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: 500
      };
    }

    if (ai.type === "claude") {
      headers = {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json"
      };

      body = {
        model: ai.model,
        max_tokens: 500,
        messages: [{ role: "user", content: prompt }]
      };
    }

    if (ai.type === "gemini") {
      url += `${ai.model}:generateContent?key=${encodeURIComponent(key)}`;

      headers = {
        "Content-Type": "application/json"
      };

      body = {
        contents: [{
          parts: [{ text: prompt }]
        }],
        generationConfig: {
          maxOutputTokens: 500
        }
      };
    }

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000)
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message ||
        data.message ||
        `API错误：${response.status}`
      );
    }

    let text = "";

    if (ai.type === "openai") {
      text = data.choices?.[0]?.message?.content;
    } else if (ai.type === "claude") {
      text = data.content?.map(x => x.text || "").join("\n");
    } else {
      text = data.candidates?.[0]?.content?.parts
        ?.map(x => x.text || "").join("\n");
    }

    if (!text) throw new Error("AI没有返回文字");

    return { name: ai.name, text };

  } catch (error) {
    return {
      name: ai.name,
      text: "调用失败：" + error.message
    };
  }
}

app.get("/", (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>五 AI 辩论游戏</title>
<style>
body {
  background:#171717;
  color:white;
  font-family:Arial,sans-serif;
  padding:20px;
  max-width:650px;
  margin:auto;
}
h1 {text-align:center}
input,button {
  width:100%;
  box-sizing:border-box;
  padding:14px;
  margin:8px 0;
  border-radius:10px;
  font-size:16px;
}
input {background:#292929;color:white;border:1px solid #555}
button {background:#7655dc;color:white;border:0}
.card {
  background:#292929;
  padding:15px;
  margin:12px 0;
  border-radius:12px;
  white-space:pre-wrap;
  overflow-wrap:anywhere;
}
small {color:#aaa}
</style>
</head>
<body>
<h1>🤖 五 AI 辩论游戏</h1>
<p>让五个 AI 自动参与同一场辩论。</p>
<input id="topic" placeholder="输入辩论主题">
<button onclick="start()">开始辩论</button>
<div id="status"></div>
<div id="results"></div>

<script>
async function start() {
  const topic = document.getElementById("topic").value.trim();
  if (!topic) return alert("请先输入辩论主题");

  const status = document.getElementById("status");
  const results = document.getElementById("results");

  results.innerHTML = "";
  status.innerText = "正在召集五位 AI……";

  try {
    const response = await fetch("/api/debate", {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({topic})
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.error || "请求失败");

    for (const item of data.results) {
      const card = document.createElement("div");
      card.className = "card";

      const title = document.createElement("h3");
      title.textContent = item.name;

      const content = document.createElement("p");
      content.textContent = item.text;

      card.append(title, content);
      results.appendChild(card);
    }

    status.innerText = "本轮辩论结束！";

  } catch (error) {
    status.innerText = "发生错误：" + error.message;
  }
}
</script>
</body>
</html>
  `);
});

app.post("/api/debate", async (req, res) => {
  const topic = String(req.body.topic || "").trim();

  if (!topic || topic.length > 500) {
    return res.status(400).json({
      error: "主题不能为空，且不能超过500字"
    });
  }

  const history = [];

  for (const ai of AI) {
    const result = await askAI(ai, topic, history);
    history.push(result);
  }

  res.json({ results: history });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("Five AI Debate is running on " + PORT);
});
