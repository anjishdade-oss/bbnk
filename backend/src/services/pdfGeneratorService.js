// ============================================================================
// CENTRAL RESERVE — PDF DOCUMENT GENERATOR SERVICE
// ============================================================================

const PDFDocument = require('pdfkit');
const dayjs = require('dayjs');
const { BRAND } = require('../config/constants');
const { formatMinorToUSD } = require('./accountingEngine');

function drawInstitutionalFrameAndWatermark(doc, documentTitle, documentNumber) {
  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;

  doc.save();
  // Header
  doc.rect(0, 0, pageWidth, 84).fill('#0a1628');
  doc
    .fillColor('#cbd5e1')
    .font('Helvetica-Bold')
    .fontSize(9)
    .text('FEDERAL RESERVE BANK OF NEW YORK', 40, 28);
  doc
    .fillColor('#ffffff')
    .font('Helvetica-Bold')
    .fontSize(18)
    .text(String(documentTitle || 'Document').toUpperCase(), 40, 46);

  doc
    .fillColor('#cbd5e1')
    .font('Helvetica')
    .fontSize(8)
    .text(`DOC REF: ${documentNumber}`, pageWidth - 240, 32, { width: 200, align: 'right' })
    .text(`ISSUED: ${dayjs().format('YYYY-MM-DD HH:mm:ss')} UTC`, pageWidth - 240, 46, {
      width: 200,
      align: 'right',
    })
    .text('Federal Reserve Bank of New York', pageWidth - 240, 60, { width: 200, align: 'right' });

  // Footer
  doc
    .strokeColor('#dbe3ee')
    .lineWidth(1)
    .moveTo(40, pageHeight - 40)
    .lineTo(pageWidth - 40, pageHeight - 40)
    .stroke();
  doc
    .fillColor('#64748b')
    .font('Helvetica')
    .fontSize(7.5)
    .text('Federal Reserve Bank of New York', 40, pageHeight - 30, {
      width: pageWidth - 80,
      align: 'center',
    });
  doc.restore();
}

function generateWatermarkedPdfBuffer({
  documentType,
  documentTitle,
  documentNumber,
  subtitle,
  metadataRows = [],
  tableHeaders = [],
  tableRows = [],
  summaryNotes = '',
}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 40,
        info: {
          Title: `${BRAND.NAME} - ${documentTitle}`,
          Author: `${BRAND.NAME}`,
          Subject: documentType || 'Document',
        },
      });

      const chunks = [];
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const renderPageFrame = () => {
        drawInstitutionalFrameAndWatermark(doc, documentTitle, documentNumber);
      };

      renderPageFrame();
      doc.on('pageAdded', renderPageFrame);

      let y = 108;
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(`${BRAND.NAME} // ${documentType}`, 40, y);
      y += 20;
      doc
        .fillColor('#334155')
        .font('Helvetica')
        .fontSize(9)
        .text(`${subtitle || documentType}`, 50, y + 8);
      y += 36;

      // Metadata box
      doc.rect(40, y, 515, 18).fill('#f1f5f9');
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('RECORD METADATA', 40, y);
      y += 22;
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');

      metadataRows.forEach(([label, value]) => {
        if (y > 730) {
          doc.addPage();
          y = 110;
        }
        doc.font('Helvetica-Bold').text(`${label}:`, 48, y, { width: 170, continued: false });
        doc.font('Helvetica').text(String(value ?? 'N/A'), 220, y, { width: 320 });
        y += 16;
      });

      y += 10;
      if (tableHeaders.length > 0) {
        if (y > 660) {
          doc.addPage();
          y = 110;
        }
        const colWidth = Math.floor(515 / tableHeaders.length);
        doc.rect(40, y, 515, 18).fill('#0b2a4a');
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
        tableHeaders.forEach((header, idx) => {
          doc.text(String(header), 45 + idx * colWidth, y + 5, {
            width: colWidth - 8,
            lineBreak: false,
            ellipsis: true,
          });
        });
        y += 20;
        doc.fillColor('#0f172a').font('Helvetica').fontSize(7.2);

        tableRows.forEach((row, rowIdx) => {
          if (y > 740) {
            doc.addPage();
            y = 110;
            doc.rect(40, y, 515, 18).fill('#0b2a4a');
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
            tableHeaders.forEach((header, idx) => {
              doc.text(String(header), 45 + idx * colWidth, y + 5, {
                width: colWidth - 8,
                lineBreak: false,
                ellipsis: true,
              });
            });
            y += 20;
            doc.fillColor('#0f172a').font('Helvetica').fontSize(7.2);
          }
          if (rowIdx % 2 === 0) {
            doc.rect(40, y - 2, 515, 14).fill('#f8fafc');
            doc.fillColor('#0f172a');
          }
          row.forEach((cell, idx) => {
            doc.text(String(cell ?? ''), 45 + idx * colWidth, y, {
              width: colWidth - 8,
              lineBreak: false,
              ellipsis: true,
            });
          });
          y += 14;
        });
      }

      if (summaryNotes) {
        if (y > 700) {
          doc.addPage();
          y = 110;
        }
        y += 10;
        doc.rect(40, y, 515, 50).fill('#f8fafc').stroke('#cbd5e1');
        doc
          .fillColor('#334155')
          .font('Helvetica-Bold')
          .fontSize(8)
          .text('NOTES', 48, y + 6);
        doc
          .fillColor('#475569')
          .font('Helvetica')
          .fontSize(7.5)
          .text(summaryNotes, 48, y + 18, { width: 500 });
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function generateAccountStatementPdf({
  institution,
  account,
  transactions = [],
  ledgerEntries = [],
}) {
  const txRows = (transactions || []).slice(0, 30).map((t) => [
    dayjs(t.createdAt).format('YYYY-MM-DD HH:mm'),
    t.referenceNumber || t.id,
    t.transactionType,
    t.status,
    formatMinorToUSD(t.amountMinor),
  ]);
  const ledgerRows = (ledgerEntries || []).slice(0, 30).map((e) => [
    dayjs(e.createdAt).format('YYYY-MM-DD HH:mm'),
    e.entryType,
    formatMinorToUSD(e.amountMinor),
    formatMinorToUSD(e.balanceAfterMinor),
    e.transactionReference || e.transactionId || '',
  ]);
  const combinedRows = txRows.length
    ? txRows
    : ledgerRows.map((r) => [r[0], r[4], 'LEDGER ENTRY', r[1], r[2]]);

  return generateWatermarkedPdfBuffer({
    documentType: 'Account Statement',
    documentTitle: 'Account Statement',
    documentNumber: `STMT-${account.id}-${Date.now()}`,
    subtitle: `${institution.name} // ${account.accountTitle} (${account.accountNumber})`,
    metadataRows: [
      ['Institution', institution.name],
      ['Account Number', account.accountNumber],
      ['Account Title', account.accountTitle],
      ['Account Type', account.accountType],
      ['Current Balance', formatMinorToUSD(account.balanceMinor)],
      ['Available Balance', formatMinorToUSD(account.availableBalanceMinor)],
      ['Status', account.status],
      ['Generated At', dayjs().format('YYYY-MM-DD HH:mm:ss [UTC]')],
    ],
    tableHeaders: ['Date/Time (UTC)', 'Reference', 'Type', 'Status/Dir', 'Amount'],
    tableRows: combinedRows,
    summaryNotes:
      'This statement is a system-generated record of posted account activity for the selected period/snapshot.',
  });
}

async function generatePaymentReceiptPdf({ transaction, sourceAccount, destinationAccount }) {
  return generateWatermarkedPdfBuffer({
    documentType: 'Transaction Receipt',
    documentTitle: 'Transaction Receipt',
    documentNumber: transaction.referenceNumber || transaction.id,
    subtitle: `${transaction.transactionType} // ${transaction.status}`,
    metadataRows: [
      ['Reference Number', transaction.referenceNumber],
      ['Transaction Type', transaction.transactionType],
      ['Amount', formatMinorToUSD(transaction.amountMinor)],
      ['Status', transaction.status],
      ['Source Account', sourceAccount?.accountNumber || transaction.sourceAccountId],
      ['Destination Account', destinationAccount?.accountNumber || transaction.destinationAccountId],
      ['Initiated By', transaction.initiatedByUserId || 'SYSTEM'],
      ['Created At', dayjs(transaction.createdAt).format('YYYY-MM-DD HH:mm:ss [UTC]')],
      ['Description', transaction.description || 'N/A'],
    ],
    tableHeaders: ['Field', 'Value', 'Field 2', 'Value 2', ''],
    tableRows: [
      ['Rail / Type', transaction.transactionType, 'Ref', transaction.referenceNumber, ''],
      ['Amount', formatMinorToUSD(transaction.amountMinor), 'Status', transaction.status, ''],
    ],
    summaryNotes:
      'This receipt confirms the posted transaction record and associated account references.',
  });
}

async function generateDiscountWindowReceiptPdf({ loan, account, institution }) {
  return generateWatermarkedPdfBuffer({
    documentType: 'Discount Window Loan Record',
    documentTitle: 'Discount Window Loan Receipt',
    documentNumber: loan.referenceNumber || loan.id,
    subtitle: `${institution?.name || 'Institution'} // ${loan.loanType}`,
    metadataRows: [
      ['Loan Reference', loan.referenceNumber],
      ['Institution', institution?.name || loan.institutionId],
      ['Reserve Account', account?.accountNumber || loan.reserveAccountId],
      ['Loan Type', loan.loanType],
      ['Principal Amount', formatMinorToUSD(loan.principalMinor)],
      ['Outstanding Balance', formatMinorToUSD(loan.outstandingMinor)],
      ['Rate (bps)', String(loan.interestRateBps)],
      ['Term (Days)', String(loan.termDays)],
      ['Status', loan.status],
      ['Requested At', dayjs(loan.createdAt).format('YYYY-MM-DD HH:mm:ss [UTC]')],
    ],
    tableHeaders: ['Event', 'Value', 'Date', 'Status', 'Notes'],
    tableRows: [
      ['Principal', formatMinorToUSD(loan.principalMinor), dayjs(loan.createdAt).format('YYYY-MM-DD'), loan.status, loan.collateralDescription || ''],
    ],
    summaryNotes: 'Discount window credit record generated from the system of record.',
  });
}

async function generateTreasuryReceiptPdf({ tx, treasuryAccount }) {
  return generateWatermarkedPdfBuffer({
    documentType: 'Treasury Receipt',
    documentTitle: 'Treasury Transaction Receipt',
    documentNumber: tx.referenceNumber || tx.id,
    subtitle: `${tx.transactionType} // ${treasuryAccount?.accountTitle || tx.treasuryAccountId}`,
    metadataRows: [
      ['Reference Number', tx.referenceNumber],
      ['Treasury Account', treasuryAccount?.accountTitle || tx.treasuryAccountId],
      ['Transaction Type', tx.transactionType],
      ['Amount', formatMinorToUSD(tx.amountMinor)],
      ['Counterparty', tx.counterparty || 'N/A'],
      ['Status', tx.status],
      ['Created At', dayjs(tx.createdAt).format('YYYY-MM-DD HH:mm:ss [UTC]')],
      ['Description', tx.description || 'N/A'],
    ],
    tableHeaders: ['Date', 'Reference', 'Type', 'Amount', 'Status'],
    tableRows: [[dayjs(tx.createdAt).format('YYYY-MM-DD HH:mm'), tx.referenceNumber, tx.transactionType, formatMinorToUSD(tx.amountMinor), tx.status]],
    summaryNotes: 'Treasury transaction record generated from the system of record.',
  });
}

module.exports = {
  generateWatermarkedPdfBuffer,
  generateAccountStatementPdf,
  generatePaymentReceiptPdf,
  generateDiscountWindowReceiptPdf,
  generateTreasuryReceiptPdf,
};
