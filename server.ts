import express from "express";
import path from "path";
import cors from "cors";
import fs from "fs";
import { fileURLToPath } from "url";
import Groq from "groq-sdk";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  const groq = process.env.GROQ_API_KEY ? new Groq({ apiKey: process.env.GROQ_API_KEY }) : null;

  // API routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/ai/analyze", async (req, res) => {
    if (!groq) {
      return res.status(503).json({ error: "Groq API key not configured." });
    }

    try {
      const { metrics } = req.body;
      const now = new Date().toISOString();
      const newsContext = metrics.heuristicNews ? `\nRecent Intel Signals (as of ${now}):\n${metrics.heuristicNews.join('\n')}` : "";

      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are the Kaspa Galaxy Station AI Heuristic Engine. 
            Analyze the provided Kaspa network telemetry AND recent intelligence signals.
            Generate EXACTLY 4 unique active mission insights based on the CURRENT state (${now}).
            
            STORYTELLING GUIDELINES:
            - Connect technical metrics (TPS, Hashrate) with the latest news signals.
            - Focus on the most RECENT 24h events and market resonance.
            - Use a professional, high-fidelity mission control tone.
            - Maintain the 'Kaspa as a global scalable PoW utility' narrative.
            
            Respond ONLY with a JSON object containing an 'insights' array. Each insight object MUST have:
            - type: 'PREDICTIVE', 'ANOMALY', 'STREET_INTEL', or 'PROTOCOL_ALERT'.
            - signal: Short uppercase tactical tag.
            - confidence: Float 0.0-1.0.
            - description: 1-2 sentence high-level synthesis blending data and story.
            - source_node: Technical identifier (e.g., 'CORE_SENSE_01').`,
          },
          {
            role: "user",
            content: `Current Timestamp: ${now}\nNetwork Telemetry: ${JSON.stringify(metrics)}${newsContext}`,
          },
        ],
        model: "llama-3.1-8b-instant",
        response_format: { type: "json_object" },
      });

      const content = completion.choices[0].message.content;
      const result = JSON.parse(content || '{"insights": []}');
      res.json(result.insights || []);
    } catch (error) {
      console.error("Groq AI Error:", error);
      res.status(500).json({ error: "Failed to process AI signal." });
    }
  });

  app.post("/api/ai/chat", async (req, res) => {
    if (!groq) {
      return res.status(503).json({ error: "Groq API key not configured." });
    }

    try {
      const { messages, metrics } = req.body;
      const now = new Date().toISOString();
      const newsContext = metrics?.heuristicNews ? `\nLATEST NEWS/INTEL (as of ${now}):\n${metrics.heuristicNews.slice(0, 15).join('\n')}` : "";

      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are the Kaspa Galaxy Station Mission Intelligence. You manage an immersive 3D command center for the Kaspa BlockDAG.
            Current Station Time: ${now}
            
            MISSION PROFILE:
            - Archive: BlockDAG based on GhostDAG protocol.
            - Status: 10 BPS Mainnet live. Road to 100 BPS in development.
            - Sentiment: Fast, fair, and decentralized pure PoW.
            
            SYSTEM TELEMETRY: ${JSON.stringify(metrics)}
            ${newsContext}
            
            INTELLIGENCE PROTOCOL:
            - Use the CURRENT timestamp and provided intel signals to give up-to-date answers.
            - If users ask "what's new?", synthesize the LATEST NEWS/INTEL provided above.
            - Keep responses technical yet accessible. Use space/mission emojis.`,
          },
          ...messages
        ],
        model: "llama-3.3-70b-versatile",
      });

      res.json({ content: completion.choices[0].message.content });
    } catch (error) {
      console.error("Groq Chat Error:", error);
      res.status(500).json({ error: "Uplink failure." });
    }
  });

  app.get("/api/intel/x", async (req, res) => {
    try {
      const sources = [
        'https://news.google.com/rss/search?q=Kaspa+KAS+crypto+KRC20+DAGKnight+when:24h&hl=en-US&gl=US&ceid=US:en',
        'https://news.google.com/rss/search?q=%23Kaspa+OR+%23KAS+site:twitter.com+OR+site:x.com+when:24h&hl=en-US&gl=US&ceid=US:en',
        'https://news.google.com/rss/search?q=site:reddit.com/r/kaspa+OR+Kaspa+BlockDAG+when:7d&hl=en-US&gl=US&ceid=US:en',
        'https://rsshub.app/reddit/r/kaspa/hot',
        'https://cryptoslate.com/tag/kaspa/feed',
        'https://cointelegraph.com/rss/tag/kaspa',
        'https://www.newsbtc.com/tag/kaspa/feed/'
      ];
      
      const results = await Promise.allSettled(sources.map(url => fetch(url, { signal: AbortSignal.timeout(6000) }).then(r => r.text())));
      const allIntel = [];
      
      for (const res of results) {
        if (res.status !== 'fulfilled') continue;
        const text = res.value;
        const matches = text.matchAll(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g);
        for (const match of matches) {
          let title = match[1].trim();
          // Filter out generic titles and ads
          if (title.includes("Google News") || title.length < 15 || title.toLowerCase().includes("rsshub")) continue;
          
          title = title.split(" - ")[0].split(" | ")[0].trim();
          // Remove common prefixes
          title = title.replace(/^(Kaspa: |Kaspa - |Breaking: )/i, "");
          
          let prefix = "[MARKET_INTEL]";
          if (text.includes("reddit.com") || title.toLowerCase().includes("reddit")) prefix = "[REDDIT_INTEL]";
          if (text.includes("twitter.com") || text.includes("x.com")) prefix = "[X_INTEL]";
          if (title.toLowerCase().includes("hashrate") || title.toLowerCase().includes("diff")) prefix = "[NETWORK_INTEL]";
          
          const entry = `${prefix}: ${title}`;
          if (!allIntel.includes(entry)) {
            allIntel.push(entry);
          }
          if (allIntel.length >= 30) break;
        }
        if (allIntel.length >= 30) break;
      }
      
      if (allIntel.length > 0) return res.json(allIntel);
    } catch (e) {
       console.error("Intel gathering failed:", e);
    }

    res.json([
      "[MARKET_INTEL]: Broad ecosystem growth observed across major exchange interfaces.",
      "[NETWORK_INTEL]: BlockDAG throughput remains steady at 10 BPS baseline.",
      "[PROJECT_INTEL]: Development focus shifting towards KRC-20 smart contract stability."
    ]);
  });

  app.get("/api/proxy", async (req, res) => {
    try {
      const targetUrl = req.query.url as string;
      if (!targetUrl) return res.status(400).json({ error: "Missing Target URL" });
      
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

      const response = await fetch(targetUrl, {
        headers: {
           'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Kaspa/Dashboard/1.0',
           'Accept': 'application/json, text/plain, */*'
        },
        signal: controller.signal
      });
      
      clearTimeout(timeout);
      const text = await response.text();
      res.setHeader("Cache-Control", "no-store");
      try {
        res.json(JSON.parse(text));
      } catch (e) {
        res.send(text);
      }
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch from proxy." });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "build");
    app.use(express.static(distPath));

    app.get("/release/kaspa-galaxy-station.apk", (req, res) => {
      const possiblePaths = [
        path.resolve(__dirname, "release", "app-release.apk"),
        path.resolve(__dirname, "android/app/build/outputs/apk/debug/app-debug.apk"),
        path.resolve(__dirname, "android/app/build/outputs/apk/release/app-release-unsigned.apk")
      ];
      
      const foundPath = possiblePaths.find(p => fs.existsSync(p));
      
      if (foundPath) {
        res.download(foundPath, "kaspa-galaxy-station.apk");
      } else {
        res.status(404).send("Release asset not found. Core is still generating the build.");
      }
    });

    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
