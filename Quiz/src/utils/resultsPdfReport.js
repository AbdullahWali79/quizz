/**
 * Compact Official COMSATS Quiz Results PDF Generator
 * Exports any currently filtered & sorted view (Subject-wise, Class-wise, Student-wise, Asc/Desc).
 */

async function loadImageAsDataUrl(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadCompactResultsPdf({
  rows = [],
  quizTitle = 'Battle of Brains 2026',
  subjectLabel = 'All Subjects (Overall)',
  classLabel = 'All Classes',
  semesterLabel = 'All Semesters',
  statusLabel = 'All Statuses',
  sortLabel = 'Marks: Top to Bottom (Desc)',
  searchQuery = '',
  stats = {},
}) {
  const [{ jsPDF }, autoTableMod, logoDataUrl] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadImageAsDataUrl('/images/comsats-logo.jpg'),
  ]);

  const autoTable = autoTableMod.default || autoTableMod;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  let y = 10;

  // 1. Official Header with COMSATS Logo
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'JPEG', margin, y, 14, 14);
    } catch {}
  }

  const textStartX = logoDataUrl ? margin + 17 : margin;
  doc.setTextColor(11, 27, 61);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('COMSATS UNIVERSITY ISLAMABAD', textStartX, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Department of Computer Science & IT  •  Battle of Brains 2026', textStartX, y + 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(29, 78, 216);
  doc.text(`QUIZ RESULTS REPORT — ${String(quizTitle || 'Grand Championship').toUpperCase()}`, textStartX, y + 13.5);

  // Right side metadata
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toLocaleString()}`, pageWidth - margin, y + 4.5, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`Records Shown: ${rows.length}`, pageWidth - margin, y + 9, { align: 'right' });

  y += 16.5;

  // Crisp accent rule
  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 3;

  // 2. Active Filters & Sort Summary Box (Compact)
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 11, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(30, 41, 59);
  const filterLine1 = `Subject: ${subjectLabel}   |   Class: ${classLabel}   |   Semester: ${semesterLabel}`;
  const filterLine2 = `Sort: ${sortLabel}   |   Status: ${statusLabel}${searchQuery ? `   |   Search: "${searchQuery}"` : ''}`;
  doc.text(filterLine1, margin + 2.5, y + 4.2, { maxWidth: pageWidth - margin * 2 - 5 });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(filterLine2, margin + 2.5, y + 8.5, { maxWidth: pageWidth - margin * 2 - 5 });
  y += 13.5;

  // 3. Compact Inline Summary Strip
  const boxW = (pageWidth - margin * 2 - 6) / 4;
  const summaryBoxes = [
    { label: 'TOTAL SHOWN', value: String(stats.totalStudents ?? rows.length) },
    { label: 'COMPLETED', value: String(stats.completedCount ?? 0) },
    { label: 'HIGHEST MARKS', value: `${stats.topScore ?? 0}` },
    { label: 'AVERAGE MARKS', value: `${stats.averageScore ?? 0}` },
  ];

  summaryBoxes.forEach((b, i) => {
    const bx = margin + i * (boxW + 2);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 9.5, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text(b.label, bx + 2.5, y + 3.5);
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(b.value, bx + 2.5, y + 7.8);
  });
  y += 12;

  // 4. Compact Results Table
  const tableBody = rows.map((r, idx) => {
    const classShort = String(r.degreeProgram || r.department || 'CS')
      .replace(/^BS\s+/i, 'BS ')
      .slice(0, 20);
    const semShort = String(r.semester || '').replace(/\s*Semester/i, ' Sem');
    const classSem = semShort ? `${classShort} (${semShort})` : classShort;
    return [
      String(r.displayRank || r.rank || idx + 1),
      String(r.studentId || '—'),
      String(r.fullName || '—'),
      classSem,
      String(r.status || 'Pending'),
      `${r.effectiveScore ?? r.score ?? 0} / ${r.effectiveTotal ?? r.totalQuestions ?? 0}`,
      `${r.effectivePercentage ?? r.percentage ?? 0}%`,
      `#${r.attemptCount || 0}`,
    ];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 13 },
    head: [['#', 'Student ID', 'Candidate Name', 'Class / Sem', 'Status', 'Marks', '%', 'Att.']],
    body: tableBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 1.5, right: 1.8, bottom: 1.5, left: 1.8 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [11, 27, 61],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.3,
      cellPadding: { top: 2, right: 1.8, bottom: 2, left: 1.8 },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 26, fontStyle: 'bold' },
      2: { cellWidth: 46 },
      3: { cellWidth: 40 },
      4: { cellWidth: 20, halign: 'center' },
      5: { cellWidth: 22, halign: 'center', fontStyle: 'bold' },
      6: { cellWidth: 14, halign: 'center' },
      7: { cellWidth: 14, halign: 'center' },
    },
    didDrawPage: (data) => {
      const pageCount = doc.internal.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'COMSATS University Islamabad • Official Computer Science Quiz Report',
        margin,
        pageHeight - 5
      );
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - margin,
        pageHeight - 5,
        { align: 'right' }
      );
    },
  });

  const safeSlug = String(subjectLabel || 'All')
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28);
  const dateStr = new Date().toISOString().slice(0, 10);
  doc.save(`COMSATS_Quiz_Results_${safeSlug}_${dateStr}.pdf`);
}
