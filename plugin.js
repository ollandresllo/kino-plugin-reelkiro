/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com";

function cleanStr(str) {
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

function getPath(idOrUrl) {
  const s = String(idOrUrl || "");
  if (s.indexOf("http") === 0) {
    const idx = s.indexOf("/es/");
    return idx !== -1 ? s.slice(idx) : s;
  }
  return s;
}

function parseCards(html) {
  const items = [];
  const seen = {};

  const aRegex = /<a\b[^>]*href="(\/es\/drama\/[^"?#/]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = aRegex.exec(html)) !== null) {
    const path = match[1];
    if (seen[path]) continue;

    const block = match[2];
    const posterMatch = block.match(/\/img\/posters\/([a-zA-Z0-9_-]+)-(?:240|480)\.webp/i);
    if (!posterMatch) continue;

    const spanTitle = block.match(/<span[^>]*line-clamp[^>]*>([\s\S]*?)<\/span>/i);
    const headingTitle = block.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);

    let title = "";
    if (spanTitle) {
      title = cleanStr(spanTitle[1]);
    } else if (headingTitle) {
      title = cleanStr(headingTitle[1]);
    } else {
      title = cleanStr(
        block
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
        title: title,
        poster: BASE_URL + "/img/posters/" + posterMatch[1] + "-480.webp",
        type: "series"
      });
    }
  }

  return items;
}

export async function home() {
  try {
    const res = await kino.fetch(BASE_URL + "/es");
    const html = await res.text();
    const items = parseCards(html);

    if (items.length === 0) {
      return [
        {
          title: "DEBUG (" + res.status + " / " + html.length + " bytes)",
          items: [
            {
              id: "/es/drama/las-clases-de-autodefensa-del-suegro",
              title: "Prueba directa (Toca aquí)",
              poster: "https://reelkiro.com",
              type: "series"
            }
          ]
        }
      ];
    }

    const sections = [
      {
        title: "Lo más visto",
        items: items.slice(0, 10)
      }
    ];

    if (items.length > 10) {
      sections.push({
        title: "Recién agregados",
        items: items.slice(10)
      });
    }

    return sections;
  } catch (e) {
    return [
      {
        title: "ERROR: " + String(e && e.message ? e.message : e),
        items: [
          {
            id: "/es/drama/las-clases-de-autodefensa-del-suegro",
            title: "Prueba directa",
            poster: "https://reelkiro.com",
            type: "series"
          }
        ]
      }
    ];
  }
}

export async function search(query) {
  try {
    const res = await kino.fetch(BASE_URL + "/es/buscar?q=" + encodeURIComponent(query));
    if (!res.ok) return [];
    const html = await res.text();
    return parseCards(html);
  } catch (e) {
    return [];
  }
}

export async function episodes(id) {
  try {
    const cleanId = getPath(id);
    const res = await kino.fetch(BASE_URL + cleanId);
    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

    const titleMatch = text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? cleanStr(titleMatch[1]) : "Drama ReelKiro";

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
    return { id: cleanId, title: title, episodes: epList };
  } catch (e) {
    return { id: String(id), title: "Drama ReelKiro", episodes: [] };
  }
}

export async function resolve(episodeId) {
  try {
    const path = getPath(episodeId);
    const url = path.indexOf("http") === 0 ? path : BASE_URL + path;
    const res = await kino.fetch(url, { headers: { Referer: BASE_URL } });
    const html = await res.text();
    const text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");

    const directM3u8 = text.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
    if (directM3u8) {
      return {
        streams: [{ url: directM3u8[1], quality: "Auto", headers: { Referer: BASE_URL } }]
      };
    }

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
          quality: "Fuente " + (streams.length + 1),
          headers: { Referer: BASE_URL }
        });
      }
    }

    return { streams: streams };
  } catch (e) {
    return { streams: [] };
  }
}
