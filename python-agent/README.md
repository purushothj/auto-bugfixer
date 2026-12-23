# Python Bug-Fix Agent

Runs a configured code-editing command in a cloned repository and creates a verified pull request.

## Requirements

- Python 3.10+
- GitHub CLI (`gh`) authenticated for issue, clone, push, and PR access
- Git
- A code-editing command that accepts a prompt file as its final argument

## Usage

```bash
python3 python-agent/bug_fixer.py \
  --repo purushothj/auto-bugfixer \
  --issue 123 \
  --editor "./path/to/code-agent" \
  --verify "python3 -m unittest discover"
```

Use `--workspace` to edit an existing checkout instead of cloning to a temporary directory. Use `--keep-worktree` to retain a temporary clone. Use `--no-pr` to skip pull request creation.

If a command does not use the prompt-file convention, use `BUGFIX_PROMPT_FILE` as the environment variable and adapt the command to read that file.
