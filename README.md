# API Redirector - Extension for API Request Redirect

API Redirector is an open-source Extension (Manifest V3) for redirecting API requests in development, QA, and debugging workflows.

It helps teams switch API targets without changing frontend source code, inspect redirected traffic, and share rule sets quickly.

Keywords: extension, api redirect, devtools, cors, api testing, qa debugging, request rewrite, local api proxy.

![Mô tả ảnh](./assets/image/1.jpg "API Redirector")

## Why This Project
- Speed up local/staging API switching.
- Keep frontend code untouched while testing.
- Improve debugging with a dedicated DevTools panel.
- Share reusable redirect rule sets with your team.

## Features
- Per-site enable/disable redirect control.
- Rule-based URL redirect:
  - protocol/domain/port matching,
  - wildcard path mapping.
- Rule manager UI:
  - add/edit/delete rules,
  - pin important rules,
  - import/export JSON configuration.
- Runtime activity and statistics.
- Dedicated DevTools panel:
  - redirected request list,
  - request/response headers,
  - request payload and response body (when available),
  - copy actions.
- `Debug Network Mode`:
  - prefer direct redirect flow,
  - keep requests easier to inspect in page Network tab.

## Installation (Unpacked)
1. Clone this repository.
2. Open Chrome: `chrome://extensions`.
3. Enable `Developer mode`.
4. Click `Load unpacked`.
5. Select this project folder.

## Quick Start
1. Open extension popup (`API Redirector`).
2. Enable `Master Enable`.
3. Enable redirect for the current site.
4. Create one or more redirect rules in the `Rules` tab.
5. Test requests from your web app.
6. Inspect behavior in:
   - extension `Activity` tab,
   - extension DevTools panel,
   - page Network tab (especially with `Debug Network Mode`).

## Rule Model
Each rule includes:
- `name`, `enabled`
- Source:
  - `sourceProtocol`, `sourceDomain`, `sourcePort`, `sourcePath`
- Target:
  - `targetProtocol`, `targetDomain`, `targetPort`, `targetPath`
- `autoBypassCors`

Example:

```json
{
  "name": "Local API",
  "enabled": true,
  "sourceProtocol": "https",
  "sourceDomain": "api.example.dev",
  "sourcePort": "",
  "sourcePath": "/v1/*",
  "targetProtocol": "http",
  "targetDomain": "localhost",
  "targetPort": "8081",
  "targetPath": "/v1/*",
  "autoBypassCors": true
}
```

## Settings
- Show notifications
- Show floating button
- Collect statistics
- Debug Network Mode

### Notes about CORS and Network visibility
- Direct redirect mode is best for seeing requests in page Network tab.
- Proxy/bypass mode may work better in strict CORS situations.
- Browser CORS policy still applies depending on request flow.

## DevTools Panel
The extension adds a custom DevTools panel for redirected traffic:
- request status and timing,
- request/response headers,
- request payload and response body,
- copy helpers.

If extension is reloaded while DevTools is open, reopen the panel to refresh extension context.

## Data Storage
- `chrome.storage.sync`:
  - rules,
  - enabled sites,
  - user settings.
- `chrome.storage.local`:
  - activity logs,
  - request statistics,
  - detailed request snapshots.

## Permissions
Declared in `manifest.json`:
- `storage`
- `webRequest`
- `declarativeNetRequest`
- `declarativeNetRequestWithHostAccess`
- `activeTab`
- `tabs`
- `scripting`
- host permissions: `<all_urls>`

These permissions are required for redirect and inspection features.

## Security
- Proxy request handling is restricted by site/rule validation.
- Oversized proxy request body is blocked.
- Security scan workflow is included for GitHub Actions.

## GitHub Security Checks
This repository includes free automated checks on push/PR:
- CodeQL (JavaScript)
- Gitleaks secret scan

Workflow file:
- `.github/workflows/security-scan.yml`

Dependabot configuration for GitHub Actions updates:
- `.github/dependabot.yml`

## Development
No build step is required.

Project structure:

```text
.
|- manifest.json
|- src/
|  |- background/background.js
|  |- content/content.js
|  |- popup/popup.html
|  |- popup/popup.js
|  |- popup/popup.css
|  |- devtools/devtools.html
|  |- devtools/devtools.js
|  |- devtools/devtools-panel.html
|  |- devtools/devtools-panel.js
|  |- devtools/devtools-panel.css
|- assets/icons/
|- .github/workflows/security-scan.yml
|- .github/dependabot.yml
```

## Contributing
Contributions are welcome.

1. Fork this repository.
2. Create a feature/fix branch.
3. Make your changes.
4. Test extension behavior locally.
5. Open a Pull Request with:
   - what changed,
   - why,
   - verification steps.

See [CONTRIBUTING.md](CONTRIBUTING.md) for full contribution guidelines.

## Security Policy
If you discover a vulnerability, please read [SECURITY.md](SECURITY.md) before disclosure.

## Changelog
Release history is tracked in [CHANGELOG.md](CHANGELOG.md).

## License
This project is open source under the MIT License.

See [LICENSE](LICENSE) for full text.

## Maintainer
- BACNT
