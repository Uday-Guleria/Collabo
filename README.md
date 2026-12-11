# Collabo

Real-time collaborative workspace: an infinite shared whiteboard, video/audio meetings (LiveKit), and an AI co-pilot.

## Status

| Area | State |
|---|---|
| Accounts, workspaces, invite codes | Working |
| Whiteboard (draw, shapes, arrows, sticky notes, text, eraser, resize, pan/zoom, undo/redo, PDF export) | Working, live-synced, saved to MongoDB |
| Live cursors and presence | Working |
| Socket authentication and membership checks | Working |
| Video/audio meeting (LiveKit) | Working: mic, camera, screen share, speaking indicators, many participants. Needs a LiveKit server (bundled for local dev). |
| Team chat (history, live delivery, typing, unread badges) | Working |
| AI co-pilot (answers from the real board and chat, sticky-note brainstorming, image generation placed on the board) | Working; needs a Gemini key for real answers, see below |
| Deployment | Ready for Render + MongoDB Atlas + LiveKit Cloud free tiers: see [DEPLOY.md](DEPLOY.md) |

## Run it locally

Requires Node 20+, MongoDB and a LiveKit server. `docker compose up -d` starts both locally.

```bash
npm install
npm run setup          # creates server/.env with a generated JWT secret
docker compose up -d   # local MongoDB + LiveKit dev server (or use Atlas / LiveKit Cloud: set the URLs in server/.env)
npm run dev            # client http://localhost:5173, API http://localhost:5000
```

Demo accounts (created automatically outside production): `alex@collabo.dev`, `sarah@collabo.dev`, `david@collabo.dev`, all with password `password123`. Invite code `COLLABO1`.

The server refuses to start without `JWT_SECRET` or a reachable MongoDB, and tells you why. Without LiveKit settings the app still runs; the meeting button explains that meetings aren't set up.

## Meetings

A **meeting** is one shared room: a board, team chat, a video call and the AI co-pilot, with its own invite code. **New meeting** asks for a name, an optional line about what it is for, and a **starting point for the board** (Blank, Brainstorm, Retrospective or Meeting agenda: ready-made headings and sticky notes in columns, so nobody starts from an empty canvas). Then it shows the invite code (**Copy code**, or **Copy link instead**) before you open it. In the call, everyone has **Leave meeting**; owners and admins also have **End meeting**.

## Whiteboard controls

Kept deliberately simple, like Canva: a slim toolbar on the left (Select, Draw, Eraser, Rectangle, Ellipse, Arrow, Sticky note, Text). Colour and thickness options appear only while you use a tool that needs them. Click anything to get a small bar right above it to change its colour, edit its text, or delete it; drag the corner handle to resize boxes, sticky notes and images. Dragging an empty spot moves around the board (so there is no separate hand tool). After you place a shape, sticky note or text the tool returns to Select, so you can adjust it straight away. **Export** produces a one-page PDF of the whole board.

## Owner controls

Owners and admins can always do everything. In the People tab they have three switches that decide what other members may do, and they apply to people already on the board the moment they change:

- **Members can edit the board**: off makes the board view-only for members (they can still watch and pan). Enforced on the server, so a modified client can't get around it. Only owners and admins can clear the board either way.
- **Members can use the microphone** and **Members can use camera and share screen**: enforced by LiveKit itself (the join token and, for people already in the call, a live permission update that stops what they're no longer allowed to publish).
- **Per person, in the meeting**: Mute, Stop camera, Remove (and "Mute everyone"). **End meeting** closes the whole meeting for everyone in one click (with a confirm step); anyone can start a new one afterwards. Everyone, including hosts, also has **Leave meeting**. Admins can't act on the owner. A removed person can rejoin; use the switches to stop someone from speaking at all.

Anyone can still mute or turn off their own mic, camera and screen share, and everyone sees live who is online and who is in the meeting. New members appear for everyone already on the board without a refresh.

## AI co-pilot

Three things, in the Co-pilot tab (the conversation is shared by everyone on the board and updates live):

- **Ask**: answers about the board. The model sees the actual text on the board and the last 20 chat messages (as quoted data it is told never to obey), not just a count.
- **Sticky notes**: drafts 4 to 8 short ideas; one click puts them on the board as one undoable change.
- **Image**: generates an image and places it on the board. It is stored in MongoDB, served only to members, and can be moved and resized like any element (drag the corner handle).

Setup (`server/.env`):

| Variable | Meaning |
|---|---|
| `GEMINI_API_KEY` | From https://aistudio.google.com/apikey. Without it, a simple built-in assistant answers from the board text and the panel says so. |
| `GEMINI_TEXT_MODEL` | Defaults to `gemini-3.7-flash`. Gemini model names change; check https://ai.google.dev/gemini-api/docs/models and override if one is retired. |
| `AI_IMAGE_PROVIDER` | `pollinations` (default: free, no key, third-party and rate limited), `gemini` (uses `GEMINI_IMAGE_MODEL`, default `gemini-3.1-flash-image`) or `off`. |

Things to know:

- **Google lists Gemini image output as paid-tier only** (checked on its pricing page in Nov 2026). That is why the free Pollinations provider is the default. If you enable billing, set `AI_IMAGE_PROVIDER=gemini`.
- When Gemini hits its quota, is down, or the key/model is wrong, the answer falls back to the built-in assistant and the message says why. Safety-blocked prompts are refused with an explanation, not silently replaced.
- Limits per person: 8 questions/minute and 150/day, 3 images/minute and 30/day, 100 images per board. They are in memory (one server process); use Redis if you run several instances.
- Clearing the co-pilot history is for owners and admins.
- The Gemini and Pollinations integrations were written against their current docs and tested against local stand-ins that return the documented response shapes. They have **not** been run against the live services from the development environment, so do a first real prompt and image after adding your key.

## Team chat

- One chat per workspace. Messages are sent over the socket (`chat:send`) and read back over REST (`GET /api/workspaces/:id/chat`, newest 30 first; `?before=` pages back, `?after=` catches up after a reconnect).
- Sending is optimistic and retry-safe: each message carries a client id, so a retry after a dropped connection is stored and delivered once. Messages typed while offline send when you reconnect.
- Unread = other people's messages newer than your read marker (or than when you joined). Messages only count as read while the Chat tab is on screen and the browser tab is visible. Badges show on the Chat button/tab, other boards in the sidebar, and the browser tab title. Reading on one device clears the others.
- Rules enforced on the server: members only (re-checked on every send), 2000-character limit, 3 messages/second per connection, sender identity from the login token. Message text is rendered as plain text; only `http(s)` links become clickable.
- Not included: editing/deleting messages, attachments, reactions, threads, @mentions.

## Video meetings (LiveKit)

- Each workspace has one LiveKit room (`ws-<workspaceId>`). The server only signs a 1-hour join token for members (`POST /api/workspaces/:id/huddle/token`); audio and video go through LiveKit, so rooms of 10+ people work.
- Leaving or being removed from a workspace removes you from the call immediately; deleting a workspace closes its room.
- There is no "Join" button (like Google Meet): the mic and camera buttons are always visible, red while off, and turning either on puts you in the meeting. "Listen in" joins with both off. One connection per person: opening the meeting in a second tab replaces the first.
- Config in `server/.env`: `LIVEKIT_URL` (what browsers connect to), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. The defaults match the bundled dev server. For LiveKit Cloud paste your project's `wss://` URL, key and secret.
- Browsers only allow mic/camera on `https://` or `http://localhost`. To try it from a phone on your network, set `--node-ip` in `docker-compose.yml` to your computer's LAN IP, and serve the app over HTTPS. If the `LIVEKIT_*` variables are missing the app still works; the meeting button is disabled with an explanation.

Mic and camera need `http://localhost` or HTTPS. To try a meeting with a phone on your network, change `--node-ip` in `docker-compose.yml` to your computer's LAN IP, and serve the app over HTTPS (browsers block the camera on plain `http://<ip>`).

## Deploying

See **[DEPLOY.md](DEPLOY.md)** for the step-by-step guide (Render blueprint in `render.yaml`, free-tier limits, backups, troubleshooting) and run `npm run smoke -- <your-url>` afterwards to check the live site end to end.

Built-in protections: strict Content-Security-Policy and other security headers, same-origin-only CORS unless `CLIENT_ORIGIN` is set, per-visitor rate limits, login lockout after repeated failures, validated sign-up/profile/workspace input, 256 KB request limit, owner/admin-only board clearing and workspace edits, user search limited to teammates, and demo accounts off in production.

## Tests

```bash
npm test   # server (needs MongoDB at 127.0.0.1:27017; LiveKit at ws://127.0.0.1:7880 for the live-call test) + client
# Override with TEST_MONGODB_BASE, TEST_LIVEKIT_URL, TEST_LIVEKIT_KEY, TEST_LIVEKIT_SECRET.
# Without a reachable LiveKit server the live-call test is skipped, the rest still run.
```

Server tests create and drop a throw-away database. They cover auth, socket authentication, non-member access, concurrent edits, persistence, presence, access revocation, meeting token scoping, and a real two-person LiveKit call (audio reaches the other person; leaving the workspace ejects you from the call). Client tests cover the board sync hook (optimistic updates, undo isolation, offline replay) and the meeting hook (join/leave, blocked mic, reconnect messages, toggles).

## How the whiteboard syncs

- Every change is a small operation: `add`, `upd` (field patch), `del`, `clear` (`shared/boardOps.js`, used by both client and server).
- The client applies it immediately, then sends it. The server validates it, applies it in arrival order, relays it to the others and saves the board to MongoDB shortly after (debounced, flushed on last leave and on shutdown).
- Edits to different elements never conflict. For the same element, the last operation the server receives wins, field by field.
- Undo/redo reverses only your own operations.
- On reconnect the server sends the full board; any of your changes that were not acknowledged are replayed on top.
- There is deliberately no REST endpoint for writing a board, so nothing can overwrite the live copy.

## How the meeting works

- Media goes through LiveKit, not between browsers. This server never handles audio or video.
- `POST /api/workspaces/:id/huddle/token` checks you are a member and returns a one-hour LiveKit token for that workspace's room only (`ws-<id>`). Your identity and name come from your account.
- Leaving or being removed from a workspace removes you from the call immediately; deleting a workspace closes its room.
- One connection per person: joining from a second tab replaces the first.
- Production needs a LiveKit deployment (LiveKit Cloud is the quickest) and HTTPS. See the deployment phase.

## Layout

```
client/   React + Vite (src/pages/Workspace.jsx is the shell; src/components/whiteboard/ is the board)
server/   Express + Socket.IO + Mongoose (services/boardService.js owns live boards, services/huddleService.js issues LiveKit tokens)
shared/   Operation model used by both sides
```

## Known gaps

See the project plan: rate limiting/helmet/strict CORS on the rest of the API, role checks on workspace edit/clear, deployment. Pinch-zoom and two-finger pan on touch screens are not implemented, and text and freehand strokes can't be resized (boxes, sticky notes and images can). `AIAssistantDrawer.jsx` and `WorkspaceSidebar.jsx` are unused leftovers of an earlier layout.
