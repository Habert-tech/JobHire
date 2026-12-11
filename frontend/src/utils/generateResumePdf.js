import { jsPDF } from 'jspdf';

const PAGE_MARGIN = 52;
const FOOTER_OFFSET = 28;
const BODY_COLOR = [48, 59, 53];
const MUTED_COLOR = [103, 116, 108];
const ACCENT_COLOR = [14, 111, 77];

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function candidateName(candidate) {
  return cleanText(candidate.name) || cleanText(candidate.displayName) || 'Candidate';
}

function safeFilename(value) {
  const filename = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 -]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return `${filename || 'Candidate'}_Resume.pdf`;
}

function safeHttpUrl(value) {
  const input = cleanText(value);
  if (!input || /^[/?#]/.test(input)) {
    return '';
  }
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? url.toString() : '';
  } catch {
    return '';
  }
}

function getEntries(candidate, fields) {
  for (const field of fields) {
    if (Array.isArray(candidate[field])) {
      return candidate[field].filter((entry) => entry && typeof entry === 'object');
    }
  }
  return [];
}

export function generateResumePdf(candidate) {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    throw new TypeError('Candidate profile data is required to generate a resume.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;
  const contentBottom = pageHeight - FOOTER_OFFSET - 18;
  const lineHeight = 14;
  let y = PAGE_MARGIN;

  function ensureSpace(height = lineHeight) {
    if (y + height > contentBottom) {
      doc.addPage();
      y = PAGE_MARGIN;
    }
  }

  function writeText(value, {
    fontSize = 10,
    fontStyle = 'normal',
    color = BODY_COLOR,
    indent = 0,
    link = ''
  } = {}) {
    const text = cleanText(value);
    if (!text) {
      return;
    }

    doc.setFont('helvetica', fontStyle);
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const textX = PAGE_MARGIN + indent;
    const maxWidth = contentWidth - indent;
    const lines = doc.splitTextToSize(text, maxWidth);
    lines.forEach((line) => {
      ensureSpace(lineHeight);
      doc.text(line, textX, y);
      if (link) {
        doc.link(textX, y - fontSize, Math.min(doc.getTextWidth(line), maxWidth), lineHeight, { url: link });
      }
      y += lineHeight;
    });
  }

  function writeSectionHeading(title) {
    ensureSpace(45);
    y += 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...ACCENT_COLOR);
    doc.text(title.toUpperCase(), PAGE_MARGIN, y);
    y += 5;
    doc.setDrawColor(218, 228, 221);
    doc.setLineWidth(0.7);
    doc.line(PAGE_MARGIN, y, pageWidth - PAGE_MARGIN, y);
    y += 15;
  }

  function writeEntries(entries, type) {
    entries.forEach((entry) => {
      const title = type === 'experience'
        ? cleanText(entry.title) || cleanText(entry.role) || cleanText(entry.position)
        : cleanText(entry.degree) || cleanText(entry.qualification) || cleanText(entry.title);
      const organization = type === 'experience'
        ? cleanText(entry.company) || cleanText(entry.employer)
        : cleanText(entry.institution) || cleanText(entry.school);
      const dateStart = cleanText(entry.startDate) || cleanText(entry.start);
      const dateEnd = cleanText(entry.endDate) || cleanText(entry.end) || (entry.current ? 'Present' : '');
      const dates = [dateStart, dateEnd].filter(Boolean).join(' - ');
      const heading = [title, organization].filter(Boolean).join(' | ');

      writeText(heading || organization || title, { fontStyle: 'bold' });
      if (dates) {
        writeText(dates, { fontSize: 9, color: MUTED_COLOR });
      }
      writeText(cleanText(entry.location), { fontSize: 9, color: MUTED_COLOR });
      writeText(cleanText(entry.description) || cleanText(entry.summary));
      y += 4;
    });
  }

  const name = candidateName(candidate);
  const headline = cleanText(candidate.headline) || cleanText(candidate.title);
  writeText(name, { fontSize: 23, fontStyle: 'bold', color: BODY_COLOR });
  if (headline) {
    writeText(headline, { fontSize: 13, fontStyle: 'bold', color: ACCENT_COLOR });
  }

  const contact = [
    cleanText(candidate.email),
    cleanText(candidate.phone),
    cleanText(candidate.location)
  ].filter(Boolean).join(' | ');
  writeText(contact, { fontSize: 9, color: MUTED_COLOR });

  const profileLinks = [
    { field: 'portfolioUrl', label: 'Portfolio / GitHub' },
    { field: 'linkedinUrl', label: 'LinkedIn' },
    { field: 'instagramUrl', label: 'Instagram' },
    { field: 'tiktokUrl', label: 'TikTok' },
    { field: 'youtubeUrl', label: 'YouTube' }
  ];
  profileLinks.forEach(({ field, label }) => {
    const url = safeHttpUrl(candidate[field]);
    if (url) {
      writeText(`${label}: ${url}`, { fontSize: 9, color: ACCENT_COLOR, link: url });
    }
  });

  const summary = cleanText(candidate.furtherInfo) || cleanText(candidate.bio) || cleanText(candidate.summary);
  if (summary) {
    writeSectionHeading('Professional Summary');
    writeText(summary);
  }

  const skills = Array.isArray(candidate.skills)
    ? candidate.skills.map(cleanText).filter(Boolean)
    : typeof candidate.skills === 'string'
      ? candidate.skills.split(',').map((skill) => skill.trim()).filter(Boolean)
      : [];
  if (skills.length) {
    writeSectionHeading('Core Skills');
    writeText(skills.join('  |  '));
  }

  const experience = getEntries(candidate, ['experience', 'workExperience', 'workHistory']);
  if (experience.length) {
    writeSectionHeading('Experience');
    writeEntries(experience, 'experience');
  }

  const education = getEntries(candidate, ['education', 'educationHistory']);
  if (education.length) {
    writeSectionHeading('Education');
    writeEntries(education, 'education');
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(231, 236, 232);
    doc.setLineWidth(0.5);
    doc.line(PAGE_MARGIN, pageHeight - FOOTER_OFFSET, pageWidth - PAGE_MARGIN, pageHeight - FOOTER_OFFSET);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED_COLOR);
    doc.text('Generated via JobHire', PAGE_MARGIN, pageHeight - 12);
  }

  doc.save(safeFilename(name));
  return doc;
}

export default generateResumePdf;
