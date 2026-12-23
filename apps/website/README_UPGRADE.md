# CogverseAI website upgrade
Replace the contents of `apps/website` with this folder (keep any local environment configuration). From the monorepo root run `npm install` and `npm run build -w @cogverse/website`. For standalone development inside this folder run `npm ci` then `npm run dev`. Existing Netlify monorepo configuration is preserved.

New: role-based product guide, educator concept-check authoring preview, FAQ, clearer homepage CTAs, demos on products page, keyboard focus and skip link. Existing legal and corporate pages and product URLs remain. Demos are local simulations, not actual product integrations. No backend or auth changes. Verify product links and onboarding wording against deployed apps before publishing.

Validation: JavaScript syntax check passed. Full Vite build and browser testing were not completed because required npm packages were unavailable in the environment. Existing node_modules and generated .netlify files are excluded intentionally.
