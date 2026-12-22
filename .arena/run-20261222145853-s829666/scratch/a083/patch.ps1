$ErrorActionPreference = 'Stop'
$path = 'D:\fast-food-management-system\.arena\run-20261222145853-s829666\scratch\a083\p4.md'
$doc = Get-Content -Raw -Encoding UTF8 $path

$extras = [ordered]@{}
$extras['WP-2.2']  = '- **Tests:** the lifecycle spec itself; it must fail when a transition or a side effect is removed. **Depends on:** WP-2.1.'
$extras['WP-2.4']  = '- **Tests:** a seeded vulnerable dependency and a seeded fake secret must fail their jobs. **Depends on:** WP-0.1.'
$extras['WP-2.5']  = '- **Tests:** a CI check that `git ls-files` has no `dist`, and a clean Docker build. **Depends on:** WP-0.1.'
$extras['WP-2.6']  = '- **Tests:** a type-level test that renames a DTO field and expects the client build to fail; the contract e2e stays green. **Depends on:** WP-2.7 (optional, for migration testing).'
$extras['WP-2.7']  = '- **Tests:** a Playwright smoke order on staging and a promotion dry run. **Depends on:** WP-1.7.'
$extras['WP-2.8']  = '- **Tests:** a fresh-clone setup on Windows and Linux plus an env-schema unit test. **Depends on:** WP-2.7 (optional).'
$extras['WP-2.9']  = '- **Tests:** a docs link check and a fresh-clone quick start. **Depends on:** none.'
$extras['WP-2.10'] = '- **Tests:** a migration dry-run on a staging copy and an idempotency re-run. **Depends on:** WP-2.7.'
$extras['WP-2.11'] = '- **Tests:** the full suite on Node 24, a Docker run and an argon2 login. **Depends on:** WP-2.7.'
$extras['WP-2.12'] = '- **Tests:** an image-size check and a container health check in CI. **Depends on:** WP-2.11.'
$extras['WP-2.13'] = '- **Tests:** securityheaders.com grade A and a CSP smoke test for maps, socket and Cloudinary images. **Depends on:** WP-2.7.'
$extras['WP-2.14'] = '- **Tests:** a controller test for each audited action and an append-only test. **Depends on:** WP-1.11.'
$extras['WP-2.15'] = '- **Tests:** unit tests for the OTP HMAC, QR nonce reuse, account lockout and magic bytes. **Depends on:** WP-1.11.'
$extras['WP-2.17'] = '- **Tests:** relevance fixtures (chick, a category name, an order-number fragment) and a 100k-order timing test. **Depends on:** WP-2.7.'
$extras['WP-2.18'] = '- **Tests:** the socket load test and a room-leave assertion. **Depends on:** WP-1.17.'
$extras['WP-2.19'] = '- **Tests:** the bundle-size CI check and Lighthouse on a throttled profile. **Depends on:** none.'
$extras['WP-2.21'] = '- **Tests:** a two-tab Playwright or manual test. **Depends on:** none.'
$extras['WP-2.22'] = '- **Depends on:** WP-2.6 for typed payloads (the separate items can go in any order).'
$extras['WP-2.23'] = '- **Tests:** a deployment smoke test on one port. **Depends on:** none.'
$extras['WP-2.24'] = '- **Tests:** a browser push test with the app closed and an offline shell test. **Depends on:** WP-1.10.'
$extras['WP-2.25'] = '- **Tests:** a push-tap test on web and native. **Depends on:** WP-2.24 (optional).'
$extras['WP-2.26'] = '- **Tests:** a menu service unit test that cancelling an order does not re-enable a manually disabled item. **Depends on:** none.'
$extras['WP-2.27'] = '- **Tests:** an internal-track install with push/GPS checks and link checks for the legal pages. **Depends on:** WP-1.10.'
$extras['WP-3.1']  = '- **Files:** a new `apps/api/src/modules/payments/` provider module, `orders.service.ts`, `orders.controller.ts`, customer checkout, admin settlement view. **Tests:** a sandbox intent -> webhook -> paid flow, a refund, and the COD lifecycle regression.'
$extras['WP-3.2']  = '- **Files:** dispatch service, rider offer queue, admin fleet map. **Tests:** a dispatch simulation (nearest idle rider, no double offer) and a socket load test.'
$extras['WP-3.3']  = '- **Files:** `apps/admin/src/lib/printKot.ts`, a printer bridge, order events. **Tests:** a printed KOT fixture and a reprint audit entry. **Depends on:** WP-2.14.'
$extras['WP-3.4']  = '- **Files:** customer/rider map components and env. **Tests:** tile load, attribution and an offline cache check. **Depends on:** WP-2.19.'
$extras['WP-3.5']  = '- **Files:** monitoring config, dashboards, `RUNBOOK.md`. **Tests:** an alert drill and a 30-day dashboard review.'
$extras['WP-3.6']  = '- **Tests:** device-revoke and account-deletion tests. **Depends on:** WP-1.1.'

foreach ($pkg in $extras.Keys) {
  $start = $doc.IndexOf("### $pkg ")
  if ($start -lt 0) { throw "Package not found: $pkg" }
  $candidates = @(
    $doc.IndexOf("`n### WP-", $start),
    $doc.IndexOf("`n## Phase", $start),
    $doc.IndexOf("`n## 5.x", $start)
  ) | Where-Object { $_ -gt $start }
  $end = ($candidates | Measure-Object -Minimum).Minimum
  if ($null -eq $end) { $end = $doc.Length }
  $extra = $extras[$pkg]
  $doc = $doc.Substring(0, $end) + "`n" + $extra + $doc.Substring($end)
}

[System.IO.File]::WriteAllText($path, $doc, (New-Object System.Text.UTF8Encoding($false)))
Write-Output "patched $($extras.Count) packages"
