/**
 * GET /api/country
 *
 * Devuelve el código de país detectado por Vercel mediante la cabecera
 * `vercel-geo-country` (o `x-vercel-ip-country`). No almacena direcciones IP
 * ni solicita geolocalización GPS. Solo usa la cabecera que inyecta el edge de
 * Vercel, basada en la IP de la solicitud.
 *
 * Respuesta: { country: "GT" | "SV" | ... | null }
 */

export function createCountryHandler({ env = process.env } = {}) {
  return async function handler(req, res) {
    if (req.method !== "GET") {
      res.setHeader?.("Allow", "GET");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const headers = req.headers || {};
    const country =
      String(headers["vercel-geo-country"] || headers["x-vercel-ip-country"] || "")
        .trim()
        .toUpperCase() || null;

    // CORS para permitir llamadas desde el frontend en cualquier subdominio.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    return res.status(200).json({ country });
  };
}

export default createCountryHandler();
