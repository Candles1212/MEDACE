const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } = require('docx');
function inlineRuns(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map(part => part.startsWith('**') && part.endsWith('**')
    ? new TextRun({ text: part.slice(2, -2), bold: true })
    : new TextRun({ text: part.replace(/\*([^*]+)\*/g, '$1') }));
}
function paragraphFor(line) {
  const heading = line.match(/^(#{1,3})\s+(.+)$/);
  if (heading) {
    const level = heading[1].length;
    return new Paragraph({ heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, spacing: { before: 240, after: 100 }, children: inlineRuns(heading[2]) });
  }
  if (/^[-*]\s+/.test(line)) return new Paragraph({ bullet: { indent: 360 }, spacing: { after: 80 }, children: inlineRuns(line.replace(/^[-*]\s+/, '')) });
  if (/^\d+[.)]\s+/.test(line)) return new Paragraph({ numbering: { reference: 'research-numbering', level: 0 }, spacing: { after: 80 }, children: inlineRuns(line.replace(/^\d+[.)]\s+/, '')) });
  return new Paragraph({ spacing: { after: 130 }, children: inlineRuns(line) });
}
module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const title = String(req.body?.title || 'Research Report').slice(0, 180);
    const report = String(req.body?.report || '').slice(0, 40000);
    const sources = (Array.isArray(req.body?.sources) ? req.body.sources : []).slice(0, 30);
    if (!report.trim()) return res.status(400).json({ error: 'There is no report to export.' });
    const children = [
      new Paragraph({ text: 'RESEARCHMATE AI', heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 100 } }),
      new Paragraph({ text: title, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { after: 320 } }),
      ...report.split(/\r?\n/).map(line => line.trim() ? paragraphFor(line.trim()) : new Paragraph({ text: '', spacing: { after: 80 } }))
    ];
    if (sources.length) {
      children.push(new Paragraph({ text: 'References and Source Links', heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 160 } }));
      sources.forEach((s, i) => children.push(new Paragraph({ spacing: { after: 100 }, children: [
        new TextRun({ text: '[' + String(s.id || ('S' + (i + 1))) + '] ', bold: true }),
        new TextRun({ text: String(s.title || 'Source').slice(0, 300) + ' — ' }),
        new TextRun({ text: String(s.url || '').slice(0, 1500), color: '2459B8', underline: {} })
      ] })));
    }
    const doc = new Document({
      creator: 'ResearchMate AI',
      title,
      description: 'AI-assisted academic research report with source links.',
      numbering: { config: [{ reference: 'research-numbering', levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
      styles: { default: { document: { run: { font: 'Aptos', size: 22 }, paragraph: { spacing: { line: 300 } } } } },
      sections: [{ properties: {}, children }]
    });
    const buffer = await Packer.toBuffer(doc);
    const safeName = title.replace(/[^a-z0-9-]+/gi, '-').replace(/^-|-$/g, '').slice(0, 70) || 'Research-Report';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', 'attachment; filename="' + safeName + '.docx"');
    res.setHeader('Content-Length', buffer.length);
    return res.status(200).send(buffer);
  } catch (_) {
    return res.status(500).json({ error: 'The Word document could not be generated. Please try again.' });
  }
};