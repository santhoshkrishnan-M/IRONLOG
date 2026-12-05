# Research and feature comparison

## 1. The reverse-engineering repository

`AIshihzong/awesome-reverse-engineer-anything` is a curated list, not a toolkit. It tracks projects where AI agents reverse-engineered or rebuilt software, and records which ones used REA (morluto/rea). REA is an MCP server that drives Ghidra, IDA, Hopper and JADX against native binaries, APKs, Electron apps and websites.

What applies to IRONLOG:

- **Clean-room rebuild.** The list's `Rebuild` category describes the right approach here: study observable behaviour and write an original implementation. Examples are the WordCraft and PhotoCraft black-box rewrites.
- **Behaviour first, with evidence.** Claims about the reference app are taken only from Hevy's public pages and help centre. Nothing is inferred from binaries.
- **Legal limits.** The list's legal notes and REA's disclaimer exclude copying proprietary code or assets.
- **Binary tooling isn't applicable.** No Hevy binary was analysed, and no private API or authenticated endpoint was touched. Decompiling the Hevy app would go beyond "publicly observable features" and wouldn't help build an original web app.

## 2. Hevy's public feature set

Sources: hevyapp.com, hevyapp.com/features and its sub-pages (set types, workout settings, exercise programming options, previous values), and the Hevy help centre's free-versus-Pro article. Read on 5 December 2026.

| Area | Hevy (public pages) | IRONLOG |
| --- | --- | --- |
| Live workout logging | Yes | Yes |
| Set types: warm-up, normal, drop, failure | Yes | Yes |
| Automatic rest timer per exercise, none before a drop set | Yes | Yes, plus ±15 s, pause and skip |
| Previous workout values, tap to fill | Yes | Yes, with a setting for "any workout" or "same routine" |
| RPE column | Setting | Setting |
| Supersets | Yes | Yes, rest timer runs after the last exercise in the group |
| Smart superset scrolling | Setting | Yes |
| Inline timer for duration sets | Setting | Yes |
| Plate calculator | Yes | Yes, with competition plate colours |
| Warm-up calculator | Pro only | Free, with an adjustable scheme |
| Live PR notification | Yes | Yes |
| Exercise notes and pinned notes | Yes | Yes |
| Rep ranges in routines | Yes | Yes |
| Routines and folders | Free plan: 4 routines | Unlimited |
| Routine library | Yes | 6 original programs |
| Custom exercises | Free plan: 7 | Unlimited |
| Exercise library with videos | Yes, videos | ~160 exercises with original written steps and a muscle diagram, no videos |
| Exercise charts and history | Free plan: 3 months | All time |
| Muscle distribution, sets per muscle per week | Partly Pro | Free |
| Monthly report, year in review | Yes | Yes |
| Body measurements, progress photos | Limited on free plan | Unlimited |
| Workout calendar and streak | Yes | Yes (week streak) |
| Social feed, follows, comments, leaderboards | Yes | No: needs a server (see below) |
| Sharing | Social posts and images | Image and text through the share sheet, routines as links or files |
| Apple Watch, Wear OS, Live Activity, Bluetooth heart rate, Strava | Yes | No |
| Coach platform, AI trainer | Pro / separate product | No |
| Price | Free tier plus Pro ($2.99/month, $23.99/year or $74.99 lifetime) | Free, nothing locked |

### Not built, and why

- **Social features, leaderboards, coach chat, Strava.** These need a shared server and accounts. The brief requires local-first with no backend or paid cloud. The local substitutes are routine links and files, and image or text sharing.
- **Watch apps, Live Activity, home-screen widgets.** These need native apps. A web app can't provide them.
- **Bluetooth heart rate.** Web Bluetooth works only in Chromium and couldn't be tested on real hardware here.
- **Exercise videos.** No licence-free set of comparable quality exists. The library uses an original muscle diagram and written instructions instead.

## 3. Improvements over the reference

- No caps on routines, custom exercises or chart history, and no paywall on the warm-up calculator, muscle charts or reports.
- Works fully offline, with no account. Data is private by default.
- Multiple local profiles with optional passwords, auto-lock and encrypted backups.
- Full JSON backup and restore, plus CSV export and import for workouts and measurements.
- Side-by-side workout comparison, rep-max table, and a one-rep-max percentage table.
- Keyboard accessible, with screen-reader data tables behind every chart.
