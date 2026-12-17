import unittest
from unittest.mock import patch

with patch("dotenv.load_dotenv"):
    from phishguard import build_parser, normalize_url
from reputation import get_reputation_label


class NormalizeUrlTests(unittest.TestCase):
    def test_normalizes_scheme_host_default_ports_and_empty_paths(self):
        examples = (
            (" \tHTTPS://EXAMPLE.COM:443#campaign \n", "https://example.com/"),
            ("HTTP://EXAMPLE.COM:080?next=Login#x", "http://example.com/?next=Login"),
            ("http://example.com", "http://example.com/"),
            ("https://[2001:DB8::1]:443", "https://[2001:db8::1]/"),
        )
        for raw_url, expected in examples:
            with self.subTest(raw_url=raw_url):
                self.assertEqual(normalize_url(raw_url), expected)

    def test_removes_fragment_and_preserves_nondefault_port_path_and_query(self):
        self.assertEqual(
            normalize_url("https://EXAMPLE.com:8443/Case?Query=Keep#discard"),
            "https://example.com:8443/Case?Query=Keep",
        )

    def test_rejects_non_http_urls_credentials_and_invalid_ports(self):
        invalid_urls = (
            "ftp://example.com",
            "https:///path",
            "https://user@example.com/",
            "https://example.com:",
            "https://example.com:abc/",
            "https://example.com:70000/",
            "https://[2001:db8::1/",
        )
        for url in invalid_urls:
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    normalize_url(url)


class AdvisoryLabelTests(unittest.TestCase):
    def test_high_scores_are_advisory_not_confirmed(self):
        self.assertEqual(get_reputation_label(100), "VERY_HIGH_ADVISORY")
        self.assertNotEqual(get_reputation_label(100), "CONFIRMED_THREAT")


class CommandLineTests(unittest.TestCase):
    def test_application_commands_parse_without_network_access(self):
        examples = (
            (["report", "https://portal.example/"], "report"),
            (["list"], "list"),
            (["confirm", "12"], "confirm"),
            (["check", "https://portal.example/"], "check"),
            (["history", "12"], "history"),
        )
        for arguments, expected_command in examples:
            with self.subTest(arguments=arguments):
                parsed = build_parser().parse_args(arguments)
                self.assertEqual(parsed.command, expected_command)


if __name__ == "__main__":
    unittest.main()
