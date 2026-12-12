# Train Lore podcast release tracker

One episode, posted by hand on Buzzsprout each Tuesday evening, in Tale No. order.
Public feed: https://rss.buzzsprout.com/2669337.rss

**Already posted:** Tale No. 22, The Great Big Baked Potato (Dec 1, 2026). It went up first, so it is not repeated below.
Tale No. 1, White Death at Wellington, went out on schedule (Dec 8, 2026). **Next up:** Tale No. 2 on Saturday, Dec 12, 2026, a one-off weekend drop because its avalanche struck just days after Wellington. Tale No. 3 then resumes the Tuesday schedule on Dec 15.

Change `[ ]` to `[x]` once an episode is posted. If a week slips, move every later date down so the order holds.

| Posted | Date | Tale | Title | Narration |
|:---:|---|:---:|---|---|
| [x] | Dec 8, 2026 | 1 | White Death at Wellington | Ready |
| [ ] | Sat Dec 12, 2026 | 2 | Three Days Apart: The Twin Railroad Avalanches of 1910 | Ready |
| [ ] | Dec 15, 2026 | 3 | The Deschutes Canyon Railroad War | Ready |
| [ ] | Dec 22, 2026 | 4 | Massacre at Deep Creek: The Slaughter the Canyon Hid for a Century | Ready |
| [ ] | Dec 29, 2026 | 5 | Conquering the Cascades: The Eight-Mile Tunnel That Answered Wellington | Ready |
| [ ] | Jan 5, 2027 | 6 | The Switchback Era: When Trains Traveled 13 Miles to Move 3 | Ready |
| [ ] | Jan 12, 2027 | 7 | Stampede Pass: The $1,000 Race Through the Mountain | Ready |
| [ ] | Jan 19, 2027 | 8 | The Columbia River Gorge: One River, Two Railroads, Two Titans | **Needs audio** |
| [ ] | Jan 26, 2027 | 9 | The Night He Walked Alone: John F. Stevens' Discovery of Marias Pass | Ready |
| [ ] | Feb 2, 2027 | 10 | The One-Eyed Empire Builder: James J. Hill and the Railroad That Never Went Broke | **Needs audio** |
| [ ] | Feb 9, 2027 | 11 | The Blind Pool: The Rise and Fall of Henry Villard | **Needs audio** |
| [ ] | Feb 16, 2027 | 12 | Empire Builder vs. Railroad King: The Battle That Nearly Crashed Wall Street | **Needs audio** |
| [ ] | Feb 23, 2027 | 13 | When Labor Beat the Empire Builder: The Great Northern Strike of 1894 | **Needs audio** |
| [ ] | Mar 2, 2027 | 14 | The Builders History Forgot: Chinese Workers of the Northern Pacific | **Needs audio** |
| [ ] | Mar 9, 2027 | 15 | The Night They Drove Out Chinatown: Seattle's 1886 Anti-Chinese Riots | **Needs audio** |
| [ ] | Mar 16, 2027 | 16 | When the Railroad Came for Yakama Land: Broken Treaties and the Birth of Two Cities | Ready |
| [ ] | Mar 23, 2027 | 17 | The City of Destiny vs. The Emerald City: How a Telegram Changed Northwest History | Ready |
| [ ] | Mar 30, 2027 | 18 | Hillyard: The Railroad Town Built by an Empire Builder | Ready |
| [ ] | Apr 6, 2027 | 19 | Cathedral of Steam: King Street Station's $55 Million Resurrection | Ready |
| [ ] | Apr 13, 2027 | 20 | Go By Train: Portland Union Station's 130 Years as Gateway to the Northwest | Ready |
| [ ] | Apr 20, 2027 | 21 | The Empire Builder: How One Man's Vision Created America's Most Enduring Train | Ready |
| [ ] | Apr 27, 2027 | 23 | The Million-Dollar View: Who Killed the Shasta Daylight? | **Needs audio** |
| [ ] | May 4, 2027 | 24 | Catching the Mail on the Fly: How Railway Post Offices Connected Remote Communities | Not written |
| [ ] | May 11, 2027 | 25 | The Milwaukee Road's Doomed Pacific Extension: America's Greatest Railroad Tragedy | Not written |
| [ ] | May 18, 2027 | 26 | The Railroad Named for a City It Never Reached | Not written |
| [ ] | May 25, 2027 | 27 | The Sidewinders of the Cascades: How Shay Locomotives Conquered PNW Timber Country | Not written |
| [ ] | Jun 1, 2027 | 28 | The Railroad Built the Pacific Northwest: The Land Deal That Changed Everything | Not written |
| [ ] | Jun 8, 2027 | 29 | The Locomotive That Pulled America: Southern Pacific 4449's Journey from Portland Park to Bicentennial Icon | Not written |
| [ ] | Jun 15, 2027 | 30 | The World's Largest Collection of Logging Locomotives | Not written |
| [ ] | Jun 22, 2027 | 31 | Two Trains, One Track: The Wreck That Invented Modern Management | **Needs audio** |
| [ ] | Jun 29, 2027 | 31 | All Aboard the Future: Amtrak Cascades and the Dream of One-Hour Seattle-Portland Service | Not written |
| [ ] | Jul 6, 2027 | 32 | From Mosquito Fleet to Modern Ferries: When Puget Sound Was a Highway | Not written |

**Two stories share No. 31:** Two Trains, One Track is on the site as No. 31, and the topic list gives No. 31 to Amtrak Cascades. One needs a new number.

**Narration** is as of Dec 2, 2026. "Ready" means `audio/<slug>.mp3` exists. `python3 make_narration.py` voices written tales that have none.

## Before the next episode

- [x] Intro music: theme, narrator intro and outro are in `audio/common_audio/`; `podcast_video/mix_episode.py` builds each full episode (see the train-lore-podcast-producer skill)
