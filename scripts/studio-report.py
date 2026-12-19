"""Generate tagged links, daily site counts or a UTC campaign report.

Run python3 scripts/studio-report.py YYYY-MM-DD with CF_ZONE_ID and a read-only
CF_API_TOKEN (Zone Analytics Read for heimaeden.com) in the local environment.
No credentials belong in Hugo, the repo, or browser code. Counts are HTTP
requests, possibly sampled or affected by bots, blockers and privacy settings.
Store and checkout clicks measure intent, not successful installs or sales.
"""
import argparse
import csv
import datetime as dt
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.request
from urllib.parse import urlencode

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


DATA = Path(__file__).resolve().parents[1] / "data"
PROMO = json.loads((DATA / "promotion.json").read_text())
PRODUCTS = PROMO["products"]
CHANNELS = PROMO["channels"]
EVENTS = PROMO["events"]
OUTCOMES = ["store_views", "installs", "uninstalls", "trials", "repeat_48h", "paid_orders"]
UTM = ["utm_source", "utm_medium", "utm_campaign"]


def links(writer):
    writer.writerow(["product", "channel", *UTM, "url"])
    for product in PRODUCTS:
        for channel, tags in CHANNELS.items():
            if tags and channel != "extension":
                query = urlencode(list(zip(UTM, tags)))
                writer.writerow([product, channel, *tags, f"https://heimaeden.com/{product}/?{query}"])


def signal(product, channel, event):
    return f"/signals/{product}/{channel}/{event}.txt"


def paths_for(funnel):
    if funnel:
        return [signal(p, c, e) for p in PRODUCTS for c in CHANNELS for e in EVENTS]
    paths = ["/", "/products/", "/classsnip/", "/tabdock/", "/tools/", "/games/",
             "/payout-reconciler/", "/payout-reconciler/tool/"]
    return paths + [f"/signals/{name}.txt" for name in json.loads((DATA / "signals.json").read_text())]


def queries(day, paths):
    # Stay below the GraphQL group limit, even as channels are added.
    for i in range(0, len(paths), 80):
        yield {"query": QUERY.replace("PATH_LIST", json.dumps(paths[i:i + 80])),
               "variables": {"start": f"{day}T00:00:00Z",
                             "end": f"{day + dt.timedelta(days=1)}T00:00:00Z"}}


def fetch_counts(payload):
    if not os.getenv("CF_ZONE_ID") or not os.getenv("CF_API_TOKEN"):
        sys.exit("Set CF_ZONE_ID and CF_API_TOKEN in your local environment.")
    payload["variables"]["zone"] = os.environ["CF_ZONE_ID"]
    request = urllib.request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        data=json.dumps(payload).encode(),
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
    return {r["dimensions"]["clientRequestPath"]: r["count"]
            for r in zones[0]["httpRequestsAdaptiveGroups"]}


def read_outcomes(path):
    # Only accept daily aggregate counts, never an order or customer export.
    rows = {}
    if path:
        with path.open(encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            if reader.fieldnames != ["day", "product", *OUTCOMES]:
                raise ValueError("Unexpected columns. Use --template for daily product totals.")
            for row in reader:
                if not row["day"]:
                    raise ValueError(f"Missing day on line {reader.line_num}")
                key = dt.date.fromisoformat(row["day"]), row["product"]
                if key in rows or key[1] not in PRODUCTS or None in row:
                    raise ValueError(f"Invalid or duplicate product day on line {reader.line_num}")
                values = [row[name] for name in OUTCOMES]
                if any(v is None or (v and not v.isdecimal()) for v in values):
                    raise ValueError(f"Expected blank or non-negative counts on line {reader.line_num}")
                rows[key] = [int(v) if v else None for v in values]
    return rows


def funnel_rows(writer, days, counts, outcomes):
    actions = [e for e in EVENTS if e != "view"]
    writer.writerow(["start_utc", "end_utc", "product", "channel", *EVENTS,
                     *(e + "_per_view_pct" for e in actions), *OUTCOMES])
    for product in PRODUCTS:
        totals = dict.fromkeys(EVENTS, 0)
        for channel in [*CHANNELS, "total"]:
            external = [""] * len(OUTCOMES)
            if channel == "total":
                metrics = totals
                # Partial dates stay missing. Never assign product totals to a campaign.
                for i in range(len(OUTCOMES)):
                    values = [outcomes.get((d, product), [None] * len(OUTCOMES))[i] for d in days]
                    if None not in values:
                        external[i] = sum(values)
            else:
                metrics = {e: counts.get(signal(product, channel, e), 0) for e in EVENTS}
                for e in EVENTS:
                    totals[e] += metrics[e]
            rates = [round(100 * metrics[e] / metrics["view"], 2) if metrics["view"] else ""
                     for e in actions]
            writer.writerow([days[0], days[-1], product, channel, *metrics.values(), *rates, *external])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("day", nargs="?", type=dt.date.fromisoformat)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--links", action="store_true", help="Offline promotion links CSV")
    mode.add_argument("--template", action="store_true", help="Blank daily outcomes CSV")
    mode.add_argument("--funnel", action="store_true", help="Aggregate product page actions by channel")
    parser.add_argument("--through", type=dt.date.fromisoformat, help="Inclusive UTC end date")
    parser.add_argument("--outcomes", type=Path, help="Optional local daily totals from --template")
    parser.add_argument("--dry-run", action="store_true", help="Print request without credentials")
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    if args.dry_run and (args.links or args.template):
        parser.error("--dry-run only applies to report queries.")
    if args.links and (args.day or args.through or args.outcomes):
        parser.error("--links does not take dates or outcomes.")
    if args.links:
        return links(writer)
    if not args.day or (args.through and not (args.funnel or args.template)):
        parser.error("Supply a UTC date. --through requires --funnel or --template.")
    if args.outcomes and not args.funnel:
        parser.error("--outcomes requires --funnel")
    span = ((args.through or args.day) - args.day).days
    if not 0 <= span <= 30:
        parser.error("Choose 1 to 31 consecutive days.")
    days = [args.day + dt.timedelta(days=i) for i in range(span + 1)]
    if args.template:
        writer.writerow(["day", "product", *OUTCOMES])
        for day in days:
            for product in PRODUCTS:
                writer.writerow([day, product, *([""] * len(OUTCOMES))])
        return
    paths = paths_for(args.funnel)
    requests = [payload for day in days for payload in queries(day, paths)]
    if args.dry_run:
        print(json.dumps(requests if args.funnel else requests[0], indent=2))
        return
    try:
        outcomes = read_outcomes(args.outcomes)
    except (ValueError, OSError, csv.Error) as exc:
        parser.error(str(exc))
    counts = dict.fromkeys(paths, 0)
    for request in requests:
        for path, count in fetch_counts(request).items():
            counts[path] += count
    if args.funnel:
        return funnel_rows(writer, days, counts, outcomes)
    writer.writerow(["UTC day", "request path", "estimated requests"])
    for path in paths:
        writer.writerow([args.day, path, counts[path]])


if __name__ == "__main__":
    main()
