// `npm run build` is intentionally disabled. A bare build has no explicit
// target environment, so it could produce a bundle that points at the wrong
// backend. Pick the environment explicitly.
console.error(`
\`npm run build\` is disabled on purpose — choose the target environment:

  npm run build:dev     DEV   bundle (https://api-dev.copilotnora.com)  -> Cloudflare project nora-student-dev
  npm run build:prod    PROD  bundle (https://api.copilotnora.com)      -> Cloudflare project nora-student-prod
  npm run build:local   LOCAL bundle (localhost only, for \`npm run preview\`; never deploy)

See docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md.
`)
process.exit(1)
