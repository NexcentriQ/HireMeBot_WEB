Here's what's happening:

Cloudflare runs npm run build:dev.

Your project correctly selects the development environment.

Your environment variable says VITE_STUDENT_API_MODE=live.

Your vite.config.ts rejects this combination because live mode currently relies on the development-only X-Dev-Student-Id HTTP header.

The build stops before Vite can finish compiling your application.

What is actually wrong?
Your project is confusing two separate concepts:

Live API: Connect to a real backend and database.

Development authentication: Use a development-only student identification header.