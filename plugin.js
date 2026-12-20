export async function home() {
  try {
    const res = await kino.fetch(`${BASE_URL}/es`, { headers: HEADERS });
    const html = await res.text();
    const items = parseCards(html);

    if (items.length === 0) {
      // Muestra en la app qué respondió realmente el servidor
      const snippet = html.slice(0, 120).replace(/\s+/g, " ");
      return [
        {
          title: `DEBUG: HTTP ${res.status} | Bytes: ${html.length} | ${snippet}`,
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

    return [{ title: "Lo más visto", items }];
  } catch (e) {
    return [
      {
        title: `ERROR: ${String(e.message || e)}`,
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
