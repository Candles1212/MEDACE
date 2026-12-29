import 'package:flutter_test/flutter_test.dart';
import 'package:researchmate_ai/main.dart';

void main() {
  testWidgets('ResearchMate AI app starts', (tester) async {
    await tester.pumpWidget(const ResearchMateApp());
    expect(find.text('ResearchMate AI'), findsOneWidget);
    expect(find.text('Start a research project'), findsOneWidget);
  });
}
