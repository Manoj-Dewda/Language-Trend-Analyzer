# Language Trend Analyzer

[![CI](https://github.com/Manoj-Dewda/Language-Trend-Analyzer/actions/workflows/ci.yml/badge.svg)](https://github.com/Manoj-Dewda/Language-Trend-Analyzer/actions/workflows/ci.yml)

Which programming languages are developers actually using, and which are rising
or fading? Language Trend Analyzer processes the raw responses of ten Stack
Overflow Developer Surveys (2017–2026, 695,013 responses) into year-by-year
popularity curves and shows them in an interactive JavaScript dashboard.

**Live site:** https://manoj-dewda.github.io/Language-Trend-Analyzer/

**Stack:** JavaScript (ES modules) · Chart.js · HTML/CSS · Python + pandas (data
pipeline) · Node test runner · pytest · GitHub Actions

![Language Trend Analyzer dashboard](docs/screenshot.png)

## Key findings

Share of survey respondents who used each language that year:

| Language | 2017 | 2021 | 2026 | Change |
|---|---|---|---|---|
| TypeScript | 9.5% | 30.2% | 44.3% | **+34.8 pts**, the biggest riser |
| Python | 32.0% | 48.3% | 58.8% | +26.8 pts |
| Rust | 1.1% | 7.0% | 18.2% | +17.1 pts |
| Go | 4.3% | 9.6% | 16.7% | +12.5 pts |
| PHP | 28.1% | 22.0% | 17.9% | −10.2 pts |
| Java | 39.7% | 35.4% | 27.9% | **−11.8 pts**, the biggest faller |

- **JavaScript has been the most used language in every year**, at 62–70%.
- **Rust is the language developers most want to move to.** In 2026, 33.8% want
  to work with it but only 18.2% use it, the largest "desire gap". Interest grew
  from 8.0% in 2017.
- **Java and PHP are used more than they are wanted.** Their "want to use" share
  has roughly halved since 2018.

## Features

- **Popularity over time:** a line chart for any set of up to 10 languages,
  switchable between "used" and "want to use". The selection is stored in the URL,
  so a view can be shared.
- **Risers and fallers:** the biggest changes in percentage points between any two
  years. Languages added to the survey later are measured from their first year.
- **Year snapshot:** the top 15 languages in a chosen year, used vs wanted.
- **Desire gap:** which languages more developers want than use, and the reverse.
- **All languages table:** 60 languages × 10 years, sortable and filterable.
  Click a name to add it to the chart.
- Light and dark mode, keyboard accessible, responsive down to phone width.

## How it works

```
StackExchange/Survey (raw CSV per year, ~1.3 GB total)
        │  pipeline/build_dataset.py  (pandas)
        │   - reads only the two language columns of each year
        │   - splits "Python;SQL;HTML" answers, normalises renamed options
        │   - share = respondents who picked it / respondents who answered
        ▼
site/data/languages.json  (11 KB)  +  data/language_shares.csv
        │  fetch()
        ▼
site/  static dashboard: js/trends.js (pure calculations) + js/app.js (Chart.js UI)
```

| Path | What it is |
|---|---|
| `pipeline/build_dataset.py` | Downloads (and caches) the raw survey CSVs and aggregates them. |
| `site/js/trends.js` | Ranking, change, peak and desire-gap calculations, with no DOM code. |
| `site/js/app.js` | Charts, controls, table and URL state. |
| `site/data/languages.json` | The aggregated dataset the dashboard loads. |
| `data/language_shares.csv` | The same numbers in long format (`year, language, metric, share`). |
| `tests/`, `site/js/trends.test.js` | pytest for the pipeline, Node tests for the calculations. |

### Making ten surveys comparable

The survey's question and answer options changed over the years, so the
pipeline:

- maps each year's column name (`HaveWorkedLanguage` → `LanguageWorkedWith` →
  `LanguageHaveWorkedWith` → `LanguagesHaveWorkedWith`) to the same two metrics;
- merges renamed answers: HTML + CSS → HTML/CSS (counted once per respondent),
  the Bash/Shell variants, VB.NET + Visual Basic 6 → Visual Basic, Matlab →
  MATLAB, and so on;
- divides by the respondents who answered the language question, not by everyone
  who took the survey, so skipped questions don't look like declining usage;
- marks a language as missing (not 0%) in years when it wasn't an answer option.

The results match Stack Overflow's published figures (for example, 2024:
JavaScript 62%, Python 51%).

## Run locally

The dataset is already built, so the dashboard only needs a static file server
(ES modules don't load from `file://`):

```bash
cd site
python -m http.server 8000      # http://localhost:8000
```

To rebuild the dataset from the raw surveys (downloads about 1.3 GB into `.cache/`
the first time):

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python pipeline/build_dataset.py            # or --offline to use only cached files
```

## Tests and CI

```bash
pip install -r requirements-dev.txt && python -m pytest    # pipeline
cd site && node --test                                     # trend calculations
```

GitHub Actions runs both on every push and pull request and checks the shape of
the committed dataset.

## Deployment

The CI workflow deploys `site/` to GitHub Pages on every push to `main`, after
the tests pass. It's a plain static site with no build step, so it also works on
Netlify or Vercel with the root directory set to `site`.

## Data and licence

Raw data: the [Stack Overflow Developer Survey](https://survey.stackoverflow.co)
2017–2026, from the public [StackExchange/Survey](https://github.com/StackExchange/Survey)
archive. It is licensed under the
[Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/),
and the derived files in `site/data/` and `data/` are shared under the same licence.

## Known limitations

- **Samples differ by year.** The number of people who answered the language
  question ranges from 37k (2017) to 88k (2023), and drops to 32k in 2025 and 14k
  in 2026. Part of the 2025–26 jumps (for example Bash/Shell rising from 34% to 49%)
  reflects the different sample rather than real change.
- Survey respondents skew towards Stack Overflow users, so this measures that
  community, not all developers.
- Some merged categories aren't identical across years: "Bash/Shell/PowerShell"
  (2019–20) included PowerShell, which is a separate option from 2021.
- Languages only offered for some years (Kotlin and Bash/Shell from 2018,
  HTML/CSS from 2018, ...) can't be compared before they appear.
