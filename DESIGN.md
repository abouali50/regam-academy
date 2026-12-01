---
version: alpha
name: REGAM Genius Room
description: A Moroccan Arabic CEO workroom with explicit research, build, review and decision gates.
colors:
  background: "#edf0f3"
  surface: "#ffffff"
  ink: "#15202b"
  muted: "#5a6875"
  line: "#cdd5dd"
  accent: "#1d4ed8"
  ceo: "#8a6510"
  claude: "#7a2fb8"
  gpt: "#0a7c8c"
  gemini: "#c2305e"
  success: "#17794a"
  danger: "#b3261e"
  intro-background: "#080f24"
  intro-text: "#f3f7ff"
  intro-accent: "#75ece5"
typography:
  body:
    fontFamily: "Tahoma, Segoe UI, Arial, sans-serif"
  mono:
    fontFamily: "ui-monospace, Menlo, Consolas, monospace"
rounded:
  DEFAULT: "0.75rem"
  control: "0.5rem"
spacing:
  panel: "1.25rem"
  gap: "1.25rem"
components:
  button:
    height: "2.4375rem"
  dialog:
    width: "40rem"
---

# REGAM Genius Room

## Overview

Product register. Preserve the uploaded prototype's RTL CEO desk, four coloured seats and research/build/review/CEO order. It is for Pro, working in Moroccan Darija with English code. The task is organising real externally obtained answers, not impersonating one model with another. The supplied REGAM monogram anchors the new-mission introduction. Role colours carry through seats, current steps, and transcript entries. No fake presence dots, model output or remote connection states.

Normative runtime tokens are in dist/styles.css :root and its two dark variants, inherited from the uploaded prototype. This document mirrors accepted values. Colors map to --bg, --surface, --ink, --muted, --line, --accent, --ceo, --claude, --gpt, --gemini, --ok, --bad respectively. Typography maps to --f-body / --f-mono. No remote font request; system Arabic fallbacks keep the interface usable offline. Changes from original: brighter dark muted text, system font fallbacks, inherited theme preserved.

## Colors

Gold CEO, purple Claude, turquoise ChatGPT, rose Gemini. Every colour has a name and role. Accent is reserved for the next explicit action. Success confirms a local decision, never deployment. Dark mode retains each role. System high contrast remains operable.

## Typography

Body 15px with 1.85 line-height, labels 11–13px, transcript 13px. English model names use system Latin sans. Code is LTR monospace. Textarea and message content use auto direction for mixed script. The opening statement is large Arabic type, up to 42px on desktop with a 24px minimum.

## Layout

1280px bounded page, seats for the selected workflow, fluid conversation plus 306px mission board. Below 800px the board follows the room and seats wrap to two columns. Phone controls remain reachable through natural document scrolling. No hidden conversation scroller. History is bounded at 50 missions with its own visible scrollbar.

## Elevation & Depth

Flat panels and borders establish hierarchy. Shadow reserved for native modal and toast. The monogram panel alone uses a navy radial gradient. Its colour tokens map to the room introduction in dist/styles.css.

## Shapes

12px panels, 8px controls, 5px provenance tags and circular role badges. Header logo is the only decorative mark.

## Components

Native buttons, links, form fields and OS-owned select popup. Shared native dialog supplies modal focus containment, inert background, Escape and focus restoration. One toast live region, inline persistent errors. Enabled controls have hover, active and focus states. Disabled controls have disabled attributes. Textarea resize disabled with adequate height and internal scrolling. Scrollbar baseline is global with standard and WebKit properties. Motion 160ms feedback only, disabled with prefers-reduced-motion.

## Do's and Don'ts

- Keep manual provenance visible on every model reply.
- Keep pending, paused, waiting CEO and approved distinct.
- Never infer model identity from text pasted by the user.
- Never conflate local approval with a Git merge or deployment.

## REGAM Academy

Academy uses a navy header, pale blue-grey workspace, and teal for primary actions. The original REGAM monogram anchors the introductory panel in a graphic of concentric orbits. The teacher sees their draft and published lessons beside the live-class agenda. The learner sees the published lessons and their own completed count in the same layout. Smaller screens stack the agenda under the lessons. All controls use labels and visible keyboard focus, and editing forms use native dialogs.

## Academy v0.6 teaching workspace

The account workspace uses classical Arabic. The library retains its archived bilingual content and its own existing visual tokens. Runtime stylesheets own the tokens, with this document describing their semantic mapping.

| Role | Runtime token | Consumer |
| --- | --- | --- |
| Header navy | academy.css --navy | account header, introduction |
| Workspace | academy.css --paper | page and lesson text |
| Primary action | academy.css --teal | shared .solid buttons |
| Text and muted text | academy.css --ink, --muted | cards, form copy |
| Borders | academy.css --line | panels and inputs |
| Scrollbar | academy.css --scroll-thumb, --scroll-track, --scroll-hover, --scroll-active | all account scroll regions |

Assignments use the existing entry cards, shared button family, app-owned native dialogs and status messages. On narrow screens cards stack, the library banner stacks, and modal content scrolls. The OS owns date/time popups. Existing Genius Room visual tokens are preserved in styles.css. The library is linked through /library/ and returns to /academy through a visible navigation link.
