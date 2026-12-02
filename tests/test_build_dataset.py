import pandas as pd

from pipeline.build_dataset import aggregate, normalise, shares


def test_normalise_merges_renamed_answers():
    assert normalise("Bash/Shell/PowerShell") == "Bash/Shell"
    assert normalise(" HTML ") == "HTML/CSS"
    assert normalise("Python") == "Python"
    assert normalise("Other(s):") == ""


def test_shares_use_only_respondents_who_answered():
    col = pd.Series(["Python;SQL", "Python", None, ""])
    result, n = shares(col)
    assert n == 2
    assert result["Python"] == 1.0
    assert result["SQL"] == 0.5


def test_html_and_css_count_once_per_respondent():
    result, n = shares(pd.Series(["HTML;CSS;Python", "CSS"]))
    assert result["HTML/CSS"] == 1.0


def test_aggregate_marks_untracked_years_as_null():
    frames = {
        2020: pd.DataFrame({"used": ["Python", "Java"], "wanted": ["Python", "Python"]}),
        2021: pd.DataFrame({"used": ["Python;Rust", "Java"], "wanted": ["Rust", "Python"]}),
    }
    dataset, long = aggregate(frames)
    assert dataset["years"] == [2020, 2021]
    assert dataset["respondents"]["total"] == [2, 2]
    rust = next(l for l in dataset["languages"] if l["name"] == "Rust")
    assert rust["used"] == [None, 0.5]
    python = next(l for l in dataset["languages"] if l["name"] == "Python")
    assert python["used"] == [0.5, 0.5]
    assert python["wanted"] == [1.0, 0.5]
    assert set(long.columns) == {"year", "language", "metric", "share"}


def test_languages_sorted_by_latest_usage():
    frames = {2020: pd.DataFrame({"used": ["A;B", "B"], "wanted": ["A", "A"]})}
    dataset, _ = aggregate(frames)
    assert [l["name"] for l in dataset["languages"]] == ["B", "A"]



def test_other_bucket_is_ignored_but_respondent_still_counts():
    result, n = shares(pd.Series(["Other(s):", "Go"]))
    assert n == 2 and list(result.index) == ["Go"]
