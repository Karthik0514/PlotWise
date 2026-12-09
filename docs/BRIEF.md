# General Machines — Generalist Assignment (brief, verbatim essentials)

Started 2026-12-09T07:45:52Z · Deadline 2026-12-11T07:45:52Z (13:15 IST) · Late window +24h (recorded as late)

## Constraints
- 48h server clock, no pause. Late accepted 24h, flagged.
- Any tools, result must run in a browser.
- No questions answered: make a call and write it down.
- Submit ONE doc via `submit_application`. Doc + every link: viewable by anyone with link. No email.

## Problem
A Bangkok developer owns a plot. Before paying an architect they want to know what they can build: how big, how tall, what it might look like. Rules vary by zone, spread across separate documents, often only in Thai.

## What to build
Given a plot and a building type, show what's allowed and concept designs that fit, in 3D.
- Input: plot, its location/zone, the road it faces, building type (e.g. condo).
- Output: applicable rules (FAR, open space, setbacks, height…); the allowed buildable envelope; >=2 designs that fit, each with a pass/fail checklist.
- Scope: ONE Bangkok zone, done properly.
- Real execution, not a prototype:
  - Any plot shape, drawn on a map.
  - Accurate: envelope follows real outline, each rule visibly changes it, floor areas add up.
  - Real site: plot in 3D among actual surrounding buildings and roads.
  - Live: change plot/road/type -> everything updates instantly, no reload.
  - Finished: smooth on a normal laptop, client-presentable.

## Judging
Thinking (research depth, calls under ambiguity) · Working with AI (from first session) · Execution (accurate, real site, live, finished — they will try to break it) · Decisions & writing (clear, specific, few words).

## Submission doc — 7 parts, in order
1. Live link (public)
2. Repo
3. One-pager: What you understood / What you did, and why / Technical decisions, and why (stack, envelope computation, site data source, smoothness) / What's still wrong, what's next
4. Transcripts: 2–3 raw first sessions (this one first; research + planning, NOT coding). Note above: what AI missed, how you knew, how you researched it.
5. Setup — six answers (tools/models/agents; how run; monthly tokens/$; most ambitious AI build + where AI broke; ramp-up method; 3D/vision/diffusion/local model experience)
6. Best project link + which parts were yours
7. About you: intro, résumé, LinkedIn, GitHub, portfolio, projects, anything else

## Submitting
`submit_application` with email + access key, details, doc link, live link, repo link, résumé link. Server opens the 4 links — must be public. Returns receipt ID. Resubmit allowed until deadline; latest counts. Write-up must be candidate's own (agent may submit, not author).

Next: live call — walkthrough, show setup, take a new requirement on the spot.
