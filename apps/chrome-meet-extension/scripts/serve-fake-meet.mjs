/** Amie for meetings — static fake Google Meet and fake Cal.com/Daily pages for DEV. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const meetHtml = await readFile(join(root, "fake-meet/index.html"));
const dailyHtml = await readFile(join(root, "fake-daily/index.html"));
const port = 47921;
const meetPath = "/abc-defg-hij";
const dailyPath = "/daily/cal-test-room?embHref=https%3A%2F%2Fapp.cal.com%2Fvideo%2Ffake-cal-room";

createServer((request, response) => {
  const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
  if (pathname === "/") {
    response.writeHead(302, { location: meetPath });
    response.end();
    return;
  }
  const body = pathname.startsWith("/daily") ? dailyHtml : meetHtml;
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
  });
  response.end(body);
}).listen(port, "127.0.0.1", () => {
  console.log(`Fake Google Meet:   http://127.0.0.1:${port}${meetPath}`);
  console.log(`Fake Cal.com/Daily: http://127.0.0.1:${port}${dailyPath}`);
});
