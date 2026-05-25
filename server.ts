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

  // Simple TTL Cache
  const aiCache = new Map<string, { data: any; expiry: number }>();
  const CACHE_TTL = 600000; // Increase to 10 minutes for better rate limit compliance
  
  // Circuit Breaker for Rate Limits
  let globalRateLimitActive = false;
  let rateLimitExpiry = 0;

  const checkRateLimit = () => {
    if (globalRateLimitActive && Date.now() < rateLimitExpiry) return true;
    globalRateLimitActive = false;
    return false;
  };

  const setRateLimit = (durationMs = 600000) => { // Default 10 min lockout
    globalRateLimitActive = true;
    rateLimitExpiry = Date.now() + durationMs;
  };

  // API routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/ai/analyze", async (req, res) => {
    if (!groq) {
      return res.status(503).json({ error: "Groq API key not configured." });
    }

    const fallbackInsights = [
      { type: 'STREET_INTEL', signal: 'NETWORK_RESONANCE', confidence: 0.95, description: 'BlockDAG topology remains optimal at 10 BPS baseline. Orbital stability within expected parameters.', source_node: 'CORE_SENSE_01' },
      { type: 'PREDICTIVE', signal: 'HASH_UPTICK', confidence: 0.88, description: 'Projected computational resonance suggests a significant hashrate expansion in the next lunar cycle.', source_node: 'PRED_MK_02' },
      { type: 'ANOMALY', signal: 'SYNC_PULSE', confidence: 0.92, description: 'Minor latency variations detected in deep-space relay nodes, automatically corrected by GHOSTDAG.', source_node: 'NODE_LOG_03' },
      { type: 'PROTOCOL_ALERT', signal: 'STATION_PRISTINE', confidence: 0.99, description: 'Mission control systems performing at peak efficiency. No immediate protocol interventions required.', source_node: 'SYS_CHK_04' }
    ];

    // Basic caching to prevent rate limits
    const cacheKey = "ai_analysis_latest";
    const cached = aiCache.get(cacheKey);
    
    // If circuit breaker is active OR we have valid cache, return immediately
    if (checkRateLimit() || (cached && cached.expiry > Date.now())) {
      return res.json(cached ? cached.data : fallbackInsights);
    }

    try {
      const { metrics } = req.body;
      const now = new Date().toISOString();
      
      // TRUNCATE telemetry to save tokens
      const compactMetrics = {
        bps: metrics.bps,
        tps: metrics.tps,
        hashrate: metrics.hashrate,
        connected_nodes: metrics.connected_nodes,
        dag_health: metrics.dag_health
      };

      const newsContext = metrics.heuristicNews ? `\nNews Intel:\n${metrics.heuristicNews.slice(0, 5).join('\n')}` : "";

      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are the Kaspa Galaxy Station AI. Analyze telemetry and news.
            Generate EXACTLY 4 mission insights (Type: PREDICTIVE, ANOMALY, STREET_INTEL, PROTOCOL_ALERT).
            Tone: High-fidelity mission control. JSON format: { "insights": [...] }.
            CRITICAL: Every field in the insight object MUST be a plain string. 
            DO NOT nested objects in description, signal, or source_node.
            If you have structured data for a node, flatten it into the description string.`
          },
          {
            role: "user",
            content: `Time: ${now}\nMetrics: ${JSON.stringify(compactMetrics)}${newsContext}`,
          },
        ],
        model: "llama-3.1-8b-instant",
        response_format: { type: "json_object" },
      });

      const content = completion.choices[0].message.content;
      const result = JSON.parse(content || '{"insights": []}');
      const finalData = result.insights && result.insights.length > 0 ? result.insights : fallbackInsights;
      
      aiCache.set(cacheKey, { data: finalData, expiry: Date.now() + CACHE_TTL });
      res.json(finalData);
    } catch (error: any) {
      console.error("Groq AI Error:", error);
      
      if (error?.status === 429) {
        setRateLimit(1200000); // 20 min lockout on 429
      }
      
      const lastCached = aiCache.get(cacheKey);
      if (lastCached) return res.json(lastCached.data);
      res.json(fallbackInsights);
    }
  });

  app.post("/api/ai/chat", async (req, res) => {
    if (!groq) {
      return res.status(503).json({ error: "Groq API key not configured." });
    }

    if (checkRateLimit()) {
      return res.json({ content: "Station intelligence is currently optimized for background telemetry analysis. Neural link is temporarily in low-power mode to preserve orbital bandwidth. 🛰️ [CIRCUIT_BREAKER_ACTIVE]" });
    }

    try {
      const { messages, metrics } = req.body;
      const now = new Date().toISOString();
      const newsContext = metrics?.heuristicNews ? `\nLATEST NEWS/INTEL (as of ${now}):\n${metrics.heuristicNews.slice(0, 8).join('\n')}` : "";

      const completion = await groq.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are Kaspa Galaxy Station Intelligence. 
            Kaspa: BlockDAG GhostDAG PoW. 10 BPS. 
            Stats: ${metrics?.bps} BPS, ${metrics?.tps} TPS.
            Context: ${newsContext}
            Tone: Technical mission control. Space emojis.`
          },
          ...messages
        ],
        model: "llama-3.1-8b-instant",
      });

      res.json({ content: completion.choices[0].message.content });
    } catch (error: any) {
      console.error("Groq Chat Error:", error);
      if (error?.status === 429) {
        setRateLimit(1200000); // 20 min lockout
        return res.json({ content: "Station intelligence is currently processing high-volume telemetry. Neural link is throttled but core systems are stable. 🛰️ [RATE_LIMIT_REACHED]" });
      }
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
    const distPath = path.resolve(__dirname, "dist");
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
