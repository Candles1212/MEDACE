import 'dart:convert';
import 'dart:typed_data';
import 'package:archive/archive.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:http/http.dart' as http;
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';

const apiBase = String.fromEnvironment('API_BASE_URL');

void main() => runApp(const ResearchMateApp());

class ResearchMateApp extends StatelessWidget {
  const ResearchMateApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'ResearchMate AI',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF356AE6)),
      scaffoldBackgroundColor: const Color(0xFFF6F8FC),
      fontFamily: 'Roboto',
    ),
    home: const ResearchHome(),
  );
}

class ResearchHome extends StatefulWidget {
  const ResearchHome({super.key});
  @override
  State<ResearchHome> createState() => _ResearchHomeState();
}

class _ResearchHomeState extends State<ResearchHome> {
  final topic = TextEditingController();
  final chat = TextEditingController();
  final files = <PlatformFile>[];
  final messages = <Map<String, String>>[];
  String report = '';
  List<Map<String, dynamic>> sources = [];
  String? error;
  bool loading = false, chatting = false;

  Uri endpoint(String path) {
    final base = apiBase.isNotEmpty ? apiBase.replaceAll(RegExp(r'/$'), '') : Uri.base.origin;
    return Uri.parse(base + path);
  }

  Future<void> pickFiles() async {
    final result = await FilePicker.platform.pickFiles(
      allowMultiple: true, withData: true, type: FileType.custom,
      allowedExtensions: const ['pdf', 'docx', 'txt', 'md'],
    );
    if (result != null) setState(() {
      for (final f in result.files) {
        if (f.bytes != null && !files.any((x) => x.name == f.name)) files.add(f);
      }
    });
  }

  Future<void> research() async {
    if (topic.text.trim().isEmpty && files.isEmpty) {
      setState(() => error = 'Enter a topic or attach a document first.');
      return;
    }
    setState(() { loading = true; error = null; report = ''; sources = []; messages.clear(); });
    try {
      final docs = files.map((f) => {
        'name': f.name,
        'mimeType': f.extension == 'pdf' ? 'application/pdf' : 'text/plain',
        'data': base64Encode(f.bytes!),
      }).toList();
      final response = await http.post(endpoint('/api/research'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'topic': topic.text.trim(), 'documents': docs})).timeout(const Duration(minutes: 3));
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 400) throw Exception(data['error'] ?? 'Research failed.');
      setState(() {
        report = (data['report'] ?? '').toString();
        sources = (data['sources'] as List? ?? []).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      });
    } catch (e) {
      setState(() => error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      setState(() => loading = false);
    }
  }

  Future<void> sendChat() async {
    final q = chat.text.trim();
    if (q.isEmpty || report.isEmpty || chatting) return;
    chat.clear();
    setState(() { chatting = true; messages.add({'role': 'user', 'content': q}); });
    try {
      final response = await http.post(endpoint('/api/chat'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'question': q, 'report': report, 'sources': sources})).timeout(const Duration(minutes: 2));
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode >= 400) throw Exception(data['error'] ?? 'Chat failed.');
      setState(() => messages.add({'role': 'assistant', 'content': (data['answer'] ?? '').toString()}));
    } catch (e) {
      setState(() => messages.add({'role': 'assistant', 'content': 'Unable to answer: ' + e.toString()}));
    } finally {
      setState(() => chatting = false);
    }
  }

  Future<void> exportPdf() async {
    if (report.isEmpty) return;
    final doc = pw.Document();
    doc.addPage(pw.MultiPage(build: (_) => [
      pw.Text('ResearchMate AI', style: pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold)),
      pw.SizedBox(height: 8),
      pw.Text(topic.text.trim()),
      pw.Divider(),
      ...report.split('\n').map((line) => pw.Padding(
        padding: const pw.EdgeInsets.only(bottom: 5),
        child: pw.Text(line.replaceAll('**', '').replaceAll('#', ''), style: const pw.TextStyle(fontSize: 10)),
      )),
      pw.SizedBox(height: 12),
      pw.Text('Sources', style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold)),
      ...sources.map((s) => pw.Text((s['title'] ?? '') .toString() + ' — ' + (s['url'] ?? '').toString(), style: const pw.TextStyle(fontSize: 8))),
    ]));
    await Printing.layoutPdf(onLayout: (_) async => doc.save());
  }

  String xml(String s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

  Future<void> exportWord() async {
    if (report.isEmpty) return;
    final lines = ['ResearchMate AI', topic.text.trim(), '', ...report.split('\n'), '', 'Sources',
      ...sources.map((s) => (s['title'] ?? '').toString() + ' — ' + (s['url'] ?? '').toString())];
    final paragraphs = lines.map((line) => '<w:p><w:r><w:t xml:space="preserve">' + xml(line) + '</w:t></w:r></w:p>').join();
    final document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      paragraphs + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>';
    final archive = Archive();
    void add(String path, String value) {
      final b = utf8.encode(value);
      archive.addFile(ArchiveFile(path, b.length, b));
    }
    add('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    add('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    add('word/document.xml', document);
    final bytes = Uint8List.fromList(ZipEncoder().encode(archive)!);
    await Share.shareXFiles([XFile.fromData(bytes, name: 'ResearchMate-Report.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')]);
  }

  @override
  void dispose() { topic.dispose(); chat.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width > 850;
    return Scaffold(
      body: SafeArea(child: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1100),
        child: Column(children: [
          Padding(padding: const EdgeInsets.fromLTRB(22, 16, 22, 14), child: Row(children: [
            Container(width: 40, height: 40, decoration: BoxDecoration(color: const Color(0xFF356AE6), borderRadius: BorderRadius.circular(13)), child: const Icon(Icons.auto_awesome, color: Colors.white)),
            const SizedBox(width: 12),
            const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('ResearchMate AI', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: Color(0xFF18233D))),
              Text('Your academic research workspace', style: TextStyle(fontSize: 11, color: Color(0xFF8290A8))),
            ]),
            const Spacer(),
            const Icon(Icons.school_outlined, color: Color(0xFF356AE6)),
          ])),
          Expanded(child: ListView(padding: EdgeInsets.fromLTRB(wide ? 32 : 17, 12, wide ? 32 : 17, 28), children: [
            Container(padding: const EdgeInsets.all(25), decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFF14254A), Color(0xFF356AE6)]),
              borderRadius: BorderRadius.circular(24)),
              child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('AI-POWERED RESEARCH', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w800, letterSpacing: 1)),
                SizedBox(height: 14),
                Text('Turn questions into\\nwell-sourced knowledge.', style: TextStyle(color: Colors.white, fontSize: 27, height: 1.15, fontWeight: FontWeight.w900)),
                SizedBox(height: 10),
                Text('Search the web, analyse your documents and create a cited report.', style: TextStyle(color: Colors.white70, fontSize: 12)),
              ]),
            ),
            const SizedBox(height: 22),
            const Text('Start a research project', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFF18233D))),
            const SizedBox(height: 6),
            const Text('What would you like to investigate?', style: TextStyle(fontSize: 12, color: Color(0xFF8290A8))),
            const SizedBox(height: 13),
            Container(padding: const EdgeInsets.all(16), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFFE7EBF3))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                TextField(controller: topic, minLines: 3, maxLines: 5, decoration: const InputDecoration(border: InputBorder.none, hintText: 'Enter a topic or research question…')),
                const Divider(),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  OutlinedButton.icon(onPressed: loading ? null : pickFiles, icon: const Icon(Icons.attach_file), label: const Text('Attach documents')),
                  ...files.map((f) => Chip(label: Text(f.name, overflow: TextOverflow.ellipsis), onDeleted: loading ? null : () => setState(() => files.remove(f)))),
                ]),
                const SizedBox(height: 12),
                SizedBox(width: double.infinity, child: FilledButton.icon(
                  onPressed: loading ? null : research,
                  icon: loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.auto_awesome),
                  label: Text(loading ? 'Researching…' : 'Start deep research'),
                  style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 15)),
                )),
                const SizedBox(height: 6),
                const Text('Supported uploads: PDF, DOCX, TXT and Markdown.', style: TextStyle(fontSize: 10, color: Color(0xFF8290A8))),
              ]),
            ),
            if (error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(error!, style: const TextStyle(color: Colors.red, fontSize: 12))),
            if (report.isNotEmpty) ...[
              const SizedBox(height: 24),
              Row(children: [
                const Expanded(child: Text('Research report', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900))),
                IconButton(tooltip: 'Export PDF', onPressed: exportPdf, icon: const Icon(Icons.picture_as_pdf_outlined)),
                IconButton(tooltip: 'Export Word', onPressed: exportWord, icon: const Icon(Icons.description_outlined)),
              ]),
              Container(padding: const EdgeInsets.all(17), decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFFE7EBF3))),
                child: MarkdownBody(data: report, selectable: true)),
              const SizedBox(height: 15),
              Text('Sources (' + sources.length.toString() + ')', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900)),
              ...sources.asMap().entries.map((e) => ListTile(
                contentPadding: EdgeInsets.zero, dense: true,
                leading: CircleAvatar(radius: 14, backgroundColor: const Color(0xFFEAF0FF), child: Text('S' + (e.key + 1).toString(), style: const TextStyle(fontSize: 9, color: Color(0xFF356AE6)))),
                title: Text((e.value['title'] ?? 'Source').toString(), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)),
                subtitle: Text((e.value['url'] ?? '').toString(), maxLines: 1, overflow: TextOverflow.ellipsis),
              )),
              const SizedBox(height: 16),
              const Text('Ask a follow-up', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
              ...messages.map((m) => Align(alignment: m['role'] == 'user' ? Alignment.centerRight : Alignment.centerLeft,
                child: Container(margin: const EdgeInsets.symmetric(vertical: 5), padding: const EdgeInsets.all(12), constraints: const BoxConstraints(maxWidth: 650),
                  decoration: BoxDecoration(color: m['role'] == 'user' ? const Color(0xFFE8EEFC) : Colors.white, borderRadius: BorderRadius.circular(13)),
                  child: MarkdownBody(data: m['content']!, selectable: true)))),
              Row(children: [
                Expanded(child: TextField(controller: chat, onSubmitted: (_) => sendChat(), decoration: InputDecoration(hintText: 'Ask about this report…', filled: true, fillColor: Colors.white, border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none)))),
                const SizedBox(width: 8),
                IconButton.filled(onPressed: chatting ? null : sendChat, icon: chatting ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send)),
              ]),
            ],
          ])),
        ]),
      ))),
    );
  }
}
