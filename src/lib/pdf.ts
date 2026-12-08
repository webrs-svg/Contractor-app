import { jsPDF } from 'jspdf';
import { DocumentData } from '../types';
import { formatDisplayDate } from './documents';

/**
 * Builds the PDF document layout on an A4 page.
 */
function buildPdfDocument(doc: DocumentData): jsPDF {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const isReceipt = doc.type === 'receipt';
  const docTitle = isReceipt ? 'RECEIPT' : 'INVOICE';
  const displayIssueDate = formatDisplayDate(doc.issueDate);
  const displayDueDate = doc.dueDate ? formatDisplayDate(doc.dueDate) : '';
  const seller = doc.seller || ({} as any);

  // 1. Seller Information (Header Left)
  let y = 22;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 23, 42); // slate-900
  pdf.text(seller.tradingName || 'Window Cleaning', 20, y);

  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139); // slate-500
  if (seller.abn) {
    pdf.text(`ABN: ${seller.abn}`, 20, y);
  }

  if (seller.address) {
    y += 4.5;
    pdf.text(seller.address, 20, y);
  }
  if (seller.phone) {
    y += 4.5;
    pdf.text(`Phone: ${seller.phone}`, 20, y);
  }
  if (seller.senderEmail) {
    y += 4.5;
    pdf.text(`Email: ${seller.senderEmail}`, 20, y);
  }

  // 2. Document Title & Metadata (Header Right)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(22);
  pdf.setTextColor(15, 23, 42);
  pdf.text(docTitle, 190, 22, { align: 'right' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105); // slate-600
  pdf.text(doc.number, 190, 29, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Date: ${displayIssueDate}`, 190, 35, { align: 'right' });

  if (!isReceipt && displayDueDate) {
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(`Due Date: ${displayDueDate}`, 190, 41, { align: 'right' });
  }

  // Separator rule
  y = Math.max(y + 8, 48);
  pdf.setDrawColor(226, 232, 240); // slate-200
  pdf.setLineWidth(0.4);
  pdf.line(20, y, 190, y);
  y += 8;

  // 3. Customer Information
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  pdf.text(isReceipt ? 'RECEIPT TO' : 'BILL TO', 20, y);

  y += 5.5;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(doc.customer.name, 20, y);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);

  if (doc.customer.address) {
    y += 4.5;
    pdf.text(doc.customer.address, 20, y);
  }
  if (doc.customer.email.length > 0) {
    y += 4.5;
    pdf.text(doc.customer.email.join(', '), 20, y);
  }

  y += 9;

  // 4. Line Items Table
  // Table Header bar
  pdf.setFillColor(241, 245, 249); // slate-100
  pdf.rect(20, y, 170, 8, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Description', 24, y + 5.5);
  pdf.text('Amount', 186, y + 5.5, { align: 'right' });

  y += 8;

  // Table rows
  for (const line of doc.lines) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59); // slate-800

    const wrapped = pdf.splitTextToSize(line.description, 130);
    pdf.text(wrapped, 24, y + 6);
    pdf.text(`$${line.amount.toFixed(2)}`, 186, y + 6, { align: 'right' });

    const lineCount = Array.isArray(wrapped) ? wrapped.length : 1;
    y += Math.max(9, lineCount * 5 + 4);
  }

  // Divider above total
  pdf.setDrawColor(203, 213, 225); // slate-300
  pdf.setLineWidth(0.4);
  pdf.line(20, y, 190, y);
  y += 7;

  // Total Line: "Total AUD $XX.XX"
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`Total AUD $${doc.total.toFixed(2)}`, 186, y, { align: 'right' });

  y += 12;

  // 5. Receipt: prominent "PAID" box/badge showing payment method
  if (isReceipt) {
    const paymentMethodLabel =
      doc.paymentMethod === 'cash'
        ? 'Cash'
        : doc.paymentMethod === 'prepaid'
        ? 'Prepaid'
        : doc.paymentMethod.toUpperCase();

    pdf.setFillColor(236, 253, 245); // emerald-50
    pdf.setDrawColor(16, 185, 129); // emerald-500
    pdf.setLineWidth(0.5);
    pdf.roundedRect(20, y, 170, 16, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(4, 120, 87); // emerald-700
    pdf.text(`PAID - ${paymentMethodLabel}`, 105, y + 10.5, { align: 'center' });

    y += 24;
  } else {
    // 6. Invoice: Payment details section with Bank, BSB, Account No, Account Name, Reference, Due Date
    const boxHeight = doc.accountCycle ? 42 : 36;
    pdf.setFillColor(248, 250, 252); // slate-50
    pdf.setDrawColor(226, 232, 240); // slate-200
    pdf.setLineWidth(0.4);
    pdf.roundedRect(20, y, 170, boxHeight, 2, 2, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Payment Details / How to Pay', 25, y + 7);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(71, 85, 105);

    let py = y + 13;
    if (seller.bankName) {
      pdf.text(`Bank: ${seller.bankName}`, 25, py);
      py += 5;
    }

    if (seller.bsb) {
      pdf.text(`BSB: ${seller.bsb}`, 25, py);
    }
    if (seller.accountNumber) {
      pdf.text(`Account No: ${seller.accountNumber}`, 90, py);
    }
    if (seller.bsb || seller.accountNumber) {
      py += 5;
    }

    if (seller.accountName) {
      pdf.text(`Account Name: ${seller.accountName}`, 25, py);
      py += 5;
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(`Reference: ${doc.number}`, 25, py);
    if (displayDueDate) {
      pdf.text(`Due Date: ${displayDueDate}`, 90, py);
    }

    if (doc.accountCycle) {
      py += 5;
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(`Account billing cycle: ${doc.accountCycle}`, 25, py);
    }

    y += boxHeight + 10;
  }

  // 7. Footer
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184); // slate-400
  pdf.text('Thank you for your business!', 105, 280, { align: 'center' });

  return pdf;
}

/**
 * Generates an A4 PDF for the document and returns a base64 encoded string without data URI prefix.
 */
export async function renderPdfBase64(doc: DocumentData): Promise<string> {
  const pdf = buildPdfDocument(doc);
  const dataUri = pdf.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.substring(commaIdx + 1) : dataUri;
}

/**
 * Generates an A4 PDF as a Blob for browser preview or download.
 */
export async function renderPdfBlob(doc: DocumentData): Promise<Blob> {
  const pdf = buildPdfDocument(doc);
  return pdf.output('blob');
}
