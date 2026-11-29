// Como se ve un aviso. Lo usan el proceso de segundo plano (app cerrada) y la pagina (app abierta pero sin foco),
// para que sea identico en los dos casos.
export const tituloAviso = d => d?.titulo || 'Aló Seguro';

export const opcionesAviso = d => ({
  body: d?.cuerpo || '',
  ...(d?.tag ? { tag: d.tag } : {}),            // el mismo pedido no suena dos veces
  icon: '/icon-192.png',
  badge: '/icon-192.png',
  lang: 'es',
  vibrate: [200, 100, 200, 100, 200],
  requireInteraction: true,                      // se queda hasta que la persona lo toque
  data: { url: d?.url || '/' },
});
