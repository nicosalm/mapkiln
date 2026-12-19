# Security policy

## Reporting a vulnerability

Report a vulnerability privately through GitHub: [Report a vulnerability](https://github.com/nicosalm/mapkiln/security/advisories/new). Please do not open a public issue, pull request or Discord post for it.

Include:

- what is affected (a page, an API route, the realtime service or the code in this repository)
- the steps to reproduce it, with any requests or code needed
- what an attacker could do with it

You will get a reply in the advisory. Once it is fixed, the advisory is published, crediting you unless you would rather not be named.

## Scope

In scope:

- mapkiln.com and its API
- the realtime service that carries live editing
- the code in this repository

Out of scope:

- vulnerabilities in Supabase, Stripe or Cloudflare themselves, which go to those services
- reports from automated scanners without a demonstrated impact
- denial of service, spam and social engineering

## Testing

Test only against your own account and your own worlds. Do not read, change or delete anyone else's data, and stop once you have shown the problem.

## Supported versions

MapKiln is a hosted service, so only the version running at mapkiln.com is supported.
