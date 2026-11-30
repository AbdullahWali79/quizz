import app from '../Quiz/server.js';

export default function handler(req, res) {
  let url = req.url || '/';
  const original = req.headers['x-matched-path'] || req.headers['x-forwarded-uri'] || '';
  if (original && original.startsWith('/api')) {
    url = original;
  } else if (url.includes('[...all]')) {
    const param = req.query?.['...all'] || req.query?.[0];
    if (param) {
      url = '/api/' + (Array.isArray(param) ? param.join('/') : param);
    }
  }

  const [pathOnly, query] = url.split('?');
  let cleanPath = pathOnly;
  if (cleanPath !== '/' && !cleanPath.startsWith('/api') && !cleanPath.startsWith('/assets') && !cleanPath.includes('.')) {
    cleanPath = '/api' + (cleanPath.startsWith('/') ? cleanPath : '/' + cleanPath);
  }

  req.url = query ? `${cleanPath}?${query}` : cleanPath;
  return app(req, res);
}
