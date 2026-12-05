import { MIN_MACOS_MAJOR } from "@/lib/platform";

/** FAQ text, shared by the page, its JSON-LD and the Markdown version. */
export const SUPPORTED_LANGUAGES = [
  "Bulgarian",
  "Croatian",
  "Czech",
  "Danish",
  "Dutch",
  "English",
  "Estonian",
  "Finnish",
  "French",
  "German",
  "Greek",
  "Hungarian",
  "Italian",
  "Latvian",
  "Lithuanian",
  "Maltese",
  "Polish",
  "Portuguese",
  "Romanian",
  "Russian",
  "Slovak",
  "Slovenian",
  "Spanish",
  "Swedish",
  "Ukrainian",
] as const;

export const FAQ = {
  bot: {
    question: "Does a bot join my call?",
    answer:
      "No. Amie listens directly on your Mac — your microphone and the audio your Mac plays. Nobody else on the call sees an extra participant or bot.",
  },
  apps: {
    question: "Which meeting apps does Amie work with?",
    answer:
      "Any app that plays audio on your Mac — Zoom, Google Meet, Microsoft Teams, Slack, FaceTime, Discord, or browser calls. Zoom, Teams, Meet, and Slack also get automatic speaker labels.",
  },
  account: {
    question: "Do I need an account or an API key?",
    answer:
      "No account is needed, and live transcription runs right on your Mac with no API key. For automatic AI summaries, add your own OpenAI, Google Gemini, or xAI key in Settings. Or ask Claude to write them through Amie’s local MCP server, with no key in Amie. Claude then sends what it reads to Anthropic.",
  },
  storage: {
    question: "Where are my meetings and audio stored?",
    answer:
      "Meetings are stored in a local database on your Mac, and we never get a copy. Amie doesn’t save audio recordings. If you turn on cloud transcription or AI summaries, audio or transcripts go to the provider you choose.",
  },
  speakers: {
    question: "How does speaker detection work without a bot?",
    answer:
      "For Zoom, Teams, and Slack, Amie reads who is speaking from the meeting window via macOS Accessibility. For Google Meet, our Chrome/Brave extension sends names directly to Amie on your Mac.",
  },
  claude: {
    question: "How can I use my meetings in Claude?",
    answer:
      "Amie includes a built-in local MCP server for Claude (and other MCP tools like Cursor or Codex). Search past meetings and pull out decisions while your archive stays on your Mac.",
  },
};

export const FREE_QUESTION = "Is it really free?";
export const FREE_ANSWER =
  "Yes, the app works offline with an AI model from NVIDIA. You don’t have to pay anything and there is no subscription.";
export const LANGUAGES_QUESTION = "Which languages are supported?";
export const LANGUAGES_ANSWER = `Amie automatically detects and transcribes ${SUPPORTED_LANGUAGES.length} European languages right on your Mac — no manual switching required:`;
export const MAC_QUESTION = "What Mac do I need?";
export const MAC_ANSWER = `Amie requires macOS ${MIN_MACOS_MAJOR} (Sequoia) or later on an Apple Silicon Mac (M1 or newer). The transcription model downloads automatically the first time you open the app.`;

export const FAQ_ALL = [
  { question: FREE_QUESTION, answer: FREE_ANSWER },
  ...Object.values(FAQ),
  {
    question: LANGUAGES_QUESTION,
    answer: `${LANGUAGES_ANSWER} ${SUPPORTED_LANGUAGES.join(", ")}.`,
  },
  { question: MAC_QUESTION, answer: MAC_ANSWER },
];

/** FAQPage markup for every question shown on the page. */
export const FAQ_JSON_LD = {
  "@type": "FAQPage",
  mainEntity: FAQ_ALL.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
};
