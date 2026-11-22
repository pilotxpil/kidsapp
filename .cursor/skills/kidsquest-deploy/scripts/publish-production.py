#!/usr/bin/env python3
"""Send a KidsQuest build to the Google Play production track (and so to review).

The bundle must already be uploaded (EAS submit to internal testing puts it in the
app's bundle library). This replaces whatever is on the production track with one
release for --version-code. With managed publishing off, committing the edit sends
it for review and it goes live by itself once approved.

Full rollout by default. Play refuses a staged rollout until the app has a live
production release; after that, --rollout 0.2 keeps the current release for the
remaining users and rolls the new one out to 20%.

Usage:
  publish-production.py --key /path/to/service-account.json --version-code 32 \\
      --notes notes.json [--rollout 0.2] [--dry-run]

notes.json: {"iw-IL": "…", "en-US": "…"} (≤500 characters each; iw-IL is the
listing's default language).
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os

_spec = importlib.util.spec_from_file_location(
    "publish_internal", os.path.join(os.path.dirname(os.path.abspath(__file__)), "publish-internal.py")
)
_pi = importlib.util.module_from_spec(_spec)
assert _spec.loader is not None
_spec.loader.exec_module(_pi)
access_token, api = _pi.access_token, _pi.api

TRACK = "production"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--key", required=True)
    parser.add_argument("--version-code", type=int, required=True)
    parser.add_argument("--notes", required=True, help="JSON file: {language: text}")
    parser.add_argument("--rollout", type=float, help="staged rollout fraction, e.g. 0.2")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    with open(args.notes, encoding="utf-8") as handle:
        notes = json.load(handle)
    for lang, text in notes.items():
        if not text or len(text) > 500:
            raise SystemExit(f"release notes for {lang} must be 1–500 characters (got {len(text or '')})")

    with open(args.key, encoding="utf-8") as handle:
        token = access_token(json.load(handle))
    edit_id = api(token, "POST", "/edits", {})["id"]
    code = str(args.version_code)

    # Name the release like the internal one ("2.3.1"), which EAS set from expo.version.
    internal = api(token, "GET", f"/edits/{edit_id}/tracks/internal").get("releases") or []
    name = next((r.get("name") for r in internal if code in [str(c) for c in r.get("versionCodes") or []]), None)
    if not name:
        api(token, "DELETE", f"/edits/{edit_id}")
        raise SystemExit(f"versionCode {code} is not on the internal track; upload it there first")

    current = api(token, "GET", f"/edits/{edit_id}/tracks/{TRACK}").get("releases") or []
    print("production now:", [(r.get("name"), r.get("versionCodes"), r.get("status")) for r in current])

    release = {
        "name": name,
        "versionCodes": [code],
        "releaseNotes": [{"language": lang, "text": text} for lang, text in notes.items()],
        "status": "completed",
    }
    releases = [release]
    if args.rollout is not None:
        if not 0 < args.rollout < 1:
            raise SystemExit("--rollout must be between 0 and 1")
        live = [r for r in current if r.get("status") == "completed" and code not in [str(c) for c in r.get("versionCodes") or []]]
        if not live:
            raise SystemExit("staged rollout needs a live production release to keep for the other users")
        release["status"] = "inProgress"
        release["userFraction"] = args.rollout
        releases = [release, live[0]]

    if args.dry_run:
        print("dry run, would set:", json.dumps(releases, ensure_ascii=False))
        api(token, "DELETE", f"/edits/{edit_id}")
        return

    api(token, "PUT", f"/edits/{edit_id}/tracks/{TRACK}", {"track": TRACK, "releases": releases})
    api(token, "POST", f"/edits/{edit_id}:commit")
    after = api(token, "POST", "/edits", {})["id"]
    final = api(token, "GET", f"/edits/{after}/tracks/{TRACK}").get("releases") or []
    api(token, "DELETE", f"/edits/{after}")
    print("production after:", [(r.get("name"), r.get("versionCodes"), r.get("status"), r.get("userFraction")) for r in final])


if __name__ == "__main__":
    main()
