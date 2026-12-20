/// <reference path="./kino.d.ts" />

const BASE_URL = "https://reelkiro.com/es";

export async function home() {
  const res = await kino.fetch(`${BASE_URL}/api/home`);
  const data = await res.json();

  return [
    {
      title: "Tendencias",
      items: (data.items || []).map((item) => ({
        id: String(item.id),
        title: item.title,
        poster: item.coverUrl,
        type: "series"
      }))
    }
  ];
}

export async function search(query) {
  const res = await kino.fetch(`${BASE_URL}/api/search?q=${encodeURIComponent(query)}`);
  const data = await res.json();

  return (data.results || []).map((item) => ({
    id: String(item.id),
    title: item.title,
    poster: item.coverUrl,
    type: "series"
  }));
}

export async function detail(id) {
  const res = await kino.fetch(`${BASE_URL}/api/drama/${encodeURIComponent(id)}`);
  const data = await res.json();

  return {
    id: String(data.id),
    title: data.title,
    description: data.synopsis,
    poster: data.coverUrl,
    episodes: (data.episodes || []).map((ep) => ({
      id: `${data.id}:${ep.number}`,
      season: 1,
      episode: ep.number,
      title: ep.title || `Episodio ${ep.number}`
    }))
  };
}

export async function resolve(episodeId) {
  const [dramaId, epNum] = episodeId.split(":");
  const res = await kino.fetch(`${BASE_URL}/api/play/${dramaId}/${epNum}`);
  const data = await res.json();

  return {
    streams: [
      {
        url: data.streamUrl,
        quality: "1080p",
        headers: {
          Referer: BASE_URL
        }
      }
    ]
  };
}
