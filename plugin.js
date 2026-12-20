/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept-Language": "es-419,es;q=0.9"
};

function cleanStr(str) {
  return str
    .replace(/\\u0026/g, "&")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractDramas(html) {
  const items = [];
  const seen = new Set();

  // Desescapa comillas y barras del payload Next.js sin usar decodeURIComponent
  const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

  // Método 1: Tarjetas HTML con <a href="/es/drama/...">
  const aRegex = /<a[^>]+href="(\/es\/drama\/[^"?#/]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = aRegex.exec(text)) !== null) {
    const path = m[1];
    if (seen.has(path)) continue;

    const block = m[2];
    const posterMatch = block.match(/(\/img\/posters\/[a-zA-Z0-9_-]+\.webp)/i);
    const hMatch = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) || block.match(/alt="([^"]+)"/i);

    let title = hMatch ? cleanStr(hMatch[1]) : cleanStr(block.replace(/\b\d+\s*ep\.?\b/gi, "").replace(/\b[\d.,]+\s*(?:mil\s*)?vistas\b/gi, "").replace(/^\d+\s+/, ""));
    if (title && posterMatch) {
      seen.add(path);
      items.push({
        id: path,
        title,
        poster: `${BASE_URL}${posterMatch[1]}`,
        type: "series"
      });
    }
  }

  // Método 2: Datos JSON/RSC embebidos en Next.js cuando no hay tarjetas HTML directas
  if (items.length === 0) {
    const posterRegex = /(\/img\/posters\/[a-zA-Z0-9_-]+\.webp)/g;
    let pMatch;
    while ((pMatch = posterRegex.exec(text)) !== null) {
      const idx = pMatch.index;
      const windowText = text.slice(Math.max(0, idx - 400), Math.min(text.length, idx + 400));
      const slugMatch = windowText.match(/"slug"\s*:\s*"([a-z0-9-]+)"/i) || windowText.match(/\/es\/drama\/([a-z0-9-]+)/i);
      const titleMatch = windowText.match(/"title"\s*:\s*"([^"]{3,120})"/i);

      if (slugMatch && titleMatch) {
        const path = `/es/drama/${slugMatch[1]}`;
        const title = cleanStr(titleMatch[1]);
        if (!seen.has(path) && !title.startsWith("/") && !title.startsWith("http")) {
          seen.add(path);
          items.push({
            id: path,
            title,
            poster: `${BASE_URL}${pMatch[1]}`,
            type: "series"
          });
        }
      }
    }
  }

  return items;
}

export async function home() {
  try {
    const res = await kino.fetch(`${BASE_URL}/es/dramas`, { headers: HEADERS });
    if (!res.ok) return [];
    const html = await res.text();
    const items = extractDramas(html);

    if (items.length === 0) return [];
    return [{ title: "Dramas Más Vistos", items: items.slice(0, 24) }];
  } catch (e) {
    return [];
  }
}

export async function search(query) {
  try {
    const res = await kino.fetch(`${BASE_URL}/es/dramas?q=${encodeURIComponent(query)}`, { headers: HEADERS });
    if (!res.ok) return [];
    const html = await res.text();
    const items = extractDramas(html);
    const q = query.toLowerCase().trim();
    return items.filter((i) => i.title.toLowerCase().includes(q));
  } catch (e) {
    return [];
  }
}

export async function episodes(id) {
  try {
    const cleanId = id.startsWith("http") ? new URL(id).pathname : id;
    const res = await kino.fetch(`${BASE_URL}${cleanId}`, { headers: HEADERS });
    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

    const titleMatch = text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? cleanStr(titleMatch[1]) : "Drama ReelKiro";

    const epList = [];
    const seen = new Set();

    // Busca enlaces explícitos /es/drama/<slug>/cap-<num>
    const capRegex = new RegExp(`${cleanId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/cap-(\\d+)`, "gi");
    let m;
    while ((m = capRegex.exec(text)) !== null) {
      const num = parseInt(m[1], 10);
      if (!seen.has(num)) {
        seen.add(num);
        epList.push({ id: `${cleanId}/cap-${num}`, season: 1, episode: num, title: `Episodio ${num}` });
      }
    }

    // Si la página solo indica el total de episodios (ej. "47 ep." o "episodeCount":47), genera la lista completa
    if (epList.length <= 1) {
      const countMatch = text.match(/"(?:episodeCount|totalEpisodes|episodesCount)"\s*:\s*(\d+)/i) || text.match(/(\d+)\s*ep\./i);
      const total = countMatch ? parseInt(countMatch[1], 10) : 0;
      for (let i = 1; i <= total; i++) {
        if (!seen.has(i)) {
          seen.add(i);
          epList.push({ id: `${cleanId}/cap-${i}`, season: 1, episode: i, title: `Episodio ${i}` });
        }
      }
    }

    epList.sort((a, b) => a.episode - b.episode);
    return { id: cleanId, title, episodes: epList };
  } catch (e) {
    return { id: String(id), title: "Drama ReelKiro", episodes: [] };
  }
}

export async function resolve(episodeId) {
  try {
    const url = episodeId.startsWith("http") ? episodeId : `${BASE_URL}${episodeId}`;
    const res = await kino.fetch(url, { headers: { ...HEADERS, Referer: BASE_URL } });
    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

    // 1. Busca si el .m3u8 ya viene directo en el HTML/RSC
    const directM3u8 = text.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
    if (directM3u8) {
      return {
        streams: [{ url: directM3u8[1], quality: "Auto", headers: { Referer: BASE_URL } }]
      };
    }

    // 2. Consulta los IDs de /api/source/<id> detectados en el capítulo
    const sourceRegex = /\/api\/source\/([a-zA-Z0-9_-]+)/g;
    const streams = [];
    const seenSrc = new Set();
    let sMatch;

    while ((sMatch = sourceRegex.exec(text)) !== null && streams.length < 3) {
      const srcId = sMatch[1];
      if (seenSrc.has(srcId)) continue;
      seenSrc.add(srcId);

      const srcRes = await kino.fetch(`${BASE_URL}/api/source/${srcId}`, {
        headers: { ...HEADERS, Referer: url }
      });
      if (!srcRes.ok) continue;

      const srcBody = (await srcRes.text()).replace(/\\\//g, "/");
      const m3u8 = srcBody.match(/(https?:\/\/[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*)/i);
      if (m3u8) {
        streams.push({
          url: m3u8[1],
          quality: `Fuente ${streams.length + 1}`,
          headers: { Referer: BASE_URL }
        });
      }
    }

    return { streams };
  } catch (e) {
    return { streams: [] };
  }
}
