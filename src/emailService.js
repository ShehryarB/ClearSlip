const { Resend } = require('resend');

async function sendInvoiceEmail({ to, shopName, invoiceNumber, pdfBuffer }) {
  if (!process.env.RESEND_API_KEY || !to) {
    console.log(`[Email Skipped] Missing RESEND_API_KEY or recipient for ${invoiceNumber}`);
    return { skipped: true };
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const fromEmail = process.env.FROM_EMAIL || 'invoices@resend.dev';

  const result = await resend.emails.send({
    from: `${shopName} <${fromEmail}>`,
    to: [to],
    subject: `Your Invoice ${invoiceNumber} from ${shopName}`,
    html: `<p>Hi,</p><p>Thank you for your order with <strong>${shopName}</strong>. Your official PDF tax invoice (<strong>${invoiceNumber}</strong>) is attached.</p>`,
    attachments: [
      {
        filename: `${invoiceNumber}.pdf`,
        content: pdfBuffer
      }
    ]
  });

  return result;
}

module.exports = { sendInvoiceEmail };
