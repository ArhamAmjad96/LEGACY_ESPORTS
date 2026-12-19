import { games, statuses } from "@legacy/shared";
export const squads =
  "Abyss|Red Legion|Frost Wolves|Lionheart|Riptide|Venom|Phoenix|Golden Eagles|Phantom Five|Royal Hunters|Inferno|Titan|Cobra|Foxfire|Rampage|Nightfall".split(
    "|",
  );
export const roles = ["Jungle", "Gold lane", "Mid lane", "EXP lane", "Roam"];
export const orgs = [
  "Legacy Esports",
  "Lahore Arena",
  "Karachi United",
  "Campus League",
];
export const players = Array.from(
  { length: 80 },
  (_, i) =>
    [
      "Zain",
      "Shade",
      "Nova",
      "Ray",
      "Breeze",
      "Falcon",
      "Ghost",
      "Kai",
      "Rex",
      "Echo",
      "Jade",
      "Blaze",
      "Ace",
      "Noor",
      "Viper",
      "Neo",
    ][i % 16] + ["", "X", "7", "PK", "Z"][Math.floor(i / 16)],
);
export const events = [
  "Doom Ascension S1",
  "Legacy Championship",
  "Winter Clash",
  "Battle for Glory",
  "Legacy Invitational",
  "Rift Rush",
  "Crimson Cup",
  "Midnight Masters",
  "Dragon League",
  "Campus Championship",
].map((name, i) => ({
  name,
  game: games[0],
  org: orgs[[0, 0, 1, 2, 0, 2, 1, 3, 1, 3][i]],
  status: statuses[[2, 0, 0, 1, 3, 2, 1, 3, 0, 1][i]],
  offset: [0, 12, 18, 3, -7, 0, 4, -14, 22, 5][i],
  pool: [500, 300, 250, 150, 400, 200, 120, 100, 150, 80][i],
  slots: [16, 10, 12, 16, 16, 16, 16, 16, 6, 16][i],
}));
export const news = [
  "Doom Ascension enters the semifinals",
  "Registration opens for Winter Clash",
  "Abyss lift the Invitational trophy",
];
export const articles = [
  "Four squads remain in the title race. Abyss take on Red Legion in the first best-of-three series. Frost Wolves and Lionheart meet next for the second spot in the final.",
  "Lahore Arena has opened its winter MLBB bracket to squads across Pakistan. Captains can select five starters and review their lineup before registration closes.",
  "Abyss closed the final 2–1 against Red Legion. Zain earned the MVP award after a decisive third game.",
];
export function date(today: string, offset: number) {
  return new Date(Date.parse(today) + 86400000 * offset).toLocaleDateString(
    "en-GB",
    {
      timeZone: "Asia/Karachi",
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  );
}
export const titles: Record<string, string> = {
  tournaments: "Tournaments",
  squads: "Squads",
  players: "Players",
  organizations: "Organizations",
  games: "Mobile Legends",
  rankings: "Rankings",
  achievements: "Achievements",
  "hall-of-fame": "Hall of Fame",
  sponsors: "Sponsors",
  news: "News",
  merchandise: "Merchandise",
  live: "Livestreams",
  community: "Community",
  contact: "Contact us",
  support: "Support",
  host: "Host a tournament",
  login: "Sign in",
  register: "Create account",
  recovery: "Recover password",
  about: "About us",
  faq: "FAQ",
  terms: "Terms and conditions",
  privacy: "Privacy policy",
};
export const lists: Record<string, string[]> = {
  tournaments: events.map((e) => e.name),
  squads,
  players,
  organizations: orgs,
  games,
  news,
};
export const tabs = [
  "Overview",
  "Participants",
  "Schedule",
  "Brackets",
  "Standings",
  "Results",
  "Statistics",
  "Rules",
  "Sponsors",
];
export const pathFor = (i: number) =>
  "/tournaments/" + events[i].name.toLowerCase().replaceAll(" ", "-");
