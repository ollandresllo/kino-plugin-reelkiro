/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";

function decodeHtml(str) {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\\u0026/g, "&")
    .trim();
}

function parseDramas(rawText) {
  const items = [];
  const seen = new Set();

  // Normaliza escapes de Next.js RSC y URLs codificadas de /_next/image
  const text = decodeURIComponent(rawText.replace(/\\"/g, '"').replace(/\\\//g, "/"));

  // Busca bloques donde aparezca un enlace (/es/...) junto con un póster (/img/posters/...webp)
  const linkBlockRegex = /<a[^>]+href="(\/es\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = linkBlockRegex.exec(text)) !== null) {
    const path = match[1];
    const block = match[2];

    const posterMatch = block.match(/(\/img\/posters\/[a-zA-Z0-9_-]+\.webp)/i);
    if (!posterMatch) continue;

    // Ignora enlaces de categorías sueltas si hay muchos repetidos
    if (seen.has(path)) continue;

    // Busca el título en encabezados (h2, h3), atributo alt o texto limpio dentro de la tarjeta
    const titleMatch =
      block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i) ||
      block.match(/alt="([^"]+)"/i);

    let title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "") : "";
    if (!title) {
      title = block
        .replace(/<[^>]+>/g, " ")
        .replace(/\b\d+\s*ep\.?\b/gi, "")
        .replace(/\b[\d.,]+\s*(?:mil\s*)?vistas\b/gi, "")
        .replace(/^\s*\d+\s+/, "");
    }

    title = decodeHtml(title.replace(/\s+/g, " "));
    if (!title || title.length < 2) continue;

    seen.add(path);
    items.push({
      id: path,
      title,
      poster: `${BASE_URL}${posterMatch[1]}`,
      type: "series"
    });
  }

  // Respaldo: si Next.js envió los datos solo en formato JSON/RSC sin etiquetas <a>
  if (items.length === 0) {
    const rscRegex = /"([a-zA-Z0-9-]+)"[^}]{0,250}?"([^"]{3,120})"[^}]{0,250}?"(\/img\/posters\/[a-zA-Z0-9_-]+\.webp)"/g;
    let rMatch;

    while ((rMatch = rscRegex.exec(text)) !== null) {
      const slug = rMatch[1];
      const title = decodeHtml(rMatch[2]);
      const posterPath = rMatch[3];
      const path = `/es/drama/${slug}`;

      if (!seen.has(path) && !title.startsWith("/") && !title.startsWith("http")) {
        seen.add(path);
        items.push({
          id: path,
          title,
          poster: `${BASE_URL}${posterPath}`,
          type: "series"
        });
      }
    }
  }

  return items;
}

export async function home() {
  try {
    const res = await kino.fetch(`${BASE_URL}/es/dramas`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "es-419,es;q=0.9"
      }
    });

    if (!res.ok) return [];

    const html = await res.text();
    const items = parseDramas(html);

    if (items.length === 0) return [];

    return [
      {
        title: "Dramas Populares",
        items: items.slice(0, 24)
      }
    ];
  } catch (e) {
    return [];
  }
}

export async function search(query) {
  try {
    const res = await kino.fetch(`${BASE_URL}/es/dramas?q=${encodeURIComponent(query)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "es-419,es;q=0.9"
      }
    });

    if (!res.ok) return [];
    const html = await res.text();
    const all = parseDramas(html);
    const q = query.toLowerCase().trim();

    return all.filter((item) => item.title.toLowerCase().includes(q));
  } catch (e) {
    return [];
  }
}

export async function episodes(id) {
  try {
    const url = id.startsWith("http") ? id : `${BASE_URL}${id}`;
    const res = await kino.fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
      }
    });

    const html = await res.text();
    const titleMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? decodeHtml(titleMatch[1].replace(/<[^>]+>/g, "")) : "Drama ReelKiro";

    const epList = [];
    const epRegex = /href="(\/es\/[^"]+\/(?:ep|episode|capitulo)?-?(\d+))"/gi;
    const seenEp = new Set();
    let match;

    while ((match = epRegex.exec(html)) !== null) {
      const epPath = match[1];
      const epNum = parseInt(match[2], 10);
      if (!seenEp.has(epNum)) {
        seenEp.add(epNum);
        epList.push({
          id: epPath,
          season: 1,
          episode: epNum,
          title: `Episodio ${epNum}`
        });
      }
    }

    epList.sort((a, b) => a.episode - b.episode);

    return {
      id: String(id),
      title,
      episodes: epList
    };
  } catch (e) {
    return {
      id: String(id),
      title: "Drama ReelKiro",
      episodes: []
    };
  }
}

export async function resolve(episodeId) {
  try {
    const url = episodeId.startsWith("http") ? episodeId : `${BASE_URL}${episodeId}`;
    const res = await kino.fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Referer: BASE_URL
      }
    });

    const html = await res.text();
    const cleanText = html.replace(/\\"/g, '"').replace(/\\\//g, "/");
    const streamMatch = cleanText.match(/(https?:\/\/[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*)/i);

    if (!streamMatch) return { streams: [] };

    return {
      streams: [
        {
          url: streamMatch[1],
          quality: "1080p",
          headers: {
            Referer: BASE_URL
          }
        }
      ]
    };
  } catch (e) {
    return { streams: [] };
  }
}
