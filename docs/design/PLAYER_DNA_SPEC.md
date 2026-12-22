# Player DNA

Answer two questions separately. What happens when this player is on the ice at five-on-five? What chances does the player generate personally? A useful summary can say that a line gets the better chances while a winger shoots infrequently, if the evidence supports both clauses.

## Data contract

1. Scope every value to a player ID, season, game type, situation, team stint, source and as-of date. Keep all-situations box scores and model components separate from five-on-five rates. Start with existing PuckPulse player, xG and shift data. Document actual endpoint fields, model version, eligibility thresholds, ties and rounding before displaying ranks.
2. Show on-ice xG share as 100 × xGF / (xGF + xGA). Show individual xG per 60 as individual xG × 3600 / eligible seconds. Add on-ice xGF and xGA per 60 for context. Missing or zero denominators produce unavailable. Compute from unrounded totals. Never borrow time from a different player or season.
3. Show NHL positional percentile and team rank with eligible counts and minutes. Use the same qualification rule and direction across both groups. Separate forwards and defense. Do not apply skater metrics to goalies. Retain values for small samples with a warning and suppress unsupported ranks. Preserve existing advanced metrics in deeper detail.
4. For linemates compare the teammate's xG share alongside the selected player with that same teammate's share apart in matched games. Show exposure for each split, the sample rule and excluded games. Validate shift boundaries, manpower, missing shifts and traded players. Do not attribute causation to the difference. If these data are missing, omit the split.
5. Shot map uses individual event coordinates with attack direction normalized. Separate model impact, finishing and special teams from observed results. Show career by season. Make definitions and data limits reachable without hover.

## Share card

Use a 4:5 card with player, club, season, as-of date, minutes, key numbers, peer context, a short evidence-based takeaway and PuckPulse branding. Keep the footer free of URLs. Export only on request. Verify readable text at phone size and a 1080 × 1350 export. Check asset rights and provide text or initials fallbacks.

## Verification

The Koivunen example is a dated 2026–27 snapshot, separate from the prototype's 2025–26 profiles. Never join these fixtures. Reconcile a known game with source events and aggregate totals, record rounding differences, and check zero minutes, missing coordinates, tied ranks, low minutes and mismatched seasons. Do not ship a new model or infer a player grade from a single metric.
