# Changelog

All notable changes to this package are documented here. This project follows [Semantic Versioning](https://semver.org/).

## 1.2.0 - Unreleased

Documentation only. No code or behavior changes.

- Rewrote the README: plain wording, a full API reference with options tables, and examples that are checked against the build.
- Fixed type doc comments shown in editors: the German `locale` example shows the real output ('2 Stunden, 30 Minuten').
- Package metadata: author, funding link, homepage, repository and issue tracker in `package.json`, and the copyright holder in `LICENSE`.

## 1.0.0 - 2026-11-24

First release.

- `durationly(string)` parses to milliseconds; `durationly(number)` formats to text.
- Compound durations: `'2h 30m'`, `'1h30m'`, `'1 hour and 30 minutes'`, `'1 hour, 30 minutes'`.
- ISO 8601 parsing (`'PT2H30M'`) and `toISO()`.
- `format()` options: `long`, `maxUnits`, `units`, `smallest`, `separator`, `locale` (via `Intl`), `style`.
- Compile-time checking of duration string literals; runtime `DurationError` with "Did you mean...?" hints.
- `tryParse`, `isDuration`, `toSeconds`/`toMinutes`/`toHours`/`toDays`/`toWeeks`, `fromNow`, `ago`.
- ESM + CommonJS (`require('durationly')('2h')` works directly), zero dependencies.
