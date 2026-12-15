import html from './html'

// The home page. A browser opening "/" is rewritten here (next.config.js), so
// the page is sent from the server's own code: it works on any host, whether or
// not the host keeps public/ beside the server. html.ts is public/home/index.html
// as a string, written by .superpowers/website-v4/ship.mjs; edit the site there.
// The page's pictures, films and code stay in public/home and come from the CDN.
export function GET() {
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
    },
  })
}
