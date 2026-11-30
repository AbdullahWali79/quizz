import app from '../Quiz/server.js';

export default function handler(req, res) {
  let url = req.url || '/';
  const original = req.headers['x-forwarded-uri'] || req.headers['x-matched-path'] || '';
  
  if (original && original.startsWith('/api')) {
    url = original;
  } else if (url.includes('[...all]') || url.startsWith('/api/[...all]')) {
    try {
      const parsed = new URL(url, 'http://localhost');
      const allParam = req.query?.all || req.query?.['...all'] || req.query?.[0] || parsed.searchParams.get('all');
      if (allParam) {
        const restParams = new URLSearchParams(parsed.search);
        restParams.delete('all');
        restParams.delete('...all');
        const restQuery = restParams.toString();
        const pathPart = Array.isArray(allParam) ? allParam.join('/') : allParam;
        url = '/api/' + pathPart.replace(/^\/+/, '') + (restQuery ? `?${restQuery}` : '');
      }
    } catch {}
  }

  const [pathOnly, query] = url.split('?');
  let cleanPath = pathOnly;
  if (cleanPath !== '/' && !cleanPath.startsWith('/api') && !cleanPath.startsWith('/assets') && !cleanPath.includes('.')) {
    cleanPath = '/api' + (cleanPath.startsWith('/') ? cleanPath : '/' + cleanPath);
  }

  req.url = query ? `${cleanPath}?${query}` : cleanPath;
  return app(req, res);
}
