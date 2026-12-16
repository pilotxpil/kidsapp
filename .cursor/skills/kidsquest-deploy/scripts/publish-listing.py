#!/usr/bin/env python3
"""Update the Play store listing texts (title, short and full description) from docs/store/LISTING.md.

Usage:
  publish-listing.py --key /path/to/service-account.json [--listing docs/store/LISTING.md] [--dry-run]

Reads the iw-IL and en-US blocks of LISTING.md (the fenced block after each "שם האפליקציה" /
"App name", "תיאור קצר" / "Short description" and "תיאור מלא" / "Full description" heading),
prints the live texts next to the new ones, and with no --dry-run patches both listings in one
edit and commits it (a listing change goes to Google review like a release).
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("publish_internal", os.path.join(HERE, "publish-internal.py"))
pi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pi)  # type: ignore[union-attr]

HEADINGS = {
    "iw-IL": ("שם האפליקציה", "תיאור קצר", "תיאור מלא"),
    "en-US": ("App name", "Short description", "Full description"),
}
LIMITS = {"title": 30, "shortDescription": 80, "fullDescription": 4000}


def block_after(text: str, heading: str) -> str:
    m = re.search(r"\*\*" + re.escape(heading) + r"\*\*[^\n]*\n\n```\n(.*?)\n```", text, re.S)
    if not m:
        raise SystemExit(f"LISTING.md: no fenced block after **{heading}**")
    return m.group(1).strip()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--key", required=True)
    parser.add_argument("--listing", default=os.path.join(HERE, "../../../../docs/store/LISTING.md"))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    with open(args.listing, encoding="utf-8") as handle:
        doc = handle.read()
    wanted: dict[str, dict[str, str]] = {}
    for lang, (t, s, f) in HEADINGS.items():
        wanted[lang] = {
            "title": block_after(doc, t),
            "shortDescription": block_after(doc, s),
            "fullDescription": block_after(doc, f),
        }
        for field, value in wanted[lang].items():
            if len(value) > LIMITS[field]:
                raise SystemExit(f"{lang} {field} is {len(value)} characters (max {LIMITS[field]})")

    with open(args.key, encoding="utf-8") as handle:
        token = pi.access_token(json.load(handle))
    edit_id = pi.api(token, "POST", "/edits", {})["id"]
    try:
        for lang, fields in wanted.items():
            live = pi.api(token, "GET", f"/edits/{edit_id}/listings/{lang}")
            for field, value in fields.items():
                same = (live.get(field) or "").strip() == value
                print(f"== {lang} {field}: {'unchanged' if same else 'CHANGES'} ({len(value)}/{LIMITS[field]})")
                if not same and field != "fullDescription":
                    print(f"   live: {live.get(field)}\n   new:  {value}")
            if not args.dry_run:
                pi.api(token, "PATCH", f"/edits/{edit_id}/listings/{lang}", {"language": lang, **fields})
        if args.dry_run:
            print("dry run: nothing changed")
            pi.api(token, "DELETE", f"/edits/{edit_id}")
            return
        pi.api(token, "POST", f"/edits/{edit_id}:commit")
        print("committed: the listing goes to Google review")
    except BaseException:
        try:
            pi.api(token, "DELETE", f"/edits/{edit_id}")
        except BaseException:
            pass
        raise


if __name__ == "__main__":
    main()
