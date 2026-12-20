/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";

function cleanText(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getPath(input) {
  const s = String(input || "");
  if (s.indexOf("http") === 0) {
    const idx = s.indexOf("/es/");
    return idx !== -1 ? s.slice(idx) : s;
  }
  return s;
}

// Elimina bloques <script> y <style> de forma lineal para no saturar la RAM en Android
function stripHeavyTags(html) {
  let out = html;
  const tags = ["script", "style", "svg"];
  for (let t = 0; t < tags.length; t++) {
    const tag = tags[t];
    const openTag = "<" + tag;
    const closeTag = "</" + tag + ">";
    let start = out.indexOf(openTag);
    while (start !== -1) {
      const end = out.indexOf(closeTag, start);
      if (end === -1) break;
      out = out.slice(0, start) + out.slice(end + closeTag.length);
      start = out.indexOf(openTag, start);
    }
  }
  return out;
}

function parseDramasFast(rawHtml) {
  const html = stripHeavyTags(rawHtml);
  const parts = html.split(/<a\b/i);
  const items = [];
  const seen = {};

  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const endA = chunk.indexOf("</a>");
    if (endA === -1) continue;

    const aContent = chunk.slice(0, endA);
    const hrefMatch = aContent.match(/href="(\/es\/drama\/[^"?#/]+)"/i);
    if (!hrefMatch) continue;

    const path = hrefMatch[1];
    if (seen[path]) continue;

    const posterMatch = aContent.match(/\/img\/posters\/([a-zA-Z0-9_-]+)-(?:240|480)\.webp/i);
    if (!posterMatch) continue;

    const spanMatch = aContent.match(/<span[^>]*line-clamp[^>]*>([\s\S]*?)<\/span>/i);
    const hMatch = aContent.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);

    let title = "";
    if (spanMatch) {
      title = cleanText(spanMatch[1]);
    } else if (hMatch) {
      title = cleanText(hMatch[1]);
    } else {
      title = cleanText(
        aContent
          .slice(aContent.indexOf(">") + 1)
          .replace(/<span[^>]*sr-only[^>]*>[\s\S]*?<\/span>/gi, "")
          .replace(/\b\d+\s*vistas\b/gi, "")
          .replace(/\b\d+\s*ep\.?\b/gi, "")
          .replace(/\b(?:Nuevo|Subió \d+|Bajó \d+)\b/gi, "")
          .replace(/^\d+\s+/, "")
      );
    }

    if (title && title.length > 1) {
      seen[path] = true;
      items.push({
        id: path,
        ref: path,
        title: title,
        kind: "series",
        poster: BASE_URL + "/img/posters/" + posterMatch[1] + "-480.webp"
      });
    }
  }

  return items;
}

export async function home() {
  try {
    const res = await kino.fetch(BASE_URL + "/es");
    if (!res.ok) return [];

    const html = await res.text();
    const items = parseDramasFast(html);
    if (items.length === 0) return [];

    const rows = [
      {
        id: "mas-vistos",
        title: "Lo más visto",
        items: items.slice(0, 10)
      }
    ];

    if (items.length > 10) {
      rows.push({
        id: "recien-agregados",
        title: "Recién agregados",
        items: items.slice(10)
      });
    }

    return rows;
  } catch (e) {
    return [];
  }
}

export async function search(query) {
  try {
    const res = await kino.fetch(BASE_URL + "/es/buscar?q=" + encodeURIComponent(query));
    if (!res.ok) return [];
    const html = await res.text();
    return parseDramasFast(html);
  } catch (e) {
    return [];
  }
}

export async function episodes(id) {
  try {
    const cleanId = getPath(id);
    const res = await kino.fetch(BASE_URL + cleanId);
    if (!res.ok) return [];

    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");
    const epList = [];
    const seen = {};

    const escapedId = cleanId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const capRegex = new RegExp(escapedId + "/cap-(\\d+)", "gi");
    let m;
    while ((m = capRegex.exec(text)) !== null) {
      const num = parseInt(m[1], 10);
      if (!seen[num]) {
        seen[num] = true;
        epList.push({
          id: cleanId + "/cap-" + num,
          ref: cleanId + "/cap-" + num,
          season: 1,
          episode: num,
          title: "Episodio " + num
        });
      }
    }

    if (epList.length <= 1) {
      const countMatch =
        text.match(/"(?:episodeCount|totalEpisodes|episodesCount)"\s*:\s*(\d+)/i) ||
        text.match(/(\d+)\s*episodios/i) ||
        text.match(/(\d+)\s*ep\./i);
      const total = countMatch ? parseInt(countMatch[1], 10) : 0;
      for (let i = 1; i <= total; i++) {
        if (!seen[i]) {
          seen[i] = true;
          epList.push({
            id: cleanId + "/cap-" + i,
            ref: cleanId + "/cap-" + i,
            season: 1,
            episode: i,
            title: "Episodio " + i
          });
        }
      }
    }

    epList.sort(function (a, b) {
      return a.episode - b.episode;
    });

    return epList;
  } catch (e) {
    return [];
  }
}

export async function resolve(episodeId) {
  try {
    const path = getPath(episodeId);
    const url = path.indexOf("http") === 0 ? path : BASE_URL + path;
    const res = await kino.fetch(url, { headers: { Referer: BASE_URL } });
    if (!res.ok) return { streams: [] };

    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

    // 1. Si el video .m3u8 viene directo, lo entrega sin pasar por scripts de anuncios
    const directM3u8 = text.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
    if (directM3u8) {
      return {
        streams: [{ url: directM3u8[1], quality: "HD Sin Anuncios", headers: { Referer: BASE_URL } }]
      };
    }

    // 2. Consulta directa a /api/source/<id> saltando la interfaz web y sus anuncios
    const sourceRegex = /\/api\/source\/([a-zA-Z0-9_-]+)/g;
    const streams = [];
    const seenSrc = {};
    let sMatch;

    while ((sMatch = sourceRegex.exec(text)) !== null && streams.length < 3) {
      const srcId = sMatch[1];
      if (seenSrc[srcId]) continue;
      seenSrc[srcId] = true;

      const srcRes = await kino.fetch(BASE_URL + "/api/source/" + srcId, {
        headers: { Referer: url }
      });
      if (!srcRes.ok) continue;

      const srcBody = (await srcRes.text()).replace(/\\\//g, "/");
      const m3u8 = srcBody.match(/(https?:\/\/[^"'\s]+\.(?:m3u8|mp4)[^"'\s]*)/i);
      if (m3u8) {
        streams.push({
          url: m3u8[1],
          quality: "Servidor " + (streams.length + 1),
          headers: { Referer: BASE_URL }
        });
      }
    }

    return { streams: streams };
  } catch (e) {
    return { streams: [] };
  }
}
