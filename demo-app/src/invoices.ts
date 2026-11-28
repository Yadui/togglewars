import { getFlags } from './flags.js';

export async function invoiceFormats(orderId: string): Promise<string[]> {
  const flags = await getFlags();
  const formats = [`/invoices/${orderId}.html`];
  if (flags.isFeatureEnabled('legacy_pdf_invoices')) {
    // Old wkhtmltopdf renderer, kept around "just in case".
    formats.push(`/invoices/${orderId}.pdf`);
  }
  return formats;
}
