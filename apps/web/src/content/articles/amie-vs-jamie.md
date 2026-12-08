# Amie vs. Jamie (2026): On-Device Mac Transcription vs. EU Cloud Meeting Intelligence

You want AI meeting notes, not an awkward *"AI Notetaker has joined the meeting"* bot crashing your client calls. Both **Amie** and **Jamie** belong on your shortlist.

On the surface, the two apps look remarkably alike. Both are native **Tauri 2** desktop apps without a heavy Electron wrapper. Both capture your microphone and system audio directly from your computer, so no extra participant ever appears in Zoom, Google Meet, Microsoft Teams, or Slack. You also get strong privacy guarantees and MCP support for Claude in both apps.

Once you look past the bot-free pitch, though, the two tools take opposite bets on where your meetings should live.

- **Amie** is a **free, local-first macOS app** that runs speech recognition directly on your Apple Silicon chip. Your audio stays on your Mac, you never create an account, and speaker names appear live from your call apps. A built-in local MCP server connects your archive straight to Claude Code, Cursor, or Codex.
- **Jamie** is a **paid, EU-hosted meeting intelligence platform** built for cross-platform teams and regulated enterprises. It streams your audio to European cloud servers, then layers on calendar autopilot, pre-meeting briefings, a live in-call Sidekick, and 24 workplace connectors. It also backs that up with formal compliance certifications (ISO 27001, GDPR, and DORA).

If you are deciding between the two, here is where each app shines and where you will hit trade-offs.

---

## 1. TL;DR Verdict & At-a-Glance Comparison

**Choose Amie if** you use an Apple Silicon Mac (macOS 15+) and hold meetings in European languages. You get true offline transcription with zero subscription, instant speaker names in Zoom, Teams, Slack, and Meet, and free local MCP access for Claude, Cursor, or Codex.

**Choose Jamie if** your team uses Windows or mobile apps, or you need 80+ languages beyond Europe. It is also the clearer pick when you want calendar autopilot, native CRM sync, shared workspaces, or enterprise compliance paperwork like ISO 27001, DORA, SSO, and RBAC.

| Dimension | Amie (`v0.7.0`) | Jamie (Nov 2026) |
| --- | --- | --- |
| **Core architecture** | Local-first macOS app (on-device ASR + local SQLite) | EU cloud platform (cloud STT/LLM + desktop/web/mobile apps) |
| **Pricing** | **\$0 / €0** (unlimited; optional BYOK API keys for summaries) | Free (10 notes/mo, 30m max) · Plus €21/\$24 · Pro €39/\$46 · Team €33/\$37/seat (annual) · Enterprise custom |
| **Bot-free capture** | Yes (local mic + Core Audio system tap) | Yes (local mic + system audio) |
| **Where audio goes** | Never leaves your Mac; never saved to disk | Streamed to EU cloud (AWS Frankfurt); deleted after transcription *(except optional Speaker Clips)* |
| **Platforms** | macOS 15+ (Apple Silicon only) + Chrome/Brave Meet extension | macOS 14.2+ (Universal), Windows, Web, iOS, Android |
| **Languages** | 25 European languages (auto-detect or manual lock) | 80+ documented languages (marketed as 99+) + custom vocabulary |
| **Speaker naming** | Live app signals (Zoom, Teams, Slack via Accessibility; Meet via extension) — no voiceprints | Post-call Speaker Clips + Voice Memory (works across all apps & in-person) |
| **Calendar & autopilot** | Manual start/stop (`⌘N` / `⌘⌫`); no calendar sync yet | Google, Outlook & Exchange EWS sync; Auto-start countdown + Auto-stop |
| **AI & MCP** | BYOK summaries (xAI, OpenAI, Gemini) + **free local stdio MCP** (incl. live call snapshot) | Ask Jamie, Sidekick, Briefings, Agentic Workflows, **cloud MCP (Pro+)**, REST API, Webhooks |
| **Compliance & teams** | Single-user local app; no accounts, no enterprise certs | Shared workspaces, ISO 27001, GDPR, DORA, SOC 2 Type II (pending), SSO/SCIM/RBAC/BYOK |

---

## 2. Privacy Model: "Never Leaves Your Mac" vs. "EU Cloud Compliance"

Both products lead with privacy, and both avoid injecting a third-party recording bot into someone else's meeting. Beyond that, they solve two very different threat models.

### Amie: Local-first, zero vendor custody

Amie works without a cloud server or a user account.

Your speech recognition runs locally on Apple Silicon using **NVIDIA Nemotron Unified ASR 0.6B** (CoreML INT8). Amie transcribes audio in memory as people talk, and it never saves recordings to disk. When a call ends, only text remains.

Your transcripts, speaker labels, meeting titles, context notes, and summaries live in a local SQLite database on your Mac (`~/Library/Application Support/com.pavel.amie/meetings.db`). Since everything stays on disk, you control your own backups and no vendor can inspect your notes.

Optional AI summaries stay off until you turn them on. When you paste your own **xAI**, **OpenAI**, or **Google Gemini** API key in Settings, your Mac sends the transcript directly to that provider over HTTPS. Your meeting text never passes through Amie's servers.

Release builds do collect anonymous product telemetry—app opens, meeting counts, durations, macOS version, chip architecture, and RAM—which you can disable anytime under **Settings → Privacy**. That telemetry tracks app health only, so your audio, transcripts, titles, and personal details stay untouched.

### Jamie: Certified EU cloud built for regulated teams

Where Amie keeps everything on your laptop, Jamie processes meetings in a tightly governed European cloud built for corporate procurement.

All storage and processing remain inside the **EEA, Switzerland, and the UK** (primarily AWS Frankfurt), even on the Free plan. Your audio streams to EU servers for transcription and gets deleted once processing finishes. The only exception is a few seconds per voice if you turn on optional **Speaker Clips** for voice memory.

Jamie also enforces strict zero-training contracts across its own stack and upstream model providers like OpenAI and Anthropic. Your meeting content is never used to train AI models, and you get the third-party audits that procurement teams in finance and law require.

Jamie is independently **ISO 27001** certified, **GDPR** compliant, and aligned with **DORA** (with a DORA addendum for financial institutions, while SOC 2 Type II is pending). Every connection uses TLS 1.2 in transit and AES-256 at rest. On Enterprise, your IT team can add **BYOK/CMEK** encryption via Google Cloud KMS, **SAML 2.0 SSO**, **SCIM** provisioning, granular **RBAC**, audit logs, IP allowlisting, and custom retention rules.

![Amie data flow: microphone and system audio go to NVIDIA Nemotron on your Mac, then to a local SQLite database. Claude, Cursor or Codex read it over local stdio with no network port. Optionally it is sent with your own key to OpenAI, Gemini or xAI.](/images/articles/data-flow-amie.svg)
![Jamie data flow: microphone and system audio go to speech recognition and language models in the EU cloud (AWS Frankfurt), then to EU workspace storage, which connects to CRMs, Claude, ChatGPT and workflows through cloud MCP, connectors and an API.](/images/articles/data-flow-jamie.svg)

### The privacy trade-off

If you want **individual zero-trust privacy**, Amie goes further. You can transcribe offline, keep raw audio off every external server, and avoid handing any vendor custody of your archive.

If you need to **pass corporate InfoSec and legal review**, Jamie is built for that gauntlet. Private equity, M&A, banking, and legal teams need signed DPAs, company-wide retention controls, and ISO 27001 or DORA compliance—paperwork a single-user local app does not provide.

---

## 3. Capture, Live Transcripts & Language Support

### Starting, stopping, and staying in control

Amie keeps recording explicit and keyboard-first. Press `⌘N` to start and `⌘⌫` to stop. Amie captures your microphone (`User`) and macOS system audio (`Remote`) in two separate streams, then writes a live transcript on screen in roughly 1.1-second chunks as people talk.

If you mute yourself inside Google Meet with Amie's browser extension installed, Amie feeds silence instead of your mic. Your off-call comments and room noise never leak into the transcript. If you want meetings to record automatically without hitting a shortcut, Amie cannot do that yet.

Jamie takes the opposite approach and puts capture on autopilot. Once you connect Google Calendar, Microsoft Outlook, or on-premises Exchange Server (Enterprise), Jamie watches your schedule alongside your microphone activity. When a meeting starts, a brief countdown appears so you can cancel with one click if you want to skip that call.

When the conversation winds down and goes silent—configurable from 30 seconds to 5 minutes—**AutoStop** ends the recording automatically. You can also start calls right from the macOS menu bar (*Join & Start Jamie*) or rely on offline device-scheduled reminders. To handle legal notice without a bot, Jamie can email attendees a GDPR recording notice 10 minutes to 48 hours ahead of time, or post a compliance notice directly into the meeting chat when recording begins.

### Speed: instant local text vs. post-call processing

Because Amie transcribes locally as the call happens, your full, speaker-labeled transcript is ready the second you hit Stop. If you have a BYOK summary key saved, Amie generates your title and summary for calls 5 minutes or longer right away—usually in seconds.

Jamie displays a live transcript inside its **Sidekick** window during the meeting, then runs a four-stage cloud pipeline (*Transcribing → Speaker Matching → Writing Summary → Creating Tasks*) once you stop. Per Jamie's docs, full post-meeting notes typically take **5–10 minutes** depending on call length.

### Languages & accuracy

Language coverage is one of the sharpest technical dividers between the two apps.

Amie runs **25 European languages** inside a single ~602 MB local model, so switching languages never requires extra downloads. Auto-detect runs by default for bilingual or code-switching calls, and you can lock a specific language in Settings to sharpen accuracy on accents or short opening words. On Amie's golden benchmark, local transcription scores **4.59% WER** on file audio and **4.95% WER** on clean system-audio end-to-end tests.

That local footprint comes with clear boundaries. If your team speaks European languages—from English and German to Czech, Polish, and Ukrainian—you are covered. If your calls include Japanese, Chinese, Korean, Arabic, or Hindi, or if you need a custom vocabulary glossary for niche jargon, Amie's local model won't cover you yet.

> **Full list of Amie's 25 local languages:** Bulgarian, Croatian, Czech, Danish, Dutch, English, Estonian, Finnish, French, German, Greek, Hungarian, Italian, Latvian, Lithuanian, Maltese, Polish, Portuguese, Romanian, Russian, Slovak, Slovenian, Spanish, Swedish, and Ukrainian.

Jamie casts a much wider net. Jamie supports more than 80 documented languages (marketed as 99+) across Europe, Asia, and the Middle East, and lets you set a separate summary language. You can also save **custom vocabulary terms** for product names and acronyms—50 terms on Free, Plus, and Pro, 100 on Team, and 250 on Enterprise.

---

## 4. Speaker Identification: Live App Signals vs. Voice Memory

Without a bot in the call, your desktop app only gets two audio feeds: your microphone and one mixed system-audio track containing everyone else. Figuring out *who* said each remote line is the hardest part of bot-free transcription. Amie and Jamie solve it in completely different ways.

### Amie: Live speaker names from the meeting app (zero voiceprints)

Amie reads who is actively speaking straight from the call app already open on your Mac. For **Zoom, Microsoft Teams, and Slack Huddles**, it uses the macOS Accessibility API to check the active speaker indicator in the meeting window—without recording your screen. For **Google Meet**, the lightweight **Amie for Google Meet** Chrome and Brave extension reads participant names, speaking level meters, and your mute button on `meet.google.com`, sending them strictly over localhost (`127.0.0.1`) during active calls.

Because those names come straight from the call UI, every speaker is labeled accurately on your very first call with them. You see names live as people talk, with zero post-call tagging and zero stored voice clips.

The catch is setup and app coverage. You need to approve macOS Accessibility for Zoom, Teams, or Slack, or install the browser extension for Google Meet. For in-person room conversations or unsupported apps like FaceTime and Discord, Amie falls back to `User` and `Remote`.

### Jamie: Post-call Speaker Clips & Voice Memory

Jamie identifies speakers through voice audio rather than app UI inspection. After a meeting finishes processing, you can listen to short **Speaker Clips** to label unfamiliar voices or link them to contacts in your **People** tab.

Once you label someone once, Jamie's **Voice Memory** recognizes their voice automatically in future meetings and applies their name across both the transcript and summary. If your privacy policy prohibits storing even short audio snippets, you can switch Speaker Clips and automatic speaker identification off in Preferences.

Jamie's approach shines whenever you step outside standard desktop video apps. It works in physical conference rooms, on the mobile app, and across any calling tool without Accessibility grants or browser extensions. The trade-off is extra post-call tagging on first-time calls with new clients or interview candidates, plus storing brief voice clips unless you opt out.

### Speaker identification at a glance

| Scenario | Amie | Jamie |
| --- | --- | --- |
| **First call with a brand-new client on Zoom / Meet / Teams / Slack** | Named automatically in real time | Needs manual post-call labeling via Speaker Clips |
| **Recurring calls with teammates** | Named automatically in real time | Recognized automatically via Voice Memory |
| **In-person meetings / mobile recordings** | `User` / `Remote` only (desktop only) | Supported via Voice Memory (laptop & mobile) |
| **Stored voiceprints or audio clips** | None | Optional short Speaker Clips (can be disabled) |
| **Setup required** | macOS Accessibility (Zoom/Teams/Slack) or Chrome/Brave extension (Meet) | None beyond normal audio capture |

---

## 5. Summaries, Notes & In-Meeting Assistance

Once the words are captured, the two apps diverge sharply in how much workflow they build around your notes.

### Amie: Minimal 3-tab notes with BYOK summaries

Amie keeps every meeting inside three clean tabs: **Summary**, **Context**, and **Transcript**.

Before or during a call, the **Context** tab (*"Brief Amie before the call"*) lets you jot down who is joining, what you want to decide, and any key background. Amie feeds those notes straight into the summary prompt so uncommon names are spelled right, and it exposes the same context to your MCP agents. If you run recurring calls, pressing `⌘⇧N` starts a **follow-up meeting** pre-seeded with the last call's title and summary.

Summaries are optional and use your own API key. Once you add a key in Settings, Amie automatically generates a 3–8 word title and a two-part Markdown summary—five decision-first **Executive Summary** bullets followed by a thematic **Full Summary** with bold speaker attribution—for any call 5 minutes or longer. Shorter calls skip auto-summarization to save tokens, though you can click **Generate** or **Regenerate** manually anytime. You can choose between **xAI** (`grok-4.6`, default with `reasoning_effort: "low"`), **OpenAI** (`gpt-4.1-mini`), and **Google Gemini** (`gemini-2.5-flash`).

You do give up a few heavier workspace features in exchange for that simplicity. You get one built-in summary format instead of custom templates, and there is no Tasks board, Tags system, desktop search bar, or in-app AI chat sidebar yet.

### Jamie: Full meeting workspace + live Sidekick

Jamie packs the entire pre-, during-, and post-meeting workflow inside its own interface.

Every finished meeting gives you four structured tabs: **Summary** (Executive plus topic-organized Full Summary), **Transcript**, **Tasks** (auto-extracted action items with assignees), and **Scratchpad** for your private in-call notes. You can choose from built-in **Templates** for standups, 1:1s, board meetings, or deal syncs, or write your own custom section instructions (1 custom template on Free, 3 on Plus, unlimited on Pro+, plus shared templates on Team and Enterprise). If a summary doesn't fit the format you want, switch templates afterward and Jamie rewrites it without touching the transcript.

Before scheduled calendar calls—external meetings by default, or every meeting if you prefer—Jamie prepares automatic **Briefings** pulling past discussions, attendee history, open tasks, and context from connected tools. You can read them on desktop, on mobile, or right inside your call.

During a live meeting, clicking the recording widget opens **Sidekick**. That side window displays your briefing, lets you toggle between your notes and a live transcript, and gives you an **Ask box** to query what was just said (*"Recap the last 5 minutes"* or *"What questions haven't I asked yet?"*). After the call, **Ask Jamie** lets you chat across one meeting or your entire archive, rewrite summaries live with Undo, and save personal **Skills**—persistent writing rules that shape Ask Jamie, Sidekick, and Briefings.

---

## 6. AI Agents, MCP & Integrations

If you spend your day inside Claude, Cursor, Codex, or a company CRM, how your meeting archive plugs into your stack matters just as much as transcription quality.

### MCP (Model Context Protocol): Free & local vs. Pro cloud

Both apps support MCP, and Amie's tool names deliberately mirror Jamie's schema. Once you look at how they run and what they cost, though, the two implementations couldn't be more different.

**Amie (`amie_mcp`)** ships free with the app. It runs as a standalone Rust **stdio** binary directly over your local `meetings.db`—no cloud sync, no OAuth flow, and no open network port. It even works when Amie's window is closed, and **Settings → MCP** gives you copy-paste setup snippets for **Claude Code**, **Cursor**, and **Codex**.

Two details make Amie's MCP stand out for power users. First, `get_live_meeting` lets Claude or Cursor read an ongoing call while you are still in it—something Jamie's MCP does not document. Second, you get code-level protection against prompt injection, since meeting transcripts are untrusted input from whoever spoke on the call. Reads run on a strict `SQLITE_OPEN_READ_ONLY` connection, transcripts are immutable, hard deletes do not exist, and live meetings reject all writes. You can also launch it with `--read-only`, and Amie's summary renderer strips links, images, and HTML so agent-written notes can never exfiltrate data on render.

Today's Phase 1 toolset covers listing, reading, paged transcripts, keyword search across the last 6 months, live snapshots, metadata/summary updates, and reversible archiving (`list_meetings`, `get_meeting`, `get_meeting_transcript`, `search_meetings`, `get_live_meeting`, `update_meeting`, `archive_meeting`, `unarchive_meeting`, and `get_account_info`). Tasks, tags, and templates are specced for Phase 2 once those tables land in the app.

**Jamie's cloud MCP** unlocks on **Pro (€39/\$46 mo annual), Team, and Enterprise**—it is not included on Free or Plus. If you use **Claude** or **ChatGPT**, Jamie offers one-click directory connectors, alongside custom MCP setup for **Cursor**, **Windsurf**, and **Microsoft Copilot**. Any connected client can search your hosted workspace, pull past decisions, and inspect tasks within your account permissions.

### Connectors, Agentic Workflows & APIs

You will not find a long list of native connectors inside Amie. Other than the Google Meet extension and your BYOK keys, you won't find native CRM, Notion, Slack, or Linear connectors, a REST API, or webhooks. The bet is straightforward: your MCP-connected AI agent already bridges your meetings to the rest of your tools.

Jamie goes all-in as a workplace automation hub. It includes **24 native connectors** that work across Ask Jamie, Sidekick, Briefings, and Workflows—covering mainstream tools like Salesforce, HubSpot, Pipedrive, Attio, Dynamics 365, Notion, Linear, Jira, GitHub, Asana, Slack, and Microsoft 365. You also get direct note sync to Google Docs, Notion, and OneNote even on the Free plan, plus specialized private-equity and deal-flow connectors like **Affinity, DealCloud, Carta, and Ezekia**.

On top of those connectors, Jamie's **Agentic Workflows** (in Preview) let you describe post-meeting automations in plain English inside chat—like logging call summaries to HubSpot or creating follow-up tasks after external calls. You decide whether each workflow writes automatically or pauses in **Ask me first** mode so you can review and approve every action, and Team or Enterprise admins can roll out workspace-wide workflows. Developers on Pro and above also get a **REST API (Beta)** with personal and workspace API keys (100 requests/min) plus real-time **Webhooks** (up to 3 personal and 5 workspace endpoints, including a Make.com guide).

---

## 7. Platforms, Deployment & Team Collaboration

| Capability | Amie | Jamie |
| --- | --- | --- |
| **macOS** | Apple Silicon only, **macOS 15.0 (Sequoia)+** | Universal (Apple Silicon + Intel), **macOS 14.2+** |
| **Windows** | Not supported | Supported (with Microsoft Intune enterprise deployment) |
| **Web workspace** | None (local app only) | Full web app (`app.meetjamie.ai`) |
| **Mobile (iOS & Android)** | Not supported | Supported (in-person recording, briefings, Ask AI; no phone-call recording or mobile note editing) |
| **Team sharing & workspaces** | Single-user only | Email sharing (summary only) & public links on all plans; shared team workspaces, tags & templates on Team/Enterprise |
| **Enterprise IT & governance** | None | macOS `.pkg` & Intune deployment, dedicated builds, SAML SSO, SCIM Directory Sync, RBAC, audit logs, IP allowlist |

If you work solo on a modern Apple Silicon Mac, Amie's tight platform scope pays off in speed and simplicity. You install a signed, notarized DMG with automatic GitHub Releases updates (a sandboxed Mac App Store build is planned), and you are ready to go.

Once your team includes Windows laptops, Intel Macs, or people recording in-person client lunches from an iPhone or Android phone, Jamie is the only option of the two that covers everyone. Jamie also brings shared team workspaces, shared tags and templates, Microsoft Intune and macOS `.pkg` deployment guides, and full Enterprise identity controls (SAML SSO, SCIM, RBAC, and audit logs).

---

## 8. Pricing & Real Total Cost

Pricing below is verified as of November 2026. Jamie's annual billing saves 17% compared to paying monthly.

| Plan | Monthly (EUR / USD) | Annual (EUR / USD) | Notes / mo | Max call length | MCP & CRM integrations |
| --- | --- | --- | --- | --- | --- |
| **Amie (Core + MCP)** | **€0 / \$0** | **€0 / \$0** | **Unlimited** | **Unlimited** | **Local MCP included** (no native CRM) |
| **Amie + BYOK Summaries** | \$0 to Amie *(API usage only)* | \$0 to Amie *(API usage only)* | Unlimited | Unlimited | Pay OpenAI / Gemini / xAI directly |
| **Jamie Free** | €0 / \$0 | €0 / \$0 | 10 | 30 min | Google Docs, Notion, OneNote only |
| **Jamie Plus** | €25 / \$29 | €21 / \$24 | 20 | 2 hours | Google Docs, Notion, OneNote only |
| **Jamie Pro** | €47 / \$55 | €39 / \$46 | Unlimited | 5 hours | **Cloud MCP**, CRMs, API & Webhooks |
| **Jamie Team** | €39 / \$45 / seat | €33 / \$37 / seat | Unlimited | 5 hours | Everything in Pro + shared workspace |
| **Jamie Enterprise** *(10+)* | Custom | Custom *(annual)* | Unlimited | 5 hours | Everything in Team + SSO/SCIM/RBAC/BYOK |

When you compare real-world total cost, three details jump out.

First, **Jamie's Free and Plus tiers lock your notes if you hit a cap.** Every recorded call costs one credit regardless of length. If you pass 10 meetings a month or 30 minutes on Free—or 20 meetings or 2 hours on Plus—Jamie locks the generated notes until you upgrade.

Second, **getting unlimited calls and Claude MCP creates a \$550+/year gap for solo Mac users.** On Jamie, unlimited notes and MCP start on **Pro**, which runs **€468/year (\$552/year)** billed annually or **€564/year (\$660/year)** month-to-month. On **Amie**, unlimited local transcription and local MCP cost **\$0**. Even if you summarize 30 to 50 hour-long meetings a month using your own `gpt-4.1-mini`, `gemini-2.5-flash`, or `grok-4.6` API key, direct API costs usually stay at a few cents per call—often under \$5–\$15 for the entire year.

Third, **Jamie Team is cheaper per seat than individual Pro.** If you are buying for a group, Jamie Team (€33 / \$37 per seat/month annually) costs less per person than solo Pro (€39 / \$46) while adding shared workspaces, shared templates, and admin controls. Keep in mind that subscriptions bought through Apple's App Store only cover individual Plus and Pro, so teams need direct billing.

---

## 9. Who Should Choose Which?

**Choose Amie if** you use an Apple Silicon Mac (macOS 15+) and meet in any of the 25 European languages. It is the sharper fit when you want true local-first privacy with zero vendor accounts, automatic first-call speaker names in Zoom, Meet, Teams, and Slack without stored voice clips, and free local MCP for Claude Code, Cursor, or Codex—all for \$0 plus pennies in optional BYOK summary tokens.

**Choose Jamie if** you need Windows, Intel Mac, or mobile apps for in-person recording, or if your team works across 80+ languages and needs custom vocabulary. It is also the right pick when you want hands-off calendar autopilot, pre-meeting briefings, custom templates, an in-call Sidekick, native CRM and deal-flow workflows, or formal compliance like ISO 27001, DORA, SSO, SCIM, and RBAC.

---

## 10. Frequently Asked Questions

### Does either Amie or Jamie send a bot into Zoom, Google Meet, or Microsoft Teams?
No. Both apps run locally on your computer and capture microphone and system audio directly, so no virtual participant ever joins your call roster.

### Which app is more private: Amie or Jamie?
They deliver two different kinds of privacy. **Amie** keeps speech recognition and meeting storage entirely on your Mac, so no audio or transcript ever touches Amie's servers (optional BYOK summaries go straight from your Mac to OpenAI, Google, or xAI). **Jamie** processes meetings in EU-hosted cloud infrastructure (AWS Frankfurt) with zero-training contracts, post-transcription audio deletion, and third-party certifications (**ISO 27001**, **GDPR**, **DORA**, plus Enterprise BYOK/CMEK and RBAC). For zero-cloud personal privacy, Amie goes further; for regulated corporate compliance, Jamie brings the audits and admin controls.

### Can I connect both Amie and Jamie to Claude via MCP?
Yes. **Amie** includes a free, local stdio MCP server (`amie_mcp`) for Claude Code, Cursor, and Codex, including `get_live_meeting` for calls in progress. **Jamie** offers cloud MCP with directory integrations for Claude and ChatGPT (plus Cursor, Windsurf, and Copilot) starting on **Pro (€39/\$46 mo annual)**, **Team**, and **Enterprise**.

### Is Amie really free, and what do summaries actually cost?
Yes. Unlimited on-device transcription, live speaker attribution, local SQLite storage, and the local MCP server are completely free with no account and no time limits. Summaries are optional and use your own **xAI**, **OpenAI**, or **Google Gemini** API key, billed directly by that provider at standard token rates—typically a few cents per meeting.

### Can I use Amie on Windows, Intel Macs, or iPhone?
No. Amie currently requires an **Apple Silicon Mac (M1 or newer) running macOS 15 (Sequoia) or later**. If you need Windows, Intel Mac, or iOS and Android support, **Jamie** covers all of them.
