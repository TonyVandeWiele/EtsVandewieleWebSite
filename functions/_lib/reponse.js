export const json = (donnees, status = 200, entetes = {}) =>
  new Response(JSON.stringify(donnees), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...entetes
    }
  });
