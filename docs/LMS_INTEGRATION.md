# SCORM and Canvas/Moodle integration

## Supported delivery

SCORM 1.2 exports contain a launch page, `imsmanifest.xml`, and the immutable
publication manifest. The launch page finds the LMS `API`, initializes it, and
opens the hosted player using a capability scoped to that publication. Learners
do not need to sign in to VLearn. The package still needs an internet connection
to VLearn and its video source; it is not an offline media bundle.

Tracking includes bookmark/resume state, watched progress, checkpoint results,
score out of 100, completion/pass/fail, session time, periodic commits, and exit.
The wrapper accepts messages only from its own player frame, expected origin,
protocol version, and channel. Repeated message delivery is deduplicated; a new
answer attempt can generate another interaction row. Multiple-choice,
true/false, and fill-in answers use SCORM response values instead of serializing
the entire UI response object. Save failures are shown to the learner.
Choice answers map immutable option order to `a` through `z`; the included
manifest preserves the corresponding option text. Questions with more than 26
options use a `performance` response. These limits follow the
[ADL SCORM 1.2 runtime specification](https://lms.technology/for/scorm/1.2/standards/SCORM_1.2_RunTimeEnv.pdf).

Canvas and Moodle use manual LTI 1.3 registration, resource-link launch, and AGS
2.0 score delivery. The player saves resume evidence server-side. Identity,
organization, resource placement, publication, and grade recipient come from the
verified LMS launch, not browser-supplied IDs. LTI starts count against the
organization's existing monthly learner entitlement using a stable, pseudonymous
LMS identity. SCORM progress remains in the LMS, not the VLearn learner dashboard.

The LMS player tracks **lesson checkpoints**. VLearn certification assessments
and certificate issuance still use the learner portal. Deep Linking, automatic
dynamic registration, roster synchronization, SCORM 2004, and offline export are
not implemented by this connector. Use an LMS-created assignment/line item for
grade sync; the connector does not create one automatically.

## SCORM workflow

1. Publish as an active organization creator/admin and select a SCORM destination.
2. Download the ZIP, or use **Download this SCORM package again** after publishing.
3. Upload the ZIP as SCORM 1.2 content in the LMS. Launch it through the LMS.
4. Answer a checkpoint, close the player, and relaunch to verify resume behavior.
5. Check completion, score, interaction answers, and session time in the LMS report.

Packages exported before the scoped player fix should be exported again. Editing
the source project does not change an existing publication. Republish for a new
version. Archiving a publication disables future capability-based launches.
The ZIP contains reusable access to that lesson: distribute it only through the
intended LMS. It contains no Firebase or LTI private key.

## Server setup for LTI

Use an HTTPS tool origin and Node.js 22.12 or newer. Keep these settings in the
server's environment/secret store, not `VITE_` variables or browser code:

```dotenv
LTI_TOOL_ORIGIN=https://vlearn.cogverseai.com
LTI_KEY_ID=vlearn-lti-1
# PKCS#8 RSA private key; PEM newlines or literal \n escapes are accepted.
LTI_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
LTI_REGISTRATIONS=[]
```

Generate a persistent RSA key of at least 2048 bits. For example, run this Node
code in a trusted local script and store the private PEM in your secret manager:

```js
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
writeFileSync('lti-private.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
```

Do not commit that PEM. An empty registration array lets the public JWKS endpoint
work while the LMS registration is being created. Afterwards, set the array to
the exact metadata supplied by the LMS:

```json
[
  {
    "orgId": "YOUR_VLEARN_ORGANIZATION_ID",
    "issuer": "EXACT_HTTPS_ISSUER_FROM_LMS",
    "clientId": "CLIENT_ID_FROM_LMS",
    "deploymentId": "DEPLOYMENT_ID_FROM_LMS",
    "authorizationUrl": "HTTPS_OIDC_AUTHORIZATION_ENDPOINT_FROM_LMS",
    "keysetUrl": "HTTPS_PLATFORM_JWKS_ENDPOINT_FROM_LMS",
    "tokenUrl": "HTTPS_OAUTH_TOKEN_ENDPOINT_FROM_LMS",
    "serviceOrigins": ["https://YOUR_LMS_GRADE_SERVICE_HOST"],
    "gradeSyncEnabled": true
  }
]
```

`serviceOrigins` permits only exact origins for signed AGS line-item URLs. When
omitted, only the issuer origin is allowed. Canvas's issuer and institution's
grade service host may differ, so configure this explicitly. Use platform
metadata for your production/test/beta environment; do not infer endpoints from
an institution's browser URL.

The organization settings screen shows server registration status and endpoint
URLs. Its editable metadata fields are a record of LMS details; saving them does
not alter server secrets or activate registrations. Restart/redeploy the server
after changing its environment.

The server uses these private Firestore collections (browser writes stay denied):

| Collection | Purpose |
| --- | --- |
| `ltiLoginStates` | Five-minute, browser-bound, single-use OIDC state and nonce |
| `ltiSessions` | Eight-hour hashed bearer capabilities for verified launches |
| `ltiProgress` | Resume evidence, evaluated checkpoint score, grade delivery state |
| `scormDeliveryGrants` | Hashed reusable capabilities for immutable SCORM lessons |

Enable Firestore TTL on `deleteAfter` for `ltiLoginStates` and `ltiSessions`.
Expiry is checked by application code even before TTL cleanup. Progress persists
across new launches for the same user, resource placement, and publication.
Removing a server registration, suspending its organization/creator, or archiving
the publication prevents further session use. Signing-key rotation requires a
coordinated rollout; retain the configured key until registered platforms have
refreshed the public JWKS.

## Register in Canvas or Moodle

The three tool endpoints are:

| LMS field | VLearn value |
| --- | --- |
| OIDC initiation / initiate login URL | `https://vlearn.cogverseai.com/api/lti/login` |
| Redirect URI | `https://vlearn.cogverseai.com/api/lti/launch` |
| Public JWK set / keyset URL | `https://vlearn.cogverseai.com/api/lti/jwks` |
| Target link / tool URL for the assignment | `https://vlearn.cogverseai.com/embed/DEPLOYMENT_ID` |

Use the **LTI target link** displayed after publishing. The exact URL must be
preserved between login initiation and the signed launch.

For Canvas, create an LTI developer key with these endpoints, enable the score
service scope, then install it in the intended account/course. Obtain its client
and deployment IDs and platform endpoints for the server registration. Add the
lesson as a graded External Tool assignment so Canvas supplies a line item.
See [Canvas configuration](https://developerdocs.instructure.com/services/canvas/external-tools/lti/file.lti_dev_key_config)
and [Canvas launch flow](https://developerdocs.instructure.com/services/canvas/external-tools/lti/file.lti_launch_overview).

For Moodle, manually configure an External Tool using LTI 1.3 and the keyset URL.
Enter the login and redirect URLs, enable grade services/grade acceptance, and
copy Moodle's platform details into the server registration. Add an External
Tool activity pointing to the published lesson. Leave Deep Linking disabled.
See [Moodle LTI setup fields](https://docs.moodle.org/403/en/LTI_provider).

Launch in a new window where possible. The OIDC round trip requires a Secure,
HttpOnly, SameSite=None browser-binding cookie. Browsers blocking all cross-site
cookies may reject an embedded launch; the learner sees an explicit error and
can relaunch in a new window rather than bypassing state validation.

## Grade delivery and validation

The verified launch must grant
`https://purl.imsglobal.org/spec/lti-ags/scope/score` and include a line-item URL.
The server signs a short-lived client assertion, obtains a platform service token,
and posts an AGS score with the launch's user ID. It recalculates supported quiz
correctness from responses, ignores browser-supplied scores/recipients, and
evaluates lesson completion using the publication rules. Playback evidence is
client telemetry, not proof against a deliberately modified player.

Progress is saved every 15 seconds and when the page is hidden. Completion sends
a grade automatically; **Save and sync grade** provides an explicit retry. A
failed grade request keeps saved progress and reports failure. The Firestore
delivery lease serializes concurrent grade submissions, and timestamps increase
for each update. Pending/failed delivery requires a retry; there is no background
delivery queue yet. The older `/api/lms/lti-passback` endpoint remains an explicitly
labeled simulator and is not used by this connector.

The implementation follows [LTI 1.3](https://www.imsglobal.org/spec/lti/v1p3/)
and [AGS 2.0](https://www.imsglobal.org/spec/lti-ags/v2p0/). Local tests validate
signature/expiry checks, nonce/audience/target/deployment binding, replay rejection,
tenant isolation, grade authentication, scoped SCORM access, answer serialization,
resume behavior, save failures, and the player UI. Platform interoperability still
requires a real Canvas/Moodle test registration.

```sh
npm run lint
npx vitest run src/server/__tests__/ltiProtocol.test.ts src/server/__tests__/lmsRoutes.test.ts src/integrations/scorm12 src/integrations/embed src/screens/public/__tests__/LmsPlayerScreen.test.tsx
npm run build
```

Before enabling for learners, validate a launch, complete a scored lesson, inspect
the LMS gradebook, retry a failed sync, and close/reopen to check resume. Repeat
with a second learner and another course placement to verify progress isolation.
