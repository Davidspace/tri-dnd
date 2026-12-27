// Cliente HTTP mínimo para la API de TriDnD.
// Lanza Error con el mensaje del servidor cuando la respuesta no es 2xx.
export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // `data` deja leer lo que acompaña al error (p. ej. qué hay que confirmar).
    throw Object.assign(new Error(data.error || `Error ${res.status}`), { status: res.status, data });
  }
  return data;
}
