# DATABASE RELATIONSHIPS

Planned relationships

- Auth user → personal profile → MLBB identity with player and server IDs. A participant may remain unclaimed.
- User ↔ organization through scoped staff membership. Organization → hosting request → single entitlement → tournament.
- Squad ↔ player through dated membership. Registration links squad and tournament and owns a roster snapshot.
- Tournament → stage → series → games → verified result versions → player and hero statistics.
- Keep evidence, audit records and result versions separate from public summaries.
