const BACKEND = "https://railstar-ntes-server.vercel.app";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({error:"Method not allowed"});
  const token = process.env.RAILSTAR_NTES_DEV_TOKEN;
  if (!token) return res.status(503).json({error:"Train service is not configured."});
  const number = String(req.query.number || "");
  const date = String(req.query.date || "");
  if (!/^\d{5}$/.test(number) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(422).json({error:"Enter a five-digit train number and valid date."});
  const d = new Date(date+"T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==date) return res.status(422).json({error:"Invalid journey date."});
  const startDate = d.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"UTC"}).replace(/ /g,"-");
  try {
    const upstream = await fetch(BACKEND+"/v1/trains/"+number+"/live?start_date="+encodeURIComponent(startDate),{headers:{Accept:"application/json",Authorization:"Bearer "+token},signal:AbortSignal.timeout(25000)});
    const body=await upstream.text();
    res.setHeader("Content-Type",upstream.headers.get("content-type") || "application/json");
    return res.status(upstream.status).send(body);
  } catch { return res.status(502).json({error:"Train service temporarily unavailable."}); }
}
