/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";

function normalizePoster(src) {
  if (!src) return "";
  if (src.startsWith("http")) return src;
  return `${BASE_URL}${src.startsWith("/") ? "" : "/"}${src}`;
}

function parseDramasFromHtml(html) {
  const items = [];
  const seen = new Set();

  // 1. Extrae enlaces directos del catálogo (/es/drama/slug-o-id)
  const cardRegex = /<a[^>]+href="(\/es\/drama\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = cardRegex.exec(html)) !== null) {
    const path = match[1];
    if (seen.has(path)) continue;

    const block = match[2];
    const imgMatch = block.match(/<img[^>]+(?:src|data-src)="([^"]+)"/i);
    const headingMatch = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const altMatch = block.match(/alt="([^"]+)"/i);

    const rawTitle = headingMatch
      ? headingMatch[1].replace(/<[^>]+>/g, "")
      : altMatch
      ? altMatch[1]
      : "";
    const title = rawTitle.replace(/\s+/g, " ").trim();
    const poster = imgMatch ? normalizePoster(imgMatch[1]) : "";

    if (title && poster) {
      seen.add(path);
      items.push({
        id: path,
        title,
        poster,
        type: "series"
      });
    }
  }

  // 2. Respaldo: extrae objetos JSON serializados de Next.js si el HTML no trajo tarjetas completas
  if (items.length === 0) {
    const cleanText = html.replace(/\\"/g, '"');
    const jsonRegex = /"slug"\s*:\s*"([^"]+)"[^}]*?"title"\s*:\s*"([^"]+)"[^}]*?"poster(?:Url)?"\s*:\s*"([^"]+)"/gi;
    let jMatch;

    while ((jMatch = jsonRegex.exec(cleanText)) !== null) {
      const path = `/es/drama/${jMatch[1]}`;
      if (seen.has(path)) continue;

      const title = jMatch[2].trim();
      const poster = normalizePoster(jMatch[3]);

      if (title && poster) {
        seen.add(path);
        items.push({
          id: path,
          title,
          poster,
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
        "Accept-Language": "es-419,es;q=0.9"
      }
    });

    if (!res.ok) return [];

    const html = await res.text();
    const items = parseDramasFromHtml(html);

    if (items.length === 0) return [];

    return [
      {
        title: "Dramas Más Vistos",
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
    const all = parseDramasFromHtml(html);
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
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").trim() : "Drama ReelKiro";

    const epList = [];
    const epRegex = /href="(\/es\/(?:drama|watch)\/[^"]+\/(?:ep|episode|capitulo)?-?(\d+))"/gi;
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

    if (!streamMatch) {
      return { streams: [] };
    }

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
