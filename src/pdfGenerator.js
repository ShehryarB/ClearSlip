const PDFDocument = require('pdfkit');

function formatMoney(amount, currency = 'USD') {
  const num = Number(amount || 0);
  return `${currency} ${num.toFixed(2)}`;
}

function generateInvoicePdf(order, settings) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const accent = settings.accentColor || '#10b981';
    const currency = order.currency || 'USD';
    const invoiceNumber = order.invoice_number || `INV-${order.order_number || order.id || '1001'}`;
    const orderDate = (order.created_at || new Date().toISOString()).slice(0, 10);

    // Header
    doc.fillColor(accent).fontSize(22).font('Helvetica-Bold').text(settings.businessName || 'ClearSlip Invoice', 50, 50);
    doc.fillColor('#475569').fontSize(9).font('Helvetica');
    let leftY = 78;
    if (settings.taxId) {
      doc.text(`Tax ID / VAT: ${settings.taxId}`, 50, leftY);
      leftY += 14;
    }
    if (settings.address) {
      doc.text(settings.address, 50, leftY, { width: 250 });
    }

    doc.fillColor('#0f172a').fontSize(20).font('Helvetica-Bold').text('TAX INVOICE', 350, 50, { align: 'right' });
    doc.fillColor('#475569').fontSize(10).font('Helvetica')
      .text(`Invoice #: ${invoiceNumber}`, 350, 78, { align: 'right' })
      .text(`Date: ${orderDate}`, 350, 93, { align: 'right' })
      .text(`Status: ${(order.financial_status || 'paid').toUpperCase()}`, 350, 108, { align: 'right' });

    doc.moveTo(50, 138).lineTo(545, 138).strokeColor('#e2e8f0').stroke();

    // Bill To
    const customer = order.billing_address || order.shipping_address || {};
    const customerName = customer.name || `${order.customer?.first_name || ''} ${order.customer?.last_name || ''}`.trim() || 'Valued Customer';
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text('BILL TO:', 50, 154);
    doc.fillColor('#334155').font('Helvetica').fontSize(10);
    let billY = 170;
    doc.text(customerName, 50, billY); billY += 14;
    if (customer.address1) { doc.text(customer.address1, 50, billY, { width: 260 }); billY += 14; }
    const cityLine = [customer.city, customer.province_code, customer.zip].filter(Boolean).join(', ');
    if (cityLine) { doc.text(cityLine, 50, billY); billY += 14; }
    if (customer.country) { doc.text(customer.country, 50, billY); billY += 14; }
    if (order.email) { doc.text(order.email, 50, billY); }

    // Table Header
    let y = 262;
    doc.rect(50, y, 495, 24).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9)
      .text('ITEM / SERVICE', 60, y + 7)
      .text('QTY', 330, y + 7, { width: 40, align: 'right' })
      .text('PRICE', 385, y + 7, { width: 70, align: 'right' })
      .text('TOTAL', 465, y + 7, { width: 70, align: 'right' });

    y += 32;
    doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');

    const lineItems = order.line_items || [];
    for (const item of lineItems) {
      const qty = Number(item.quantity || 1);
      const unitPrice = Number(item.price || 0);
      const lineTotal = qty * unitPrice;

      if (y > 690) {
        doc.addPage();
        y = 50;
      }

      doc.text(item.title || 'Item', 60, y, { width: 260 });
      doc.text(String(qty), 330, y, { width: 40, align: 'right' });
      doc.text(formatMoney(unitPrice, currency), 385, y, { width: 70, align: 'right' });
      doc.text(formatMoney(lineTotal, currency), 465, y, { width: 70, align: 'right' });
      y += 22;
      doc.moveTo(50, y - 5).lineTo(545, y - 5).strokeColor('#f1f5f9').stroke();
    }

    // Totals
    y += 15;
    const subtotal = order.subtotal_price || 0;
    const tax = order.total_tax || 0;
    const shipping = order.total_shipping_price_set?.shop_money?.amount || 0;
    const total = order.total_price || 0;

    doc.fontSize(10).fillColor('#475569')
      .text('Subtotal:', 360, y, { width: 95, align: 'right' })
      .text(formatMoney(subtotal, currency), 465, y, { width: 70, align: 'right' });
    y += 18;

    doc.text('Shipping:', 360, y, { width: 95, align: 'right' })
      .text(formatMoney(shipping, currency), 465, y, { width: 70, align: 'right' });
    y += 18;

    doc.text('Tax:', 360, y, { width: 95, align: 'right' })
      .text(formatMoney(tax, currency), 465, y, { width: 70, align: 'right' });
    y += 22;

    doc.moveTo(360, y - 6).lineTo(545, y - 6).strokeColor('#cbd5e1').stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f172a')
      .text('Total:', 360, y, { width: 95, align: 'right' })
      .text(formatMoney(total, currency), 465, y, { width: 70, align: 'right' });

    // Footer
    const footerParts = [];
    if (settings.footerNote) footerParts.push(settings.footerNote);
    if (!settings.hideWatermark) footerParts.push('Generated with ClearSlip');
    if (footerParts.length > 0) {
      doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text(footerParts.join('  |  '), 50, 760, { width: 495, align: 'center' });
    }

    doc.end();
  });
}

module.exports = { generateInvoicePdf };
