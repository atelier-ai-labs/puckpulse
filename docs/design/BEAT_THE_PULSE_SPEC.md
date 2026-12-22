# Beat the Pulse

Build on the existing Pick'em page, GamePick, PickemCard and pickem client. Preserve existing player recovery, saved picks, history, server rules and routes. No new account requirement, private leagues, prizes, wagers or paid services.

## One nightly loop

- Offer picks in My Team before puck drop, a progress entry on Scores and the full slate in Explore. All three reflect the same game IDs and saved state.
- Pick a winner and reveal the model's stored pregame choice after the fan's choice is saved. Keep the existing lock rules authoritative. Show closed, pending, failed and saved states. Never imply a pick was accepted on timeout. Do not expose recovery codes in analytics, screenshots, URLs or exports.
- Compare only games with both a valid pick and a pregame prediction. Never reconstruct a prediction from later data. Show pending, canceled and postponed games separately. Respect existing grading and corrections. If a rule conflicts with existing records, document it before changing scoring.
- Show fan and model W–L and accuracy on the same settled games. Count nights won by correct picks across that night's shared games. Proposed streak convention for owner review if no existing rule applies — ties and idle nights leave the streak unchanged, losses reset it. Do not display an unfinished night as won.
- Offer a user-initiated result card with date, records, outcome and streak. Ties and losses need truthful copy. Never post automatically.

Verify a first visit, recovery, a changed pick before lock when allowed, a rejected late pick, a missing model choice, a tied night and a later correction. Compare history before and after the UI change. The prototype simulates picks locally and includes sample season records.
