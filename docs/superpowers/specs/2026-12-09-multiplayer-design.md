# Multiplayer race nights (Milestone 7)

Design agreed with the owner on 2026-12-09.

## Why

The owner and their friends race the same start and goal **at the same time**
and feel each other racing: who's where, who finished, one shared results
screen. Today each friend plays a race link alone and nobody sees anyone else.

## The top rule: the host's PC comes first

The owner's words: "I would rather not have a game at all than expose my PC
to risks like that." **If a feature can't be made safe for the host's PC, the
feature is dropped.** Every safety requirement below is a requirement, not a
nice-to-have, and the final review checks the server for security on purpose.

## Where it runs (owner's choice: Option A)

On the host's PC, reached by friends through a free **Cloudflare quick
tunnel** (`cloudflared`, no account). Considered and set aside for now: a free
online database service (always on, but an account and a third party), our
own hosted server (sleeps or costs), browsers connecting directly (breaks on
some networks).

- A new command, **`npm run race-night`**, starts the race server *and* opens
  the public door and the tunnel. Plain `npm run race` stays exactly as today:
  private only, nothing reachable from outside (Claude's call: the public door
  only opens when the host asks for it).
- The tunnel gets a new random address each time. The command prints the
  **invite link** (`https://<random>.trycloudflare.com/`), and the host's
  setup screen shows it with a copy button. The host pastes it into Discord.
- Closing the window closes everything: the address stops working.
- Installing `cloudflared` (Cloudflare's official build, via winget) needs the
  owner's OK when the time comes. If it's missing, `race-night` says how to
  install it and stops.

## How the games talk (owner's choice: waiting "anything new?" requests)

- Each game asks the host's PC **"anything new since update #N?"** and the
  server holds that request open until something changes (or about 25 s
  pass, then answers "nothing"); the game asks again straight away
  (long-polling). Updates carry who's in the room, the next race, the
  countdown, who entered which article, who finished or gave up, results.
- A player's own actions go up as **small ordinary web requests** (POST, JSON).
- **No new packages.** Node's built-in `http` only.

Why not the news feed (Server-Sent Events) the owner first picked: Cloudflare
says quick tunnels **don't support SSE** (the edge buffers it), found by the
builder check. Quick tunnels allow 200 open requests at once; a room of 8
uses about 8.

Set aside: WebSockets (work through quick tunnels, but need the `ws` package
facing the internet), a named tunnel (needs a Cloudflare account and a
domain), plain polling every few seconds (laggy countdown, constant traffic).

## Safety requirements (all required)

1. **Two separate doors.**
   - **Private door** (today's `127.0.0.1:8787`): the host's game, the setup
     tools (`/api/*`), and the **host-only room actions** (publish the next
     race, start it). The tunnel never points here.
   - **Public door** (a second port, also bound to `127.0.0.1`, which only
     the tunnel connects to): the game files from a fixed list, and the
     player room messages. **No `/api/*`, no host actions**: those simply
     don't exist on this door (404). This keeps the heavy link-map work and
     the race controls away from strangers.
   - Because host actions only exist on the private door, the host needs no
     password: being on their own PC *is* the proof.
2. **A fixed list of files.** The public door serves only the built game's
   files, looked up by exact path in a list made when the server starts
   (everything in `dist/`). Anything else is 404, however the request is
   worded. No folder lookup from the request's path. Only GET and HEAD for
   files.
3. **Only known messages, all small.** The public door accepts only these
   messages: join, entered an article, finished, gave up, leave. Each request:
   JSON, at most 2 KB, unknown types rejected, unknown fields ignored, every
   field checked (type and length). Names 1–20 characters with control
   characters removed; article titles at most 255 characters; trip counts
   whole numbers 0–10,000.
4. **Limits against flooding.** At most 8 players in the room; at most 5
   messages a second per player and one waiting request per player (a new one
   replaces the old; and a small total), anything over gets turned away (429). Joining when the room is
   full is refused with a friendly message.
5. **Player text is only ever shown as plain text** (`textContent`, never
   HTML), everywhere: names in the waiting room, tracker, notices and
   results; article titles from other players too.
6. **Tests that try the known tricks** against the public door: `..` and
   encoded `%2e%2e`, backslashes, doubled slashes, absolute paths, `/api/*`,
   host actions, oversized and malformed bodies, unknown message types,
   names containing HTML.
7. **Each player gets a random secret token** on join (128 bits), kept in
   their browser, and every message must carry it. Nobody can act as someone
   else.
8. Nothing the room keeps is written to disk; it's gone when the server stops.
9. **The private door turns away other websites** (Claude's call, from the
   top rule; raised by the builder check). Any web page the host has open
   could try to send requests to `127.0.0.1:8787`. So the private door
   rejects requests whose `Host` isn't `localhost`/`127.0.0.1` with its own
   port (stops DNS rebinding), and the host-only room actions also require
   `Content-Type: application/json` plus an `Origin` that matches the private
   door. No password needed.
10. **Limits count per player token and in total, not per IP address**
    (Claude's call): behind the tunnel every request comes from the same
    local address.
11. **The host can remove a player** (Claude's call): a small "Remove" next
    to each name in the host's waiting room list. A removed player's token
    stops working and they see "You were removed from this race night."
    That handles a stranger who got the link.

Not a goal: stopping a friend from cheating (for example, faking "finished").
It's a game among friends; the server doesn't check routes.

## The race night, step by step (approved by the owner)

1. **Host** runs `npm run race-night`, opens the game on their PC as usual,
   copies the invite link from the setup screen and pastes it into Discord.
2. **Friends** click it and land in the **waiting room**:
   ```
               WIKI MUSEUM · Race night
        Nintendo → Corazon Aquino · Medium
     Your name [ Sam        ]
     Players (3/8):  Ed (host) · Sam · Riley
           Waiting for Ed to start…           ← friends
           [ Start race ]                     ← host only
   ```
   Names are remembered on each player's computer for next time. The host
   also has a name (shown with "(host)").
3. **The host picks the race** on their normal setup screen (typed, random,
   or today's daily race). As soon as a pair is ready it shows in everyone's
   waiting room. Friends never see the setup tools.
4. **Start** (host only): a **3-2-1 countdown** for everyone, then all step
   into the start museum on **one shared clock** (the server's). The clock
   runs from the end of the countdown even for someone slow to click in.
5. **During the race:** the HUD's **top-right corner** (kept free for this)
   lists every other player with the article they're in and their trips. A
   **notice** appears when someone finishes or gives up.
6. **Results:** each player sees the results screen as soon as they finish
   or give up, with the room's list filling in as others finish:
   ```
     1. Sam    4:12  · 3 trips
     2. Ed     5:40  · 4 trips
     –  Riley  gave up · 2 trips
     –  Max    left
   ```
   Finishers by time, then those who gave up, then those who left; players
   still racing show as racing. Keep exploring works as today.
7. **Next race:** the host picks another pair and presses Start; everyone in
   the room goes back to the waiting room for it, whatever they were doing.

## Joining late, dropping out (approved by the owner)

- **Joining after Start:** you wait in the waiting room ("A race is on.
  You'll join the next one.") and play the next race.
- **Dropping out** (closed tab, crash): your place is kept. Opening the invite
  link again on the same browser puts you back where you were, like a refresh
  today. Someone who doesn't come back within a minute shows as **left** on
  the results (they can still come back and finish).
- **The host's own game crashes:** the race carries on; it lives in the
  server, not the host's browser.
- **The server stops** (window closed): friends see a clear "Lost the
  connection to the host" message instead of a frozen game.

## Built in four parts (playtest after each)

1. The room server with every safety requirement, the public door, and
   `npm run race-night` with the tunnel and the invite link.
2. The waiting room, names, the host's Start, and the 3-2-1 start.
3. The players tracker and the finish / give-up notices.
4. The shared results, the next race, and late joiners / dropouts.

## What stays the same

- Solo play (`npm run race`, race links on GitHub Pages, the daily race
  online) works exactly as today.
- Race logic stays out of museum.js, geometry.js and textures.js.
- The 2D screens' dark brown and gold.
- Give up in a race night uses the route-from-the-start fallback for friends
  (they can't reach `/api/rate`); the host still gets routes from where they
  stopped.

## Calls made while writing this up (Claude's, from the builder check)

- **Identity belongs to the browser:** the player token and name live in
  `localStorage`, so reopening the invite link after closing the tab puts you
  back. Two tabs in one browser are one player; to test as a second player,
  use another browser or a private window.
- **Starting the next race is allowed any time** a pair is published,
  including while others are still racing (the owner approved "everyone goes
  back to the waiting room, whatever they were doing"). An unfinished run is
  dropped without asking; the host's Start button says how many are still
  racing, so the host decides knowingly.
- **Room mode is signalled by the page's door:** the public door answers a
  new `/room/info`, and its pages never call `/api/*`. The host's page on the
  private door knows a room is open the same way. Friends never fall into the
  solo setup.
- **The published race carries its stats and the scrambled route** (the same
  things a race link carries), so friends' give-up fallback and results work.
  Seeing the route in the feed is acceptable: cheating isn't a goal.

## Not doing now

- Ghosts of other players in the same article.
- More than one room at a time; rooms online without the host's PC.
- Chat (Discord is the chat).
- Checking that a finish is genuine.

## Left to the builder

- Ports and file layout (room logic in its own file under
  `tools/race-server/`, the browser side in its own `src/` files).
- The message and feed formats, and how the countdown is timed across
  players (from the server's clock).
- A Content-Security-Policy on the public door is welcome if the game still
  works with it (it reaches `en.wikipedia.org` and Wikimedia images).
- Exact wording of messages and notices, and the tracker's layout within the
  top-right corner.
