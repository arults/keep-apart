# Keep Apart

Each day, one line keeps the two sides apart.

Today's field (the UTC day) places two groups so a single straight line can separate them, with a tight gap. You drag one line across the field. Tokens still on the wrong side, or on the line, stay mixed. If every token of one group is strictly on one side and the other group is strictly on the other, the large result says "All apart". The answer comes from the geometry, not from a guess.

## Official contest

This is the first slice for Reddit's Game of the Day 2026. Official rules require a Devvit app, a unique app link, and a public test-subreddit post with fewer than 200 members. Official rule: do not publish the app to Reddit app review. A Reddit developer account was not available in this pass, so there is no Reddit listing, no app link, and no test post.

The preview website is a local, playable first slice of the same daily field. It is not a published Reddit app.

## What is live

- The generator, the line rule, the tests, and the public playable preview: https://keepapart.vercel.app/
- A short preview recording of a run: https://keepapart.vercel.app/demo.mp4
- Today's field is the same for everyone on the same UTC day.
- The source repository: https://github.com/arults/keep-apart

## What is not live

- A Reddit developer account, app listing, or app-review submission
- An Interactive Post in a subreddit
- Comment sharing, snoavatars, or streak flair
- A streak that leaves this browser

## How the rule works

1. The day's field is generated from the UTC date. "Try another" is practice, not today's field.
2. Drag a straight line. Gold should sit on one side and teal on the other. A very short scribble is not a line.
3. A token on the line is not apart.
4. The two sides of the line can be assigned either way; the reading that leaves fewer tokens mixed is used.
5. While the line is still wrong, the field shows a faint split and the mixed tokens glow. The large result is that count.
6. When none are mixed, it says "All apart" and the field splits fully: gold on one side, teal on the other. On today's field it also says how many tries that took. A short tap is not a try. "Try again" clears the line. That line stays until you clear it. Today's line and try count stay in this browser until the next UTC day. Practice does not change today's count.

## Run the preview

```bash
npm test
npm run site
```

Open http://127.0.0.1:8789/ — drag a line across today's field. Use "Try another" for a practice field, or "Clear the line" and try again.

## Later packaging as a Devvit app

`devvit.json` is a starting shape for a Devvit Web Interactive Post that serves `site/`. It is not uploaded. After CoS has a Reddit developer account:

1. Sign in to the official Reddit developer platform.
2. Playtest in a subreddit with fewer than 200 members.
3. Do not publish to app review unless official guidance at filing time says otherwise. The current official rule is not to publish to app review.
4. Add a judges' test post in a public subreddit with fewer than 200 members, and the unique app link, only when those are real.

## Record the short run

`npm run demo` plays today's field in Chrome and writes `site/demo.mp4`. It needs ffmpeg and `playwright-core` (`npm install --no-save playwright-core`, then `node node_modules/playwright-core/cli.js install ffmpeg`). Start the preview first with `npm run site`. The clip is a local preview, not an official run.

## Tests

```bash
npm test
```

These tests check that a year of UTC days is solvable and deterministic, that a line through a token is not a solve, and that a wrong line leaves tokens mixed.

## License

MIT
