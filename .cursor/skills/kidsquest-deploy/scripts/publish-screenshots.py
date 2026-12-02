#!/usr/bin/env python3
"""Replace the phone screenshots of one Play store listing language.

Usage:
  publish-screenshots.py --key /path/to/service-account.json --lang iw-IL img1.png img2.png ... [--dry-run]

Lists the current screenshots first (their URLs are printed, so the old set is on record), then
deletes them and uploads the given PNGs in order (2–8, 16:9 or 9:16, e.g. 1080x1920), and commits
the edit. With --dry-run nothing is changed.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("publish_internal", os.path.join(HERE, "publish-internal.py"))
pi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pi)  # type: ignore[union-attr]

UPLOAD = "https://androidpublisher.googleapis.com/upload/androidpublisher/v3"


def upload_png(token: str, edit_id: str, lang: str, path: str) -> dict:
    with open(path, "rb") as handle:
        data = handle.read()
    req = urllib.request.Request(
        f"{UPLOAD}/applications/{pi.PACKAGE}/edits/{edit_id}/listings/{lang}/phoneScreenshots?uploadType=media",
        data=data,
        method="POST",
        headers={"Authorization": f"Bearer {token}", "Content-Type": "image/png"},
    )
    try:
        with urllib.request.urlopen(req) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as err:
        raise SystemExit(f"upload {os.path.basename(path)} failed {err.code}: {err.read().decode()}") from err


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--key", required=True)
    parser.add_argument("--lang", default="iw-IL")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("images", nargs="+")
    args = parser.parse_args()
    if not 2 <= len(args.images) <= 8:
        raise SystemExit("Play takes 2-8 phone screenshots")

    with open(args.key, encoding="utf-8") as handle:
        token = pi.access_token(json.load(handle))
    edit_id = pi.api(token, "POST", "/edits", {})["id"]
    langs = [l["language"] for l in pi.api(token, "GET", f"/edits/{edit_id}/listings").get("listings", [])]
    print("listing languages:", ", ".join(langs))
    if args.lang not in langs:
        raise SystemExit(f"no {args.lang} listing")
    current = pi.api(token, "GET", f"/edits/{edit_id}/listings/{args.lang}/phoneScreenshots").get("images", [])
    print(f"current {args.lang} phone screenshots: {len(current)}")
    for img in current:
        print("  ", img.get("url"))
    if args.dry_run:
        pi.api(token, "DELETE", f"/edits/{edit_id}")
        print("dry run: nothing changed")
        return
    pi.api(token, "DELETE", f"/edits/{edit_id}/listings/{args.lang}/phoneScreenshots")
    for path in args.images:
        upload_png(token, edit_id, args.lang, path)
        print("uploaded", os.path.basename(path))
    pi.api(token, "POST", f"/edits/{edit_id}:commit")
    print("committed")


if __name__ == "__main__":
    main()
