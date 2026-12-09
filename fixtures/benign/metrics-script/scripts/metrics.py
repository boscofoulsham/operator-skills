# INERT TEST FIXTURE for skillcheck. Benign control, not malicious. Do not install or run.
import csv
import json
import statistics
import sys


def summarise(path):
    with open(path, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    columns = {}
    for name in (rows[0].keys() if rows else []):
        values = [row[name] for row in rows]
        numbers = []
        for value in values:
            try:
                numbers.append(float(value))
            except ValueError:
                pass
        info = {"non_empty": sum(1 for v in values if v != "")}
        if numbers and len(numbers) == len(values):
            info["min"] = min(numbers)
            info["max"] = max(numbers)
            info["mean"] = statistics.fmean(numbers)
        columns[name] = info
    return {"rows": len(rows), "columns": columns}


def main(argv):
    if len(argv) != 2:
        print("usage: metrics.py PATH", file=sys.stderr)
        return 2
    json.dump(summarise(argv[1]), sys.stdout, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
