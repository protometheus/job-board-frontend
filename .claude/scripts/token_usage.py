#!/usr/bin/env python3
"""Summarize where a Claude Code session spent its tokens.

Usage: token_usage.py <session.jsonl> [--since ISO] [--until ISO] [--top N]

Reads a transcript from ~/.claude/projects/<project>/ and prints a compact
report: token totals, the largest tool results, per-tool totals, files read
more than once, test runs, screenshots, compactions and the peak context size.
Tokens for tool output are estimated at 4 characters per token. Standard
library only; read-only.
"""
import argparse
import collections
import json
import re
import sys

# A test runner at a command position (line start, or after ; & | ( then do), past any VAR=value prefixes.
TEST_CMD = re.compile(r"(?:^|[;&|(]|\bthen\b|\bdo\b)\s*(?:[A-Za-z_]\w*=\S*\s+)*"
                      r"(npm (?:run )?test|node --test|go test)\b([^;&|)\n]*)", re.M)
HEREDOC = re.compile(r"<<-?\s*['\"]?(\w+)['\"]?")
QUOTED = re.compile(r"'[^']*'|\"(?:\\.|[^\"\\])*\"")
REDIRECT = re.compile(r"\d*>>?&?\s*[^\s;&|)]+")


def test_runs(cmd):
    """Test runs a shell command makes, as 'full' or 'targeted'. Mentions don't count: text in
    heredocs (commit messages, PR bodies) and quoted strings is dropped first, and the runner must
    be at a command position. Full: the whole suite (npm test, node --test or go test ./... with no
    file or name filter); targeted: a file, package or --test-name-pattern / -run filter."""
    kept, end = [], None
    for line in cmd.split("\n"):
        if end is not None:
            if line.strip() == end:
                end = None
            continue
        m = HEREDOC.search(line)
        if m:
            end = m.group(1)
        kept.append(line)
    text = REDIRECT.sub(" ", QUOTED.sub("''", "\n".join(kept)))
    runs = []
    for runner, rest in TEST_CMD.findall(text):
        args = [a for a in rest.split() if a != "--"]
        filtered = any(a.startswith(("--test-name-pattern", "-run")) for a in args)
        paths = [a for a in args if not a.startswith("-") and a != "./..."]
        runs.append("targeted" if filtered or paths else "full")
    return runs
READ_CMD = re.compile(r"\b(?:cat|sed -n '[^']*'|head|tail)\s+(?:-\S+\s+)*([\w./~-]+\.\w+)")


def text_of(content):
    if isinstance(content, str):
        return content, 0
    chars, images = 0, 0
    parts = []
    for block in content or []:
        if block.get("type") == "text":
            parts.append(block.get("text", ""))
        elif block.get("type") == "image":
            images += 1
    return "".join(parts), images


def summarize_input(name, inp):
    if name == "Bash":
        return " ".join(str(inp.get("command", "")).split())[:90]
    for key in ("file_path", "pattern", "skill", "description", "url"):
        if key in inp:
            return f"{key}={str(inp[key])[:80]}"
    return json.dumps(inp)[:90]


def in_window(ts, since, until):
    return (not since or ts >= since) and (not until or ts <= until)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("transcript")
    ap.add_argument("--since", default="")
    ap.add_argument("--until", default="")
    ap.add_argument("--top", type=int, default=12)
    args = ap.parse_args()

    totals = collections.Counter()
    peak = 0
    calls = {}  # tool_use_id -> (name, summary)
    results = []  # (tokens, name, summary)
    per_tool = collections.defaultdict(lambda: [0, 0])
    reads = collections.Counter()
    tests, images, compactions, sidechain_turns = [], 0, 0, 0

    for line in open(args.transcript, encoding="utf-8"):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        ts = d.get("timestamp", "")
        if not ts or not in_window(ts, args.since, args.until):
            continue
        if d.get("isCompactSummary"):
            compactions += 1
        msg = d.get("message")
        if not isinstance(msg, dict):
            continue
        if d.get("type") == "assistant":
            if d.get("isSidechain"):
                sidechain_turns += 1
            u = msg.get("usage") or {}
            for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"):
                totals[k] += u.get(k, 0) or 0
            totals["turns"] += 1
            ctx = sum((u.get(k, 0) or 0) for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
            peak = max(peak, ctx)
        for block in msg.get("content") if isinstance(msg.get("content"), list) else []:
            if block.get("type") == "tool_use":
                name, inp = block.get("name", "?"), block.get("input") or {}
                summary = summarize_input(name, inp)
                calls[block.get("id")] = (name, summary)
                if name == "Read":
                    reads[inp.get("file_path", "?")] += 1
                if name == "Bash":
                    cmd = str(inp.get("command", ""))
                    for kind in test_runs(cmd):
                        tests.append((ts[:19], kind))
                    for path in READ_CMD.findall(cmd):
                        reads[path] += 1
            elif block.get("type") == "tool_result":
                name, summary = calls.get(block.get("tool_use_id"), ("?", ""))
                text, imgs = text_of(block.get("content"))
                images += imgs
                tokens = len(text) // 4 + imgs * 1500
                per_tool[name][0] += 1
                per_tool[name][1] += tokens
                results.append((tokens, name, summary))

    print(f"turns {totals['turns']} · output {totals['output_tokens']:,} · cache read {totals['cache_read_input_tokens']:,}"
          f" · cache write {totals['cache_creation_input_tokens']:,} · uncached input {totals['input_tokens']:,}")
    avg = (totals["cache_read_input_tokens"] + totals["cache_creation_input_tokens"] + totals["input_tokens"]) // max(1, totals["turns"])
    print(f"avg context per turn {avg:,} · peak context {peak:,} · compactions {compactions} · subagent turns {sidechain_turns}"
          f" · images {images} · full test runs {sum(k == 'full' for _, k in tests)}"
          f" · targeted test runs {sum(k == 'targeted' for _, k in tests)}")
    print(f"\nLargest tool results (~tokens):")
    for tokens, name, summary in sorted(results, reverse=True)[: args.top]:
        print(f"  {tokens:>7,}  {name:<6} {summary}")
    print("\nPer tool (calls, ~tokens returned):")
    for name, (n, tokens) in sorted(per_tool.items(), key=lambda kv: -kv[1][1]):
        print(f"  {name:<14} {n:>4}  {tokens:>9,}")
    repeated = [(n, p) for p, n in reads.items() if n > 1]
    print("\nFiles read more than once:" if repeated else "\nFiles read more than once: none")
    for n, path in sorted(repeated, reverse=True)[: args.top]:
        print(f"  {n}x {path}")
    if tests:
        print("\nTest runs at: " + ", ".join(f"{ts} ({kind})" for ts, kind in tests))


if __name__ == "__main__":
    sys.exit(main())
