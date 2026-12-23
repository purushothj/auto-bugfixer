import unittest

from bug_fixer import build_prompt


class BuildPromptTests(unittest.TestCase):
    def test_prompt_contains_issue_and_workflow(self):
        issue = {
            "number": 42,
            "title": "Crash on empty input",
            "body": "The parser crashes.",
            "url": "https://github.com/example/project/issues/42",
        }

        prompt = build_prompt(issue)

        self.assertIn("Issue #42", prompt)
        self.assertIn("Crash on empty input", prompt)
        self.assertIn("smallest code change", prompt)
        self.assertIn("Do not weaken or delete tests", prompt)


if __name__ == "__main__":
    unittest.main()
