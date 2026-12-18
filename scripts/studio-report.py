"""Read one UTC day of estimated site actions. Uses only Python's standard library.

Run python3 scripts/studio-report.py YYYY-MM-DD with CF_ZONE_ID and a read-only
CF_API_TOKEN (Zone Analytics Read for heimaeden.com) in the local environment.
No credentials belong in Hugo, the repo, or browser code. Counts are HTTP
requests, possibly sampled or affected by bots, blockers and privacy settings.
Store and checkout clicks measure intent, not successful installs or sales.
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.request

QUERY = """
query Report($zone: string, $start: Time, $end: Time) {
  viewer {
    zones(filter: {zoneTag: $zone}) {
      httpRequestsAdaptiveGroups(limit: 100, filter: {
        datetime_geq: $start, datetime_lt: $end,
        clientRequestHTTPHost: "heimaeden.com", clientRequestPath_in: PATH_LIST,
        requestSource: "eyeball", edgeResponseStatus: 200
      }) {
        count
        dimensions { clientRequestPath }
      }
    }
  }
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", type=dt.date.fromisoformat)
    parser.add_argument("--dry-run", action="store_true", help="Print request without credentials")
    args = parser.parse_args()
    signals = json.loads((Path(__file__).resolve().parents[1] / "data/signals.json").read_text())
    paths = ["/", "/products/", "/classsnip/", "/tabdock/", "/tools/", "/games/",
             "/payout-reconciler/", "/payout-reconciler/tool/"]
    paths.extend(f"/signals/{name}.txt" for name in signals)
    query = QUERY.replace("PATH_LIST", json.dumps(paths))
    values = {"start": f"{args.day}T00:00:00Z",
              "end": f"{args.day + dt.timedelta(days=1)}T00:00:00Z"}
    if args.dry_run:
        print(json.dumps({"query": query, "variables": values}, indent=2))
        return
    if not os.getenv("CF_ZONE_ID") or not os.getenv("CF_API_TOKEN"):
        sys.exit("Set CF_ZONE_ID and CF_API_TOKEN in your local environment.")
    values["zone"] = os.environ["CF_ZONE_ID"]
    request = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        data=json.dumps({"query": query, "variables": values}).encode(),
        headers={"Content-Type": "application/json",
                 "Authorization": "Bearer " + os.environ["CF_API_TOKEN"]})
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            result = json.load(response)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        sys.exit(f"Cloudflare request failed: {exc}")
    if result.get("errors"):
        sys.exit(result["errors"][0]["message"])
    zones = result["data"]["viewer"]["zones"]
    if not zones:
        sys.exit("No zone returned. Check zone ID and permissions.")
    counts = {r["dimensions"]["clientRequestPath"]: r["count"]
              for r in zones[0]["httpRequestsAdaptiveGroups"]}
    print("UTC day,request path,estimated requests")
    for path in paths:
        print(args.day, path, counts.get(path, 0), sep=",")


if __name__ == "__main__":
    main()
