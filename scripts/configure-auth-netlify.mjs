import { config } from "dotenv";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
config({
  path: ["apps/auth/.env.local", "apps/auth/.env", ".env.local", ".env"].map(
    (file) => path.join(root, file),
  ),
  quiet: true,
});
const projectId = JSON.parse(
  readFileSync(path.join(root, "firebase-applet-config.json"), "utf8"),
).projectId;
const siteId =
  process.env.NETLIFY_AUTH_SITE_ID || "fc01b258-a71c-4ae7-9912-2ce734900523";
if (!/^[a-f0-9-]{36}$/i.test(siteId))
  throw new Error("Set NETLIFY_AUTH_SITE_ID to the Auth Netlify project ID.");
let raw = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON?.trim();
if (!raw) {
  const credentialPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(root, "vidinteract-service-account.json");
  raw = readFileSync(credentialPath, "utf8"); 
}

const credential = JSON.parse(raw);
 console.log("credential===  ",credential);
if (
  credential.project_id !== projectId ||
  credential.type !== "service_account" ||
  !credential.private_key ||
  !credential.client_email
)
  throw new Error(
    "Use a Firebase service account belonging to the configured Firebase project.",
  );
if (!process.argv.includes("--apply")) {
  console.log(
    JSON.stringify({
      mode: "dry-run",
      siteId,
      firebaseProject: projectId,
      credentialAvailable: true,
      scope: "functions",
      context: "production",
      key: "FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON",
    }),
  );
  console.log(
    "Run again with --apply to configure this one secret. No environment values are printed.",
  );
} else {
  const executable = execFileSync(
    process.platform === "win32" ? "where.exe" : "which",
    [process.platform === "win32" ? "netlify.cmd" : "netlify"],
    { encoding: "utf8" },
  )
    .trim()
    .split(/\r?\n/)[0];
  const cli =
    process.platform === "win32"
      ? path.join(
          path.dirname(executable),
          "node_modules/netlify-cli/bin/run.js",
        )
      : realpathSync(executable);
  if (!existsSync(cli))
    throw new Error("Install Netlify CLI globally before running this helper.");
  try {
    const output = execFileSync(
      process.execPath,
      [
        cli,
        "env:set",
        "FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON",
        JSON.stringify(credential),
        "--site",
        siteId,
        "--filter",
        "@cogverse/auth",
        "--context",
        "production",
        "--scope",
        "functions",
        "--secret",
        "--force",
      ],
      {
        cwd: root,
        stdio: "pipe",
        encoding: "utf8",
        env: { ...process.env, NETLIFY_SITE_ID: siteId, DEBUG: "" },
        timeout: 60000,
      },
    );
    if (!output.includes("Set environment variable"))
      throw new Error("CLI did not confirm the update.");
    console.log(
      "Configured the Auth project Firebase Admin secret for production Functions. Redeploy Auth to activate it.",
    );
  } catch {
    throw new Error(
      "Netlify configuration failed. Check your CLI login and Auth project permissions. Secret output has been withheld.",
    );
  }
}
