import { SITE_URL } from "@/lib/site";

export const NOT_FOUND_MARKDOWN = `# 404: Page not found

There is no page at this address on ${SITE_URL}. Check the URL, or start from one of these:

- [Home](${SITE_URL}/index.md): what Amie is and how to get it
- [MCP server and API docs](${SITE_URL}/mcp.md)
- [llms.txt](${SITE_URL}/llms.txt): overview for agents
- [Sitemap](${SITE_URL}/sitemap.xml): every page
`;
