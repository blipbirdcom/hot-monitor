---
name: hot-monitor-scout
description: "Use this skill whenever the user asks to monitor breaking topics, scan for latest AI news, watch model releases, track Twitter/X discussions, compare multiple sources, detect hot trends, or quickly verify whether a keyword is becoming a hotspot. This skill is for operating the Hot Monitor workspace, running scans, checking results, and returning a concise hotspot report with sources and confidence."
---

# Hot Monitor Scout

Use this skill to operate the local Hot Monitor project and answer questions like:

1. 帮我看看 GPT-5 现在有没有新热点。
2. 监控 Claude 这两天的最新动态。
3. 快速扫一下 OpenAI 在 Twitter 和网页上的最新消息。
4. 看看某个关键词是否已经形成多源共振。

## What This Skill Does

This skill uses the local Hot Monitor backend to:

1. Ensure a monitor keyword exists.
2. Trigger an immediate scan.
3. Read the latest hotspot results.
4. Summarize the hottest items, source spread, and confidence.

## Preconditions

Before using this skill:

1. Ensure dependencies are installed in the workspace.
2. Ensure the backend server is running.
3. If the user expects full AI and Twitter coverage, ensure OPENROUTER_API_KEY and TWITTERAPI_IO_KEY are configured.

If the backend is not running, start it with:

1. npm run dev -w @hot-monitor/server

Or start the full workspace with:

1. npm run dev

## Fast Workflow

Follow this sequence:

1. Ask for the keyword if the user did not provide one.
2. Run the bundled scan script with the keyword.
3. Read the JSON result.
4. Return a concise hotspot report.
5. If there are no hotspots, say so clearly and mention whether source coverage was limited by missing credentials.

## Bundled Script

Use the script at scripts/scan.mjs.

Example:

1. node .github/skills/hot-monitor-scout/scripts/scan.mjs "GPT-5"
2. node .github/skills/hot-monitor-scout/scripts/scan.mjs "Anthropic" "foundation-model"

## Output Format

Use this structure when answering:

### Hotspot Summary

1. Keyword
2. New hotspot count
3. Strongest signal
4. Source coverage
5. Confidence note

### Top Findings

List each finding with:

1. Title
2. Heat score
3. Relevance score
4. Credibility score
5. Source names
6. One-sentence summary

### Caveats

Mention missing credentials, low source diversity, or fallback heuristic usage when relevant.

## Reporting Rules

1. Prefer concrete findings over generic commentary.
2. Always mention how many distinct sources support a hotspot.
3. If only one source is present, call that out explicitly.
4. If Twitter is not configured, say that Twitter coverage is unavailable.
5. If OpenRouter is not configured, say that AI scoring may fall back to heuristics.

## When To Escalate

Escalate to repository work when the user asks to:

1. Add a new data source.
2. Change the scoring model.
3. Improve the UI.
4. Add a new notification channel.
