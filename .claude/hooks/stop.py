#!/usr/bin/env python3
"""Stop hook (Ralph loop): works through the open Issues of a milestone, then opens a PR and reviews it."""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

# Windows consoles and pipes may default to a code page that can't print the emoji.
sys.stdout.reconfigure(encoding="utf-8")


def output_of(program, *args, stdin=None):
    sys.stdout.flush()
    return subprocess.run(
        [shutil.which(program) or program, *args],
        check=True, input=stdin, stdout=subprocess.PIPE, encoding="utf-8",
    ).stdout.strip()


def run(program, *args):
    # which() also finds .cmd wrappers on Windows. Flush so our lines stay in order.
    sys.stdout.flush()
    subprocess.run([shutil.which(program) or program, *args], check=True)


def save_count(count):
    counter_path.write_text(json.dumps({"count": count}), encoding="utf-8")


def review(pr_url):
    # The reviewer is a `claude -p` too, so tell its Stop hook to do nothing.
    os.environ["RALPH_REVIEW"] = "1"
    text = output_of(
        "claude", "-p",
        f"Review the pull request {pr_url}. Its diff is on stdin. "
        "Report bugs, security problems, missing tests and breaks of the conventions "
        "in CLAUDE.md, most severe first, with file and line. Don't change any files.",
        "--model", config["reviewModel"],
        stdin=output_of("gh", "pr", "diff", pr_url),
    )
    print(text)
    output_of("gh", "pr", "comment", pr_url, "--body-file", "-", stdin=text)


if os.environ.get("RALPH_REVIEW"):
    sys.exit(0)

claude_dir = Path(__file__).resolve().parent.parent
config_path = claude_dir / "ralph.config.json"
counter_path = claude_dir / "ralph.iterations.json"
config = json.loads(config_path.read_text(encoding="utf-8"))

# The on/off switch: anything but a JSON true (including a missing key) turns the loop off.
if config.get("active") is not True:
    sys.exit(0)

milestone = config["milestone"]

# Run the loop only on the configured branch, so ordinary sessions are left alone.
if output_of("git", "branch", "--show-current") != config["branch"]:
    sys.exit(0)

# Iteration counter. Each `claude -p` runs this hook again, so the count is kept in a file.
count = 0
if counter_path.exists():
    count = json.loads(counter_path.read_text(encoding="utf-8"))["count"]

# Check the limit.
if count >= config["maxIterations"]:
    print(f"⛔ Reached the iteration limit ({config['maxIterations']}). Ralph is stopping.")
    save_count(0)
    sys.exit(0)

# Check for open Issues.
issues = json.loads(
    output_of(
        "gh", "issue", "list",
        "--milestone", milestone,
        "--state", "open",
        "--json", "number,title",
    )
)

if issues:
    count += 1
    save_count(count)

    next_issue = issues[0]
    print(
        f"🔄 Iteration {count}/{config['maxIterations']} — "
        f"Issue #{next_issue['number']}: {next_issue['title']}"
    )

    prompt = config["prompt"].replace("{milestone}", milestone)
    run(
        "claude", "-p", prompt.replace("{branch}", config["branch"]),
        "--max-turns", str(config["maxTurns"]),
    )
else:
    # Milestone is closed: reset the counter and create the PR.
    print("✅ Milestone completed. Creating a PR.")
    save_count(0)
    # gh prints the URL of the new PR as the last line.
    pr_url = output_of(
        "gh", "pr", "create",
        "--title", f"feat: {milestone}",
        "--body", f"Closes all issues in milestone {milestone}",
    ).splitlines()[-1]
    print(f"🔗 {pr_url}")
    review(pr_url)
