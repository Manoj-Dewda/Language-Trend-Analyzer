"""Build the dashboard dataset from raw Stack Overflow Developer Survey responses.

    python pipeline/build_dataset.py            # download (cached) + aggregate
    python pipeline/build_dataset.py --offline  # only use files already in .cache/

For every survey year it reads just the two language columns from the public
response CSV ("languages you worked with this year" and "want to work with
next year"), normalises names that changed between surveys, and computes the
share of respondents who picked each language. Outputs:

    site/data/languages.json   consumed by the dashboard
    data/language_shares.csv   the same numbers in long format, for analysis
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
SITE_JSON = ROOT / "site" / "data" / "languages.json"
LONG_CSV = ROOT / "data" / "language_shares.csv"

SOURCE = "https://media.githubusercontent.com/media/StackExchange/Survey/main/packages/archive/{year}/{file}"

# Column names for each year's "used" and "want to use" questions.
YEARS = {
    2017: ("results.csv", "HaveWorkedLanguage", "WantWorkLanguage"),
    2018: ("results.csv", "LanguageWorkedWith", "LanguageDesireNextYear"),
    2019: ("results.csv", "LanguageWorkedWith", "LanguageDesireNextYear"),
    2020: ("results.csv", "LanguageWorkedWith", "LanguageDesireNextYear"),
    2021: ("results.csv", "LanguageHaveWorkedWith", "LanguageWantToWorkWith"),
    2022: ("results.csv", "LanguageHaveWorkedWith", "LanguageWantToWorkWith"),
    2023: ("results.csv", "LanguageHaveWorkedWith", "LanguageWantToWorkWith"),
    2024: ("results.csv", "LanguageHaveWorkedWith", "LanguageWantToWorkWith"),
    2025: ("results.csv", "LanguageHaveWorkedWith", "LanguageWantToWorkWith"),
    2026: ("survey_results_public.csv", "LanguagesHaveWorkedWith", "LanguagesWantToWorkWith"),
}

# The survey renamed or merged some answers over the years. Map every variant to one name.
ALIASES = {
    "HTML": "HTML/CSS",
    "CSS": "HTML/CSS",
    "Bash/Shell": "Bash/Shell",
    "Bash/Shell/PowerShell": "Bash/Shell",
    "Bash/Shell (all shells)": "Bash/Shell",
    "Shell (Bash/Shell/PowerShell)": "Bash/Shell",
    "Matlab": "MATLAB",
    "VB.NET": "Visual Basic",
    "Visual Basic 6": "Visual Basic",
    "Visual Basic (.Net)": "Visual Basic",
    "Delphi/Object Pascal": "Delphi",
    "Common Lisp": "Lisp",
    "LISP": "Lisp",
    "Ocaml": "OCaml",
    "Cobol": "COBOL",
    "FORTRAN": "Fortran",
    "Objective C": "Objective-C",
}


# Free-text "other" buckets are not languages. Node.js was listed as a language
# only in 2021; it is a runtime and has no comparable series, so it is dropped.
EXCLUDE = {"", "Other(s):", "Other", "Other, please specify", "Node.js"}


def normalise(name: str) -> str:
    """Canonical language name, or "" for answers that should be ignored."""
    name = name.strip()
    return "" if name in EXCLUDE else ALIASES.get(name, name)


def split_answers(column: pd.Series) -> pd.Series:
    """Turn 'Python;SQL;HTML;CSS' cells into one row per (respondent, language), de-duplicated."""
    answered = column.dropna()
    answered = answered[answered.str.strip() != ""]
    exploded = answered.str.split(";").explode().map(normalise)
    exploded = exploded[exploded != ""]
    # HTML and CSS both map to HTML/CSS; count each respondent once.
    pairs = pd.DataFrame({"respondent": exploded.index, "language": exploded.to_numpy()}).drop_duplicates()
    return pairs.set_index("respondent")["language"]


def shares(column: pd.Series) -> tuple[pd.Series, int]:
    """Share of respondents who answered the question that picked each language."""
    answered = column.dropna()
    answered = answered[answered.str.strip() != ""]
    n = len(answered)
    counts = split_answers(answered).value_counts()
    return counts / n, n


def download(year: int, offline: bool) -> Path:
    file = YEARS[year][0]
    path = CACHE / f"results_{year}.csv"
    if path.exists() and path.stat().st_size > 1_000_000:
        return path
    if offline:
        raise FileNotFoundError(f"{path} missing and --offline was given")
    CACHE.mkdir(exist_ok=True)
    url = SOURCE.format(year=year, file=file)
    print(f"  downloading {url}", file=sys.stderr)
    tmp = path.with_suffix(".part")
    urllib.request.urlretrieve(url, tmp)
    tmp.rename(path)
    return path


def load_year(year: int, offline: bool = False) -> pd.DataFrame:
    _, used_col, wanted_col = YEARS[year]
    path = download(year, offline)
    return pd.read_csv(path, usecols=[used_col, wanted_col], dtype=str, encoding="utf-8",
                       encoding_errors="replace").rename(columns={used_col: "used", wanted_col: "wanted"})


def aggregate(frames: dict[int, pd.DataFrame]) -> tuple[dict, pd.DataFrame]:
    years = sorted(frames)
    rows = []
    respondents = {"total": [], "used": [], "wanted": []}
    for year in years:
        df = frames[year]
        used, n_used = shares(df["used"])
        wanted, n_wanted = shares(df["wanted"])
        respondents["total"].append(len(df))
        respondents["used"].append(n_used)
        respondents["wanted"].append(n_wanted)
        for metric, series in (("used", used), ("wanted", wanted)):
            rows += [{"year": year, "language": lang, "metric": metric, "share": float(share)}
                     for lang, share in series.items()]

    long = pd.DataFrame(rows).sort_values(["metric", "language", "year"]).reset_index(drop=True)
    wide = long.pivot_table(index="language", columns=["metric", "year"], values="share")

    languages = []
    for lang in wide.index:
        entry = {"name": lang}
        for metric in ("used", "wanted"):
            entry[metric] = [
                None if (metric, y) not in wide.columns or pd.isna(wide.loc[lang, (metric, y)])
                else round(float(wide.loc[lang, (metric, y)]), 5)
                for y in years
            ]
        if any(v is not None for v in entry["used"]):
            languages.append(entry)

    last = len(years) - 1
    languages.sort(key=lambda l: -(l["used"][last] or 0))
    dataset = {
        "source": "Stack Overflow Developer Survey (https://survey.stackoverflow.co), ODbL 1.0",
        "generated": date.today().isoformat(),
        "years": years,
        "respondents": respondents,
        "languages": languages,
    }
    return dataset, long


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--offline", action="store_true", help="use cached CSVs only")
    parser.add_argument("--years", type=int, nargs="*", default=sorted(YEARS))
    args = parser.parse_args()

    frames = {}
    for year in args.years:
        print(f"{year}: reading", file=sys.stderr)
        frames[year] = load_year(year, args.offline)

    dataset, long = aggregate(frames)
    SITE_JSON.parent.mkdir(parents=True, exist_ok=True)
    LONG_CSV.parent.mkdir(parents=True, exist_ok=True)
    SITE_JSON.write_text(json.dumps(dataset, separators=(",", ":")), encoding="utf-8")
    long.to_csv(LONG_CSV, index=False)
    print(f"Wrote {SITE_JSON.relative_to(ROOT)} ({len(dataset['languages'])} languages, "
          f"{sum(dataset['respondents']['total']):,} responses) and {LONG_CSV.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
