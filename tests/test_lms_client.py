"""
Testy jednostkowe weryfikujące konfigurację, telemetrię i ekstrakcję bloków w kliencie LM Studio.
"""
import unittest
from scripts.lms_client import (
    DEFAULT_MODEL,
    DEFAULT_TEMPERATURE,
    DEFAULT_MAX_TOKENS,
    get_active_lms_model,
    format_telemetry_report,
    strip_thinking_tags,
    extract_code_block
)


class TestLMSClient(unittest.TestCase):
    def test_default_model_and_parameters(self):
        """Weryfikuje parametry domyślne modelu LM Studio."""
        self.assertEqual(DEFAULT_MODEL, "qwen3.5-9b-claude-4.6-opus-reasoning-distilled-v2")
        self.assertEqual(DEFAULT_TEMPERATURE, 0.3)
        self.assertEqual(DEFAULT_MAX_TOKENS, 6144)

    def test_strip_thinking_tags(self):
        """Weryfikuje usuwanie tagów <think> z wyjścia modeli reasoningowych."""
        raw_text = "<think>Analizuję strukturę kodu backend/skills.py...</think>def test(): pass"
        cleaned = strip_thinking_tags(raw_text)
        self.assertEqual(cleaned, "def test(): pass")
        self.assertNotIn("<think>", cleaned)

    def test_extract_code_block_with_thinking(self):
        """Weryfikuje wyciąganie bloków kodu z obecnością tagów rozumowania."""
        raw = "<think>Tworzę funkcję</think>\n```python\ndef test():\n    return 42\n```"
        code = extract_code_block(raw, language="python")
        self.assertEqual(code, "def test():\n    return 42")

    def test_telemetry_format_includes_reasoning_tokens(self):
        """Weryfikuje raport telemetrii ze szczegółami tokenów myślenia."""
        report = format_telemetry_report(
            model=DEFAULT_MODEL,
            task_type="code",
            duration_s=2.5,
            prompt_tokens=100,
            completion_tokens=250,
            total_tokens=350,
            tok_per_s=100.0,
            temperature=DEFAULT_TEMPERATURE,
            max_tokens=DEFAULT_MAX_TOKENS,
            reasoning_tokens=150
        )
        self.assertIn(DEFAULT_MODEL, report)
        self.assertIn("temp=0.3", report)
        self.assertIn("max_tokens=6144", report)
        self.assertIn("w tym Myślenie: 150", report)


if __name__ == '__main__':
    unittest.main()
