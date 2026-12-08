import { ARTICLES, articlePath } from "@/content/articles";
import { FAQ_ALL } from "@/content/faq";
import { MCP_CLAUDE_CODE } from "@/content/mcp";
import { MIN_MACOS_MAJOR, RELEASES_PAGE } from "@/lib/platform";
import { GITHUB_URL, SITE_URL, markdownPath } from "@/lib/site";

/** Markdown version of the home page. Section copy follows the landing components. */
export function homeMarkdown(): string {
  const articles = ARTICLES.slice(0, 3)
    .map((a) => `- [${a.title}](${SITE_URL}${markdownPath(articlePath(a.slug))}) (${a.date}): ${a.description}`)
    .join("\n");
  const faq = FAQ_ALL.map(({ question, answer }) => `### ${question}\n\n${answer}`).join("\n\n");

  return `# Amie: live meeting transcripts without a bot in the call

Amie transcribes your Mac’s audio live in 25 European languages. Meetings stay local and connect directly to Claude.

[Download free for Mac](${RELEASES_PAGE}). Free, no account needed, macOS ${MIN_MACOS_MAJOR}+ on Apple Silicon.

## Privacy first: no audio leaves your Mac

Speech recognition runs directly on your Mac’s chip in 25 European languages as people speak. Your call stays on your machine, and Amie stores only the text. This is the default: cloud transcription is optional and uses your own API key.

## Speaker names from Zoom, Meet, Teams and Slack

Amie detects who is speaking automatically, so every line in your transcript and summary is labeled with the right person. Google Meet needs the Amie browser extension.

## Summaries that track decisions

Hit Stop and Amie summarizes the call with each speaker tied to their decisions and next steps. Summaries are optional and use your own OpenAI, Gemini, or xAI key.

## Ask Claude about any past meeting

Connect Claude (or any MCP client like Cursor or Codex) to Amie’s local MCP server to search past calls and pull out decisions. Your archive stays on your Mac instead of syncing to our servers.

\`\`\`bash
${MCP_CLAUDE_CODE}
\`\`\`

## Frequently asked questions

${faq}

## Latest articles

${articles}

## More

- [MCP server and API docs](${SITE_URL}/mcp.md)
- [Support](${SITE_URL}/support.md)
- [Articles](${SITE_URL}/articles.md)
- [Privacy Policy](${SITE_URL}/privacy.md)
- [Terms](${SITE_URL}/terms.md)
- [Source code](${GITHUB_URL})
`;
}
