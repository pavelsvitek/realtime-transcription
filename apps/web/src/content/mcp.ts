/**
 * Public facts about the Amie MCP server. A test keeps the tool names in step with
 * apps/amie/src-tauri/src/mcp/mod.rs.
 */
export const MCP_COMMAND = "/Applications/Amie.app/Contents/MacOS/amie_mcp";

export const MCP_CLAUDE_CODE = `claude mcp add amie -- ${MCP_COMMAND}`;

export const MCP_CURSOR_CONFIG = JSON.stringify(
  { mcpServers: { amie: { command: MCP_COMMAND } } },
  null,
  2,
);

export const MCP_CODEX_CONFIG = `[mcp_servers.amie]\ncommand = "${MCP_COMMAND}"`;

export type McpTool = {
  name: string;
  description: string;
  /** Edits a meeting, so it is not offered in read-only mode. */
  writes?: boolean;
};

export const MCP_TOOLS: readonly McpTool[] = [
  { name: "list_meetings", description: "List meetings, newest first. Finished, non-archived meetings by default." },
  { name: "search_meetings", description: "Keyword search across meetings, covering the last 6 months by default." },
  { name: "get_meeting", description: "One meeting: summary, context, participants and a transcript preview." },
  { name: "get_meeting_transcript", description: "Page through the full transcript of a meeting." },
  { name: "get_live_meeting", description: "The meeting being transcribed right now, if there is one." },
  { name: "update_meeting", description: "Change a finished meeting’s title, context or summary.", writes: true },
  { name: "archive_meeting", description: "Hide a meeting from default lists and search. Nothing is deleted.", writes: true },
  { name: "unarchive_meeting", description: "Restore an archived meeting.", writes: true },
  { name: "get_account_info", description: "Which Amie database the server opened." },
  {
    name: "report_feedback",
    description:
      "Lets the AI tool report something the server could not do. Sent to us only if Amie’s analytics are on.",
  },
];
