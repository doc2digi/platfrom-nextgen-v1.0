# Guest and invitation player opening

Guest metadata now reads the deployment once instead of twice. Guest start runs its rate-limit transaction and lesson read concurrently, and returns the existing session or the committed transaction result instead of rereading the session. New-session human verification, quotas, cookie binding and transactional publication/visibility checks remain in place.

Invitation redemption returns the sanitized deployment and saved evidence from the same transaction that validates and redeems access. The client hands this payload to the embed screen in memory, bound to the authenticated UID, learner session and deployment. It expires after 30 seconds and is consumed once. Reloads and missing/expired handoffs use the normal authorized deployment endpoint. The active-session gate still acquires its lease and authoritative evidence before mounting either hosted or YouTube playback. Account profile hydration remains on the opening path because route admission depends on it.

Expected reductions (not measured production latency): one database read removed from public metadata; one session read removed from guest start/resume; one HTTP request and its auth/deployment/session/entitlement work removed after successful invitation redemption. No changes to media provider loading are included.

Server-Timing includes guest_lesson, guest_session and guest_create spans. Append ?traceLoad=1 to the embed page to inspect the existing request timing panel. Navigation/resource timing also includes cold-start and network delays that application spans do not measure. Compare fresh guest, returning guest, signed-in invitation and email-code invitation separately after deployment. Do not add their overlapping server spans together.

Application changes require deployment before production timing can be measured.
