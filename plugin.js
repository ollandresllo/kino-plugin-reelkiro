/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";

export async function home() {
  try {
    const res = await kino.fetch(BASE_URL, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    });

    if (!res.ok) {
      return [];
    }

    const html = await res.text();
    const items = [];

    // Extrae enlaces de dramas desde el HTML inicial si existen en la portada
    const linkRegex = /href="(\/(?:drama|series|watch|video)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match;

    while ((match = linkRegex.exec(html)) !== null && items.length < 20) {
      const path = match[1];
      const innerHtml = match[2];
      const imgMatch = innerHtml.match(/<img[^>]+src="([^"]+)"/i);
      const titleMatch = innerHtml.match(/alt="([^"]+)"/i) || innerHtml.replace(/<[^>]+>/g, "").trim();

      const poster = imgMatch ? (imgMatch[1].startsWith("http") ? imgMatch[1] : `${BASE_URL}${imgMatch[1]}`) : "";
      const title = typeof titleMatch === "string" ? titleMatch : (titleMatch ? titleMatch[1] : "");

      if (title && poster && !items.some((i) => i.id === path)) {
        items.push({
          id: path,
          title: title.trim(),
          poster: poster,
          type: "series"
        });
      }
    }

    if (items.length === 0) {
      return [];
    }

    return [
      {
        title: "Destacados ReelKiro",
        items
      }
    ];
  } catch (e) {
    return [];
  }
}

export async function search(query) {
  return [];
}

export async function episodes(id) {
  return {
    id: String(id),
    title: "Drama ReelKiro",
    episodes: []
  };
}

export async function resolve(episodeId) {
  return {
    streams: []
  };
}
