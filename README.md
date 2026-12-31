# Interruptible Copilot — MiniCPM-o 5.5

Built for the **MiniCPM-o 5.5 Innovation Challenge** (#MiniCPMChallenge).

**"I talked over an AI — and it changed its mind mid-sentence."**

A full-duplex copilot that watches a budget screen while it talks. Interrupt it
mid-sentence and it stops, adapts to what you actually asked, reads the biggest
expense off the screen it is watching, calls a local timer tool, and reacts on
its own when the timer finishes.

## What MiniCPM-o 5.5 does here

- **Full-duplex audio** — listens while it speaks, so barge-in works like a
  real conversation instead of push-to-talk.
- **Screen understanding** — the page sends one JPEG frame of the budget card
  per second alongside the mic audio; answers come from what is on screen.
- **Tool calling** — `start_timer` is declared in the session; the model calls
  it, the page runs it locally and returns the result, then sends a standalone
  event when the timer fires so the model speaks up unprompted.

The app itself is plain HTML/CSS/JS with zero dependencies. The model runs on
the ModelBest platform API (WebSocket, `mode=omni`, `fc_duplex`).

## Run it

Open the GitHub Pages site, paste your own ModelBest API key into the password
field, press **Start session**, allow mic/screen, and talk over it.

No key? Leave the field empty for **mock mode**: a scripted model you can
interrupt with the button, with the same timer tool card — good for rehearsing
the demo without spending credits.

Your key stays in your browser tab. It is never stored, logged, or sent
anywhere except the ModelBest realtime endpoint.

## Files

- `index.html` — UI: budget card, conversation log, timer tool card.
- `app.js` — mock mode + real full-duplex session (16 kHz mic audio + screen
  frames up, 24 kHz model audio down, tool result handling).
