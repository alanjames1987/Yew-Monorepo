// The demos on /use-case. Everything a demo shows is here, so changing one
// means editing this file only. The content is made up; nothing is fetched.

export interface DemoSource {
  title: string;
  score: number;
  snippet: string;
}

// "thought" and "action" are the agent's own lines, as the app shows them.
export interface DemoStep {
  type: "thought" | "action";
  text: string;
}

export interface DemoResult {
  title: string;
  url: string;
  body: string;
}

export interface UseCase {
  id: string;
  tab: string;
  integration: "gmail" | "jellyfin" | "google-calendar";
  integrationName: string;
  query: string;
  mode: "summary" | "agent";
  steps: DemoStep[];
  answer: string;
  sources: DemoSource[];
  // The count shown above the results, not how many are listed.
  resultCount: number;
  results: DemoResult[];
  why: {
    heading: string;
    traditionalName: string;
    traditional: string;
    canknowpy: string;
    // What was asked for, and the words that actually answered it.
    matchesHeading: string;
    matches: { asked: string; found: string }[];
  };
}

export const useCases: UseCase[] = [
  {
    id: "email",
    tab: "Find the Email Gmail Can't",
    integration: "gmail",
    integrationName: "Gmail",
    query: "the email about the leaky roof quote",
    mode: "summary",
    steps: [],
    answer:
      "Marcus Hollis priced the repair at $1,840 after his Saturday visit. Water is getting in where the flashing meets the chimney, and he can start the week of the 14th.",
    sources: [
      {
        title: "Re: Saturday visit",
        score: 94,
        snippet:
          "Water is getting in where the flashing meets the chimney. Replacing it and the shingles around it would come to $1,840.",
      },
    ],
    resultCount: 13519,
    results: [
      {
        title: "Re: Saturday visit",
        url: "https://mail.google.com/mail/u/0/#inbox/19c2f4a7d1",
        body: "Thanks for having me out. Water is getting in where the flashing meets the chimney. Replacing it and the shingles around it would come to $1,840, and I could start the week of the 14th. Marcus Hollis",
      },
      {
        title: "Photos from today",
        url: "https://mail.google.com/mail/u/0/#inbox/19c2e81b06",
        body: "Here are the pictures I took up there. You can see the gap by the chimney in the third one. I'll write up the numbers tonight. Marcus",
      },
    ],
    why: {
      heading: "The Email Never Says “Leaky,” “Roof” or “Quote”",
      traditionalName: "Gmail Search",
      traditional:
        "Looks for the words you type. None of these three are in the email, so it can't match it, and the subject is only “Re: Saturday visit.”",
      canknowpy: "Searches by meaning. Water getting in is a leak, shingles are on a roof, and a price for the work is a quote.",
      matchesHeading: "What You Typed, and What the Email Says",
      matches: [
        { asked: "leaky", found: "“Water is getting in”" },
        { asked: "roof", found: "“the shingles around it”" },
        { asked: "quote", found: "“would come to $1,840”" },
      ],
    },
  },
  {
    id: "media",
    tab: "Answer a Question About Your Media Library",
    integration: "jellyfin",
    integrationName: "Jellyfin",
    query: "which Bluey does she meet her friend again when she's grown up?",
    mode: "agent",
    steps: [
      { type: "thought", text: "Thinking (step 1 of 10)..." },
      { type: "action", text: "Searching for \"Bluey meets a friend again\"..." },
      { type: "thought", text: "Thinking (step 2 of 10)..." },
      { type: "action", text: "Searching for \"Bluey friend leaves and comes back\"..." },
      { type: "action", text: "Reading content..." },
      { type: "thought", text: "Thinking (step 3 of 10)..." },
    ],
    answer:
      "The episode is **“Camping”** (Season 1, Episode 43). Bluey befriends Jean-Luc, who speaks French, and he leaves before she can say goodbye. At the end, years have passed and an older Bluey is sitting under a tree when he comes back and says “Hello, Bluey.”",
    sources: [
      {
        title: "Bluey - S01E43 - Camping [eng]",
        score: 91,
        snippet: "Hello, Bluey.",
      },
    ],
    resultCount: 17246,
    results: [
      {
        title: "Bluey - S01E43 - Camping [eng]",
        url: "https://jellyfin.example.com/web/#/details?id=4b1e0c",
        body: "... Hello, Bluey.",
      },
      {
        title: "Bluey - S02E50 - Baby Race [eng]",
        url: "https://jellyfin.example.com/web/#/details?id=9d27fa",
        body: "Mum remembers when Bluey and Judo were babies, and the race to see who would walk first.",
      },
    ],
    why: {
      heading: "The Title Is Just “Camping”",
      traditionalName: "Media Library Search",
      traditional:
        "Looks at titles and descriptions. Nothing in “Camping” says friend, again or grown up, and the episode's description doesn't give away its ending.",
      canknowpy: "Reads the subtitles of every episode, so it can be asked about what happens in one. The agent searches a few different ways and reads the episode before it answers.",
      matchesHeading: "What You Asked, and What Answered It",
      matches: [
        { asked: "her friend", found: "Jean-Luc, from the campsite" },
        { asked: "again", found: "“Hello, Bluey.”" },
        { asked: "grown up", found: "The ending, years later" },
      ],
    },
  },
  {
    id: "calendar",
    tab: "Ask Your Calendar Questions",
    integration: "google-calendar",
    integrationName: "Google Calendar",
    query: "when did I last see the dentist?",
    mode: "agent",
    steps: [
      { type: "thought", text: "Thinking (step 1 of 10)..." },
      { type: "action", text: "Searching for \"dentist appointment\"..." },
      { type: "thought", text: "Thinking (step 2 of 10)..." },
      { type: "action", text: "Searching for \"Dr. Okafor cleaning\"..." },
      { type: "action", text: "Reading content..." },
      { type: "thought", text: "Thinking (step 3 of 10)..." },
    ],
    answer:
      "You last saw the dentist on **Tuesday, September 15, 2026**, for a cleaning with Dr. Okafor. Your next visit is booked for March 16, 2027.",
    sources: [
      {
        title: "Dr. Okafor - cleaning",
        score: 93,
        snippet: "Tuesday, September 15, 2026, 9:00 AM. Bring the new insurance card.",
      },
      {
        title: "Dr. Okafor - cleaning",
        score: 78,
        snippet: "Tuesday, March 16, 2027, 9:00 AM.",
      },
    ],
    resultCount: 14965,
    results: [
      {
        title: "Dr. Okafor - cleaning",
        url: "https://www.google.com/calendar/event?eid=b2thZm9yMDkxNQ",
        body: "Tuesday, September 15, 2026, 9:00 AM. Bring the new insurance card.",
      },
      {
        title: "Dr. Okafor - cleaning",
        url: "https://www.google.com/calendar/event?eid=b2thZm9yMDMxNg",
        body: "Tuesday, March 16, 2027, 9:00 AM.",
      },
      {
        title: "Dr. Okafor - cleaning",
        url: "https://www.google.com/calendar/event?eid=b2thZm9yMDMxMA",
        body: "Tuesday, March 10, 2026, 9:00 AM. X-rays this time.",
      },
    ],
    why: {
      heading: "No Event Says “Dentist”",
      traditionalName: "Calendar Search",
      traditional:
        "Looks for events with the word in them. These are all called “Dr. Okafor - cleaning,” so there is nothing to match. Even if there were, you'd get a list and work out the answer yourself.",
      canknowpy: "Knows a cleaning with a doctor and X-rays is a dentist. It finds every visit, rules out the one that hasn't happened yet, and gives you the date.",
      matchesHeading: "What You Asked, and What Answered It",
      matches: [
        { asked: "the dentist", found: "“Dr. Okafor - cleaning”" },
        { asked: "did I last see", found: "The latest past visit, not the one booked for March 2027" },
        { asked: "when", found: "Tuesday, September 15, 2026" },
      ],
    },
  },
];
