# Security Policy

## Supported Versions
Security fixes are best-effort for the latest public branch.

## Reporting a Vulnerability
Please do NOT open a public issue for sensitive vulnerabilities.

Instead, report privately to the maintainer with:
- affected component/file,
- reproduction steps,
- impact,
- proof of concept (if possible),
- suggested mitigation (optional).

## Scope of Security Concerns
Important areas in this project:
- request interception and redirect logic,
- proxy bridge and message handling,
- storage of request metadata,
- extension permissions.

## Responsible Disclosure
- Give maintainers reasonable time to investigate and patch.
- Avoid publishing exploit details before a fix or mitigation is available.

## Security Checks
Automated checks run in GitHub Actions:
- CodeQL
- Gitleaks (secret scan)
