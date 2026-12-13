# Open decisions

Three product and privacy decisions are still open: **D2** (what the receiver's
browser may see), **D5** (what personal data goes to outside services) and
**D7** (how long data is kept). The production work did only the parts that do
not change what the product does. Nothing below changes behavior until someone
decides.

Each section says what is true today, what is already in place, what is not
done, and the options with the recommendation from the production audit.

## D2: how much gift information may reach the receiver's browser

**Today.** The receiver's page carries every gift's name, reason and price range
(checked in the rehearsal: all eight names are in the play page's HTML) so the
claw game can reveal a gift when it is grabbed. A receiver who views the page
source can read the gifts before playing. The README states this plainly.

**Already in place.** The receiver never receives the giver's private profile id,
budget or notes, and there is a test that the play page does not contain the
private id.

**Not done.** Anything that changes what the receiver is sent.

| Option                                                   | What it means                                                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| (a) Strip names, reasons and prices, keep the emoji pile | The game keeps its charm, the real spoiler goes away. **Audit recommendation.** |
| (b) Neutral boxes, emoji revealed only on grab           | Strongest surprise, changes the look of the game.                               |
| (c) Leave as is, keep the README honest                  | No work. The surprise can be spoiled by a curious receiver.                     |

## D5: personal data sent to outside services, and a privacy notice

**Decision (option b).** Free tier, the friend's name is removed from the prompt,
and the notes field warns people not to enter sensitive details.

**Today.** The AI request to Gemini contains interests, hobbies, dislikes and
free-text **notes** about a real third person. The friend's name is not sent: it
is left out of the prompt, and where it appears inside the free-text fields it is
replaced by "this person" (`redactName` in `lib/gemini.ts`; this is best effort,
so nicknames and other identifying details can still get through). On Google's
free API tier, prompts may be used to improve Google's products. A dedicated
privacy page does not exist.

**Already in place.**

- Sentry error reporting and Vercel Analytics are **off by default** and only
  switch on if you set their settings. Session replay is gone.
- Logs and error reports are scrubbed: profile ids, emails, IP addresses and
  database error messages are removed; request bodies, headers and cookies are
  never sent.
- The Redis rate-limit keys hold the visitor's address (grouped by network) for
  the length of the limit window only, then expire.
- The nginx access log hides profile ids and the end of each address, and does
  not record the Referer.

**Not done.** Moving to a paid Gemini tier, and writing and linking a privacy
page.

| Option                                                                   | What it means                              |
| ------------------------------------------------------------------------ | ------------------------------------------ |
| (a) Paid Gemini tier, strip the name from the prompt, add a privacy page | **Audit recommendation.**                  |
| (b) Free tier, but strip the name and warn in the notes field            | The minimum the audit accepts.             |
| (c) Leave as is                                                          | The name and notes go to Google as before. |

## D7: how long data is kept, and whether owners can delete it

**Decision (option b).** Keep data for now, and give owners a delete button.
Automatic deletion stays off (`RETENTION_DAYS=0`) and can be switched on later.
The owner page has a two-click "delete profile" button. It removes the profile,
its gift ideas and its results at once. Deleted data stays in backups until the
R2 lifecycle rule expires them (30 days).

**Today.** Every profile, suggestion and grab is kept forever, and owners have no
delete button. Backups keep what existed on the night they were taken.

**Already in place.** A retention job exists as a **setting that is off by
default**: `RETENTION_DAYS` (minimum 7). When on, a daily timer deletes profiles
that are more than that many days past their link deadline (or past their
creation date when they have no deadline). It has a dry run and refuses a typo.
See [retention.md](retention.md).

**Not done.**

- Choosing the number of days.
- The backup expiry period (an R2 lifecycle rule, see [backup.md](backup.md)),
  which decides how long a deleted profile survives in old backups.

| Option                                                                                         | What it means                                                                                                             |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| (a) Delete N days (for example 90) after the deadline or creation, plus an owner delete button | **Audit recommendation, 90 days.** Set `RETENTION_DAYS=90`, set the backup expiry to a matching period, build the button. |
| (b) Keep forever, plus an owner delete button                                                  | Needs only the button.                                                                                                    |
| (c) Leave as is                                                                                | No work. Data piles up.                                                                                                   |

## How to record an answer

Reply with the decision numbers and letters, for example "D2 a, D5 a, D7 a with
90 days". The work for each is listed in the production audit (items W13 and W14)
and is small once decided: D2 and D5 change what the app sends, D7 adds a button
and turns the setting on.
