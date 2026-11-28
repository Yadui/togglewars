import { createServer } from 'node:http';
import { homepageBanner } from './banner.js';
import { checkoutButtonLabel } from './button.js';
import { checkout } from './checkout.js';
import { invoiceFormats } from './invoices.js';
import { inMaintenance } from './ops.js';
import { recommendations } from './recommendations.js';
import { searchConfig } from './search.js';
import { theme } from './theme.js';

const port = Number(process.env.PORT ?? 3000);

createServer(async (req, res) => {
  const user = new URL(req.url ?? '/', 'http://x').searchParams.get('user') ?? 'guest';
  if (await inMaintenance()) {
    res.writeHead(503).end('Back soon.');
    return;
  }
  const body = {
    theme: await theme(),
    banner: await homepageBanner(),
    search: await searchConfig(),
    recommendations: await recommendations('mug'),
    checkoutButton: await checkoutButtonLabel(user),
    checkout: await checkout({ items: [{ sku: 'mug', price: 12, qty: 3 }] }, user),
    invoices: await invoiceFormats('A-1001'),
  };
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body, null, 2));
}).listen(port, () => console.log(`acme-shop on http://localhost:${port}`));
