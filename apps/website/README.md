# CogverseAI corporate website

Standalone static, pre-rendered React/Vite multi-page site. Designed to replace `apps/website` in the CogverseAI npm-workspaces monorepo. No Firebase secrets or product code needed.

## Pages
`/`, `/products/`, `/research/`, `/about/`, `/careers/`, `/internships/`.

## Development
From monorepo root: `npm install` then `npm run dev -w @cogverse/website`.
Build: `npm run build -w @cogverse/website`.
From this folder standalone: `npm install && npm run build`.

## Netlify
Site base directory: monorepo root. Build command: `npm run build -w @cogverse/website`; publish: `apps/website/dist`. The supplied `netlify.toml` uses these settings. For standalone deployment set build `npm run build`, publish `dist`.

## Before launch
- Verify product routes (`/app/python-lab`, `/app/code`) against your live Academy router.
- Add actual research publications, case studies, team bios, and career listings when approved. No invented publications or vacancies are displayed.
- Public contact email is `contact@cogverseai.com` as provided by the company. Confirm mailbox delivery before launch.
- Configure domain DNS, analytics and consent as needed.
