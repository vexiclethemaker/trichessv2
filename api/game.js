// Stores each game as one JSON blob in Redis (Upstash), keyed by its 4-letter code.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN)
    return res.status(500).json({ error: "Redis isn’t connected: the KV_REST_API_URL / KV_REST_API_TOKEN environment variables are missing, so the server has nowhere to save games. In Vercel, connect an Upstash Redis database to this project, then redeploy." });
  const code = String(req.query.code || "").toUpperCase();
  if (!/^[A-Z]{4}$/.test(code))
    return res.status(400).json({ error: "That isn’t a valid game code: it must be exactly 4 letters (A–Z)." });
  try {
    if (req.method === "GET") {
      const v = await redis(["GET", "tc:" + code]);
      if (!v) return res.status(404).json({ error: "not found" });
      return res.status(200).json(JSON.parse(v));
    }
    if (req.method === "PUT") {
      const s = req.body;
      const text = JSON.stringify(s);
      if (!s || !Array.isArray(s.b) || s.b.length !== 144 || !Array.isArray(s.seats) || text.length > 20000)
        return res.status(400).json({ error: "The game data was rejected because it is malformed or larger than the 20 KB limit." });
      await redis(["SET", "tc:" + code, text, "EX", 86400]); // games expire after 24h
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: "This endpoint only accepts GET (load a game) and PUT (save a game), not " + req.method + "." });
  } catch (e) {
    return res.status(500).json({ error: "The server couldn’t talk to Redis: " + e.message + ". Check that the database is connected and its token is valid, then redeploy." });
  }
};
