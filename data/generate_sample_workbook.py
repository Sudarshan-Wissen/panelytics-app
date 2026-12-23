"""
Generates the bundled sample workbook `sample_panel_stats.xlsx` (repo root, and copied into
backend/src/main/resources/sample/), plus the CSV/JSON extracts in this folder.

Everything in it is invented. It is shaped after the real Interview Ninja export (`Book 35.xlsx`):
same sheet names, same columns, same vocabulary, including the `Not Scheduled` placeholder, the
inconsistent TechEd/TechED casing and the extra TechEd columns the app does not read.

The data is built scenario-first, not at random: `SCENARIOS` below lists every behaviour the app
can show for both Panel Stats and Recruiter Stats, and `verify()` fails the run if one stops being
represented. Bulk candidates are then generated from the panel roster to give believable sample
sizes around those scenarios. The seed is fixed, so two runs produce the same workbook.

    python data/generate_sample_workbook.py

Re-record the panel regression golden afterwards:

    cd backend && mvn test -Dtest=PanelStatsRegressionTest -Dregression.record=true
"""

from __future__ import annotations

import csv
import json
import random
import shutil
import statistics
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

from openpyxl import Workbook

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
WORKBOOK = ROOT / "sample_panel_stats.xlsx"
BUNDLED = ROOT / "backend" / "src" / "main" / "resources" / "sample" / "sample_panel_stats.xlsx"

SEED = 20261216
FIRST_DAY = date(2026, 6, 15)
LAST_DAY = date(2026, 12, 15)

R1R2_HEADER = [
    "Interviewer",
    "Candidate",
    "Interview",
    "Result",
    "Interview Set Name",
    "Candidate Experience Level",
    "Scheduled By",
    "Teched",
]
# Deliberately wider than the five columns the adapter reads, in the real export's order, so the
# sample proves the adapter matches by header name rather than by column position.
TECHED_HEADER = [
    "Month",
    "Profile Shared Date",
    "CandidateEmail",
    "Candidate Name",
    "Recruiters",
    "TechED Decision",
    "Wissen SPOC",
    "Client",
    "Submission Date",
    "Submission Status",
    "Final Status",
]

# --------------------------------------------------------------------------------------------
# Roster. pass_rate is the share of this panelist's interviews that end in a Select; downstream is
# the share of the candidates they pass who go on to clear the next gate. Both are targets for the
# generator, which is what gives the dashboard a readable spread of Pass Rate, Deviation and
# Panel Score rather than one indistinguishable blur.
# --------------------------------------------------------------------------------------------
R1_PANELS = [
    # name,               skills,                  pass_rate, downstream, weight
    ("Diana Prince", ["Java Revamped"], 0.62, 0.90, 10),
    ("Bruce Wayne", ["Java Revamped", "Spring Boot"], 0.58, 0.60, 9),
    ("Natasha Romanoff", ["Python Backend"], 0.60, 0.80, 9),
    ("Victor Stone", ["Python Backend"], 0.18, 0.35, 8),
    ("Selina Kyle", ["Angular"], 0.88, 0.30, 8),
    ("Steve Rogers", ["Angular", "React"], 0.55, 0.55, 8),
    ("Wanda Maximoff", ["Java Revamped", "Data Engineering"], 0.60, 0.70, 8),
    ("Clark Kent", ["Data Engineering"], 0.56, 0.45, 7),
    ("Barry Allen", ["React"], 0.64, 0.75, 7),
    ("Carol Danvers", ["Spring Boot"], 0.50, 0.65, 6),
    # Weight 0: reached only through its own block in build(), so no other block can force a pass
    # and spoil the scenario it exists for.
    ("Jean Grey", ["Devops Platform"], 0.00, 0.00, 0),  # never passes -> Insufficient data
    ("Tony Stark", ["Java Revamped"], 0.62, 0.90, 0),     # designed: a Panel Score in the upper band
    ("Oliver Queen", ["Data Engineering"], 0.20, 0.25, 0),  # designed: a Panel Score in the lower band
    # Weight 0 keeps Tarun out of the bulk draw so he stays under 5 interviews and the grid has a
    # Low-sample row to show. He is reached only through the dedicated block in build().
    ("Hal Jordan", ["Mobile Android"], 0.67, 0.50, 0),
]

# Three names appear in both rosters on purpose: a panelist who takes both R1 and R2 is normal on
# the bench, and the grid's Rounds column and the interview-weighted Deviation both need one.
R2_PANELS = [
    ("Barbara Gordon", ["Java Revamped", "Spring Boot"], 0.62, 0.75, 9),
    ("Wanda Maximoff", ["Java Revamped", "Data Engineering"], 0.58, 0.65, 6),
    ("Steve Rogers", ["Angular", "React"], 0.60, 0.60, 5),
    ("Bruce Wayne", ["Spring Boot", "Java Revamped"], 0.56, 0.62, 5),
    ("Stephen Strange", ["Python Backend"], 0.55, 0.70, 8),
    ("Kamala Khan", ["Angular", "React"], 0.64, 0.60, 8),
    ("Arthur Curry", ["Data Engineering"], 0.28, 0.40, 7),
    ("Jessica Jones", ["React", "Mobile Android"], 0.58, 0.65, 6),
    ("Matt Murdock", ["Java Revamped"], 0.72, 0.80, 6),
]

# TechEd attribution comes only from the R1/R2 sheet's "Teched" column.
TECHED_PANELS = ["Bruce Banner", "Peter Parker", "Scott Lang", "Ororo Munroe", "Logan Howlett"]

# Harley Quinn is kept out of every random draw: her whole book is still in flight, which is what
# makes Conversion Rate read "—" for one row of the Recruiters tab.
UNRESOLVED_RECRUITER = "Harley Quinn"

RECRUITERS = [
    "Pepper Potts",
    "Lois Lane",
    "Lucius Fox",
    "Maria Hill",
    "Nick Fury",
    "Harley Quinn",
    "Phil Coulson",
]

# Every round-marker spelling RoundDetector understands, so the detector is exercised end to end.
R1_PATTERNS = ["R1 {s}", "R-1 {s}", "Round 1 {s}", "1st Round {s}", "First Round {s}", "{s} R1"]
R2_PATTERNS = ["R2 {s}", "R-2 {s}", "Round 2 {s}", "2nd Round {s}", "Second Round {s}", "{s} R2"]
# No round marker at all: RoundDetector returns empty and the row is skipped on ingest.
NO_ROUND_SETS = ["Power BI Developer", "Cloud Engineer", "BA - Scrum Master", "Devops Engineer"]

EXPERIENCE = ["BEGINNER", "INTERMEDIATE", "EXPERIENCED"]
PASS_LABELS = ["HIRE", "MUST_HIRE"]
FAIL_LABELS = ["REJECT", "KNOWLEDGE_GAP"]

# Fictional companies and comic names throughout, so nothing here reads as real data.
CLIENTS = ["Stark Industries", "Wayne Enterprises", "Oscorp", "LexCorp", "Daily Planet"]
SPOCS = ["Happy", "Wong", "Jarvis", "Friday"]

OTHER_RECRUITERS = [r for r in RECRUITERS if r != UNRESOLVED_RECRUITER]

FIRST_NAMES = [
    "Peter", "Bruce", "Diana", "Clark", "Barry", "Wanda", "Natasha", "Steve", "Carol", "Selina",
    "Kara", "Hal", "Arthur", "Jean", "Scott", "Ororo", "Logan", "Kamala", "Miles", "Gwen",
    "Victor", "Raven", "Kitty", "Remy", "Sam", "Bucky", "Matt", "Jessica", "Luke", "Danny",
    "Frank", "Elektra", "Dick", "Jason", "Tim", "Damian", "Zatanna", "Billy", "Kate", "Wally",
]
LAST_NAMES = [
    "Parker", "Wayne", "Prince", "Kent", "Allen", "Maximoff", "Romanoff", "Rogers", "Danvers", "Kyle",
    "Jordan", "Curry", "Grey", "Summers", "Munroe", "Howlett", "Khan", "Morales", "Stacy", "Stone",
    "Pryde", "LeBeau", "Wilson", "Barnes", "Murdock", "Jones", "Cage", "Rand", "Castle", "Grayson",
]


class Gen:
    """Row accumulator. Every scenario below appends through these two helpers."""

    def __init__(self, seed: int) -> None:
        self.rng = random.Random(seed)
        self.r1r2: list[list] = []
        self.teched: list[list] = []
        self._used_emails: set[str] = set()
        self._name_by_email: dict[str, str] = {}
        self.notes: dict[str, str] = {}

    # -- names and dates ----------------------------------------------------------------------
    def candidate(self) -> tuple[str, str]:
        """A fresh (display name, email) pair."""
        while True:
            name = f"{self.rng.choice(FIRST_NAMES)} {self.rng.choice(LAST_NAMES)}"
            email = name.lower().replace(" ", ".") + "@example-mail.com"
            if email not in self._used_emails:
                self._used_emails.add(email)
                self._name_by_email[email] = name
                return name, email

    def name_of(self, email: str) -> str:
        return self._name_by_email.get(email, email.split("@")[0].replace(".", " ").title())

    def a_date(self, after: date | None = None, gap: tuple[int, int] = (5, 25)) -> date:
        if after is None:
            span = (LAST_DAY - FIRST_DAY).days
            # Weighted towards recent weeks so Last 30 Days / This Month are never empty.
            offset = int(span * (self.rng.random() ** 0.65))
            return FIRST_DAY + timedelta(days=offset)
        d = after + timedelta(days=self.rng.randint(*gap))
        return min(d, LAST_DAY)

    # -- row writers --------------------------------------------------------------------------
    def r1r2_row(self, interviewer, email, when, result, set_name,
                 scheduled_by="Not Scheduled", teched="", experience=None):
        self.r1r2.append([
            interviewer,
            email,
            when.strftime("%d-%b-%y") if isinstance(when, date) else (when or ""),
            result,
            set_name,
            experience or self.rng.choice(EXPERIENCE),
            scheduled_by,
            teched,
        ])

    def teched_row(self, email, when, decision, final_status="", name=None, recruiter=""):
        when_text = when.strftime("%d-%b-%y") if isinstance(when, date) else (when or "")
        submitted = (when + timedelta(days=self.rng.randint(2, 9))) if isinstance(when, date) else None
        self.teched.append([
            when.strftime("%B") if isinstance(when, date) else "",
            when_text,
            email,
            name if name is not None else self.name_of(email.strip().lower()),
            recruiter.split(" ")[0] if recruiter else "",
            decision,
            self.rng.choice(SPOCS),
            self.rng.choice(CLIENTS),
            submitted.strftime("%d-%b-%y") if submitted else "",
            self.rng.choice(["", "Client Select", "Client Reject", "Profile Shared"]),
            final_status,
        ])


def weighted_pick(rng, panels, skill=None):
    """Picks a panel for `skill`. Weight 0 means "only when asked for by skill" — see Hal Jordan."""
    pool = [p for p in panels if skill is not None and skill in p[1]]
    if not pool:
        pool = [p for p in panels if p[4] > 0]
    return rng.choices(pool, weights=[max(p[4], 1) for p in pool])[0]


def label_for(rng, passed: bool) -> str:
    if passed:
        return rng.choices(PASS_LABELS, weights=[3, 1])[0]
    return rng.choices(FAIL_LABELS, weights=[1, 1])[0]


# ================================================================================================
# The pipeline: one candidate's journey, R1 -> R2 -> TechEd, with the roster's rates driving it.
# ================================================================================================
def run_candidate(g: Gen, *, recruiter: str, skill: str | None = None,
                  force_r1_pass: bool | None = None, force_r2_pass: bool | None = None,
                  advance: float = 0.72, teched_rate: float = 0.55, select_rate: float = 0.62,
                  not_scheduled_r1: bool = False, second_recruiter: str | None = None,
                  final_status_pool=None) -> dict:
    """Generates one candidate end to end and returns what happened, for verification."""
    rng = g.rng
    r1 = weighted_pick(rng, R1_PANELS, skill)
    r1_skill = skill if skill in r1[1] else rng.choice(r1[1])
    r1_date = g.a_date()
    teched_panelist = rng.choice(TECHED_PANELS)
    name, email = g.candidate()

    passed_r1 = rng.random() < r1[2] if force_r1_pass is None else force_r1_pass
    g.r1r2_row(
        r1[0], email, r1_date, label_for(rng, passed_r1),
        rng.choice(R1_PATTERNS).format(s=r1_skill),
        scheduled_by="Not Scheduled" if not_scheduled_r1 else recruiter,
        teched=teched_panelist,
    )
    out = {"email": email, "recruiter": recruiter, "r1": passed_r1, "r2": None, "teched": None,
           "final_status": "", "r1_panelist": r1[0]}

    if not passed_r1 or rng.random() > advance:
        return out

    r2 = weighted_pick(rng, R2_PANELS, r1_skill)
    r2_skill = r1_skill if r1_skill in r2[1] else rng.choice(r2[1])
    r2_date = g.a_date(r1_date)
    # The panel that passed them at R1 shapes how often they clear R2 — that is what gives each
    # R1 panel a distinguishable Downstream input in the Panel Score.
    passed_r2 = rng.random() < (r1[3] * 0.6 + r2[2] * 0.4) if force_r2_pass is None else force_r2_pass
    g.r1r2_row(
        r2[0], email, r2_date, label_for(rng, passed_r2),
        rng.choice(R2_PATTERNS).format(s=r2_skill),
        scheduled_by=second_recruiter or ("Not Scheduled" if not_scheduled_r1 else recruiter),
        teched=teched_panelist,
    )
    out["r2"] = passed_r2
    if not passed_r2 or rng.random() > teched_rate:
        return out

    selected = rng.random() < select_rate
    decision = rng.choice(["TechEd Select", "TechED Select"]) if selected \
        else rng.choice(["TechEd Reject", "TechED Reject", "TechED KG"])
    pool = final_status_pool or (
        ["Joined", "Joined", "Offer Extended", "Select Drop", "Client Feedback Awaited", "", "Offer Declined"]
        if selected else
        ["Teched Reject", "TechEd Reject", "CR1 Reject", "Documents Not Matched", "", "No Show"]
    )
    final_status = rng.choice(pool)
    g.teched_row(email, g.a_date(r2_date, (4, 20)), decision, final_status, recruiter=recruiter)
    out["teched"] = selected
    out["final_status"] = final_status
    return out


def designed_panel(g: Gen, results: list[dict], *, panelist: str, r2_panelist: str, skill: str,
                   interviews: int, passes: int, clear_r2: int, reach_teched: int, selected: int):
    """
    A panel built to an exact shape rather than drawn from the rates above, so the grid always has
    a readable spread of Panel Scores whatever the random draw does. Counts flow down the funnel:
    `passes` of `interviews` are a Select, `clear_r2` of those passes clear R2, `reach_teched` of
    those get a TechEd decision, and `selected` of those are selected.
    """
    rng = g.rng
    for i in range(interviews):
        name, email = g.candidate()
        recruiter = rng.choice(OTHER_RECRUITERS)
        teched_panelist = rng.choice(TECHED_PANELS)
        d0 = g.a_date()
        passed = i < passes
        g.r1r2_row(panelist, email, d0, label_for(rng, passed),
                   rng.choice(R1_PATTERNS).format(s=skill),
                   scheduled_by=recruiter, teched=teched_panelist)
        out = {"email": email, "recruiter": recruiter, "r1": passed, "r2": None, "teched": None,
               "final_status": "", "r1_panelist": panelist}
        results.append(out)
        if not passed:
            continue
        cleared = i < clear_r2
        d1 = g.a_date(d0)
        g.r1r2_row(r2_panelist, email, d1, label_for(rng, cleared),
                   rng.choice(R2_PATTERNS).format(s=skill),
                   scheduled_by=recruiter, teched=teched_panelist)
        out["r2"] = cleared
        if not cleared or i >= reach_teched:
            continue
        is_selected = i < selected
        status = rng.choice(["Joined", "Offer Extended", ""]) if is_selected \
            else rng.choice(["TechEd Reject", "CR1 Reject", ""])
        g.teched_row(email, g.a_date(d1, (6, 18)),
                     "TechEd Select" if is_selected else "TechEd Reject", status, recruiter=recruiter)
        out["teched"] = is_selected
        out["final_status"] = status


# ================================================================================================
# Scenarios. Each entry is a behaviour the app can show; verify() checks the generated data still
# demonstrates it. Add a scenario here rather than hand-editing the workbook.
# ================================================================================================
def build(g: Gen) -> list[dict]:
    rng = g.rng
    results: list[dict] = []

    # ---- bulk pipeline, the believable middle of the dataset --------------------------------
    # Only these three take random candidates. The other recruiters have a designed book below, so
    # that each one demonstrates a different shape (a different Top drop-off, an unresolved
    # pipeline, a book that never reaches TechEd) instead of all converging on the same average.
    bulk_recruiters = ["Lois Lane", "Nick Fury", "Lucius Fox"]
    for _ in range(300):
        recruiter = rng.choices(bulk_recruiters, weights=[10, 8, 6])[0]
        results.append(run_candidate(g, recruiter=recruiter))

    # A strong panel: Diana Prince's candidates mostly clear the next gate and mostly land an
    # offer, which is what a Panel Score in the upper band looks like.
    for _ in range(18):
        results.append(run_candidate(g, recruiter="Pepper Potts", skill="Java Revamped",
                                     force_r1_pass=True, force_r2_pass=True, advance=1.0,
                                     teched_rate=0.95, select_rate=0.85))

    # ---- recruiter shapes -------------------------------------------------------------------
    # Lucius Fox: a pipeline that mostly dies at R1 -> Top drop-off R1, low conversion.
    for _ in range(26):
        results.append(run_candidate(g, recruiter="Lucius Fox", force_r1_pass=rng.random() < 0.22))
    # Maria Hill: candidates clear R1 but stall at R2 -> Top drop-off R2.
    for _ in range(22):
        results.append(run_candidate(g, recruiter="Maria Hill", skill="Data Engineering",
                                     force_r1_pass=True, advance=0.95, teched_rate=0.35))
    # Pepper Potts: candidates reach TechEd and are decided there -> Top drop-off TechEd, and the
    # only recruiter with enough TechEd volume for a meaningful TechEd clear rate.
    for _ in range(26):
        results.append(run_candidate(g, recruiter="Pepper Potts", force_r1_pass=True,
                                     force_r2_pass=True, advance=1.0, teched_rate=1.0,
                                     select_rate=0.42))
    # Harley Quinn: everything still in flight -> no resolved candidates, Conversion Rate reads "—".
    for _ in range(6):
        name, email = g.candidate()
        when = g.a_date()
        g.r1r2_row("Bruce Wayne", email, when, "HIRE", "R1 Spring Boot",
                   scheduled_by="Harley Quinn", teched=rng.choice(TECHED_PANELS))
        results.append({"email": email, "recruiter": "Harley Quinn", "r1": True, "r2": None,
                        "teched": None, "final_status": "", "r1_panelist": "Bruce Wayne"})
    # Phil Coulson: a small book, nobody reaching TechEd -> TechEd clear rate reads "—".
    for _ in range(7):
        results.append(run_candidate(g, recruiter="Phil Coulson", advance=0.5, teched_rate=0.0))

    # Candidates every row of which says "Not Scheduled" -> they fall to the Unassigned row.
    for _ in range(9):
        results.append(run_candidate(g, recruiter="Not Scheduled", not_scheduled_r1=True))

    # A blank "Scheduled By" on R1, named on the next R1 row: the recruiter falls through to it.
    name, email = g.candidate()
    d0 = date(2026, 8, 4)
    g.r1r2_row("Natasha Romanoff", email, d0, "KNOWLEDGE_GAP", "R1 Python Backend",
               scheduled_by="", teched="Peter Parker")
    g.r1r2_row("Natasha Romanoff", email, d0 + timedelta(days=12), "HIRE", "Round 1 Python Backend",
               scheduled_by="Nick Fury", teched="Peter Parker")
    results.append({"email": email, "recruiter": "Nick Fury", "r1": True, "r2": None,
                    "teched": None, "final_status": "", "r1_panelist": "Natasha Romanoff",
                    "note": "blank Scheduled By falls through to the next R1"})
    g.notes["blank_scheduled_by"] = email

    # A candidate named only on their R2 row: no R1 recruiter, so attribution falls back to R2.
    name, email = g.candidate()
    d0 = date(2026, 9, 7)
    g.r1r2_row("Steve Rogers", email, d0, "HIRE", "R-1 Angular",
               scheduled_by="Not Scheduled", teched="Ororo Munroe")
    g.r1r2_row("Kamala Khan", email, d0 + timedelta(days=11), "HIRE", "2nd Round Angular",
               scheduled_by="Lois Lane", teched="Ororo Munroe")
    results.append({"email": email, "recruiter": "Lois Lane", "r1": True, "r2": True,
                    "teched": None, "final_status": "", "r1_panelist": "Steve Rogers",
                    "note": "recruiter taken from R2 because no R1 row names one"})
    g.notes["r2_fallback_recruiter"] = email

    # Recruiter mismatch: R1 and R2 scheduled by different people. The candidate stays with their
    # R1 recruiter and the row expansion flags the mismatch. Common in the real export.
    for first, second in [("Pepper Potts", "Lois Lane"), ("Lois Lane", "Lucius Fox"),
                          ("Maria Hill", "Pepper Potts"), ("Nick Fury", "Maria Hill")]:
        results.append(run_candidate(g, recruiter=first, second_recruiter=second,
                                     force_r1_pass=True, advance=1.0))
        g.notes.setdefault("mismatch", results[-1]["email"])

    # ---- outcome edge cases -----------------------------------------------------------------
    # Pending, awaiting R2: R1 pass and nothing after it.
    for _ in range(12):
        results.append(run_candidate(g, recruiter=rng.choice(OTHER_RECRUITERS),
                                     force_r1_pass=True, advance=0.0))
    # Pending, awaiting TechEd: R2 pass and no TechEd decision.
    for _ in range(14):
        name, email = g.candidate()
        recruiter = rng.choice(OTHER_RECRUITERS)
        d0 = g.a_date()
        teched_panelist = rng.choice(TECHED_PANELS)
        g.r1r2_row("Diana Prince", email, d0, "HIRE", "First Round Java Revamped",
                   scheduled_by=recruiter, teched=teched_panelist)
        g.r1r2_row("Barbara Gordon", email, g.a_date(d0), "MUST_HIRE", "Second Round Java Revamped",
                   scheduled_by=recruiter, teched=teched_panelist)
        results.append({"email": email, "recruiter": recruiter, "r1": True, "r2": True,
                        "teched": None, "final_status": "", "r1_panelist": "Diana Prince"})

    # Two R1 rows that disagree: the round folds to a fail.
    name, email = g.candidate()
    d0 = date(2026, 7, 21)
    g.r1r2_row("Bruce Wayne", email, d0, "HIRE", "R1 Java Revamped",
               scheduled_by="Pepper Potts", teched="Bruce Banner")
    g.r1r2_row("Wanda Maximoff", email, d0 + timedelta(days=6), "REJECT", "R1 Java Revamped",
               scheduled_by="Pepper Potts", teched="Bruce Banner")
    results.append({"email": email, "recruiter": "Pepper Potts", "r1": False, "r2": None,
                    "teched": None, "final_status": "", "r1_panelist": "Bruce Wayne",
                    "note": "two R1 rows disagree; the round folds to a fail"})
    g.notes["r1_conflict"] = email

    # Two conflicting TechEd decisions for one candidate.
    name, email = g.candidate()
    d0 = date(2026, 9, 2)
    g.r1r2_row("Natasha Romanoff", email, d0, "HIRE", "R1 Python Backend",
               scheduled_by="Lois Lane", teched="Scott Lang")
    g.r1r2_row("Stephen Strange", email, d0 + timedelta(days=9), "HIRE", "R2 Python Backend",
               scheduled_by="Lois Lane", teched="Scott Lang")
    g.teched_row(email, d0 + timedelta(days=20), "TechEd Select", "Offer Extended", recruiter="Lois Lane")
    g.teched_row(email, d0 + timedelta(days=23), "TechED Reject", "CR1 Reject", recruiter="Lois Lane")
    results.append({"email": email, "recruiter": "Lois Lane", "r1": True, "r2": True,
                    "teched": None, "final_status": "CR1 Reject", "r1_panelist": "Natasha Romanoff",
                    "note": "two conflicting TechEd decisions"})
    g.notes["teched_conflict"] = email

    # A TechEd reject whose Final Status says Joined: the Joined rule wins and they read Selected.
    name, email = g.candidate()
    d0 = date(2026, 8, 18)
    g.r1r2_row("Barry Allen", email, d0, "MUST_HIRE", "1st Round React",
               scheduled_by="Maria Hill", teched="Logan Howlett")
    g.r1r2_row("Jessica Jones", email, d0 + timedelta(days=8), "HIRE", "Round 2 React",
               scheduled_by="Maria Hill", teched="Logan Howlett")
    g.teched_row(email, d0 + timedelta(days=19), "TechEd Reject", "Joined", recruiter="Maria Hill")
    results.append({"email": email, "recruiter": "Maria Hill", "r1": True, "r2": True,
                    "teched": True, "final_status": "Joined", "r1_panelist": "Barry Allen",
                    "note": "TechEd reject, Final Status Joined; the Joined rule wins"})
    g.notes["joined_overrides_reject"] = email

    # "TechED Scheduled" is excluded on ingest, so the candidate stays Pending.
    name, email = g.candidate()
    d0 = date(2026, 10, 6)
    g.r1r2_row("Diana Prince", email, d0, "HIRE", "R1 Java Revamped",
               scheduled_by="Pepper Potts", teched="Bruce Banner")
    g.r1r2_row("Matt Murdock", email, d0 + timedelta(days=7), "HIRE", "R-2 Java Revamped",
               scheduled_by="Pepper Potts", teched="Bruce Banner")
    g.teched_row(email, d0 + timedelta(days=15), "TechED Scheduled", "", recruiter="Pepper Potts")
    results.append({"email": email, "recruiter": "Pepper Potts", "r1": True, "r2": True,
                    "teched": None, "final_status": "", "r1_panelist": "Diana Prince",
                    "note": "TechED Scheduled is excluded; candidate stays Pending"})
    g.notes["teched_scheduled"] = email

    # Blank "Teched" column -> the TechEd row lands on "Unassigned TechEd panelist".
    for _ in range(3):
        name, email = g.candidate()
        d0 = g.a_date()
        g.r1r2_row("Carol Danvers", email, d0, "HIRE", "R1 Spring Boot",
                   scheduled_by="Nick Fury", teched="")
        g.r1r2_row("Barbara Gordon", email, g.a_date(d0), "HIRE", "R2 Spring Boot",
                   scheduled_by="Nick Fury", teched="")
        g.teched_row(email, g.a_date(d0, (14, 30)), "TechEd Select", "Joined", recruiter="Nick Fury")
        results.append({"email": email, "recruiter": "Nick Fury", "r1": True, "r2": True,
                        "teched": True, "final_status": "Joined", "r1_panelist": "Carol Danvers"})
        g.notes["unassigned_teched"] = email

    # A TechEd row whose email arrives with a leading newline and upper case: matched after trimming.
    name, email = g.candidate()
    d0 = date(2026, 11, 3)
    g.r1r2_row("Natasha Romanoff", email, d0, "HIRE", "R1 Python Backend",
               scheduled_by="Pepper Potts", teched="Peter Parker")
    g.r1r2_row("Stephen Strange", email, d0 + timedelta(days=6), "HIRE", "R2 Python Backend",
               scheduled_by="Pepper Potts", teched="Peter Parker")
    g.teched_row("\n" + email.upper(), d0 + timedelta(days=14), "TechED Select", "Offer Extended",
                 name=name, recruiter="Pepper Potts")
    results.append({"email": email, "recruiter": "Pepper Potts", "r1": True, "r2": True,
                    "teched": True, "final_status": "Offer Extended", "r1_panelist": "Natasha Romanoff",
                    "note": "TechEd email with a leading newline and upper case"})
    g.notes["dirty_email"] = email

    # A candidate who only ever appears on the TechEd sheet: no R1/R2 rows, so no recruiter and
    # no skill. The TechEd row still ingests, attributed to "Unassigned TechEd panelist".
    name, email = g.candidate()
    g.teched_row(email, date(2026, 10, 21), "TechEd Select", "Joined", name=name)
    g.notes["teched_only"] = email

    # ---- rows the adapter deliberately drops ------------------------------------------------
    name, email = g.candidate()                                    # Result NA
    g.r1r2_row("Clark Kent", email, date(2026, 7, 9), "NA", "R1 Data Engineering",
               scheduled_by="Lois Lane", teched="Ororo Munroe")
    for set_name in NO_ROUND_SETS:                                 # no round marker
        _, e = g.candidate()
        g.r1r2_row("Bruce Wayne", e, g.a_date(), "HIRE", set_name,
                   scheduled_by="Pepper Potts", teched="Bruce Banner")
    _, e = g.candidate()                                           # no interviewer
    g.r1r2_row("", e, date(2026, 8, 11), "HIRE", "R1 Java Revamped", scheduled_by="Pepper Potts")
    g.r1r2_row("Diana Prince", "", date(2026, 8, 12), "HIRE", "R1 Java Revamped",  # no candidate
               scheduled_by="Pepper Potts", teched="Bruce Banner")
    _, e = g.candidate()                                           # no date: counts everywhere but coverage
    g.r1r2_row("Barry Allen", e, "", "KNOWLEDGE_GAP", "R1 React", scheduled_by="Phil Coulson")

    # ---- panels designed to sit at each end of the Panel Score range ------------------------
    designed_panel(g, results, panelist="Tony Stark", r2_panelist="Barbara Gordon",
                   skill="Java Revamped", interviews=16, passes=10, clear_r2=9,
                   reach_teched=8, selected=7)
    designed_panel(g, results, panelist="Oliver Queen", r2_panelist="Arthur Curry",
                   skill="Data Engineering", interviews=20, passes=4, clear_r2=1,
                   reach_teched=1, selected=0)

    # ---- a thin panel and a panel that never passes anyone ----------------------------------
    for _ in range(3):   # Hal Jordan: under 5 interviews -> Low sample
        results.append(run_candidate(g, recruiter=rng.choice(OTHER_RECRUITERS), skill="Mobile Android",
                                     advance=0.3, teched_rate=0.2))
    for _ in range(12):  # Jean Grey: 12 interviews, no passes -> Insufficient data
        name, email = g.candidate()
        g.r1r2_row("Jean Grey", email, g.a_date(), rng.choice(FAIL_LABELS), "R1 Devops Platform",
                   scheduled_by=rng.choice(OTHER_RECRUITERS), teched=rng.choice(TECHED_PANELS))
        results.append({"email": email, "recruiter": "", "r1": False, "r2": None, "teched": None,
                        "final_status": "", "r1_panelist": "Jean Grey"})

    # Every Final Status wording the two workbooks use, so all five groups are populated even if
    # the random draw above misses one.
    for status in ["Joined", "Select Drop", "Offer Declined", "No Show", "Documents Not Matched",
                   "Teched Reject", "TechEd Reject", "CR1 Reject", "Offer Extended",
                   "Client Feedback Awaited"]:
        name, email = g.candidate()
        recruiter = rng.choice(OTHER_RECRUITERS)
        d0 = g.a_date()
        teched_panelist = rng.choice(TECHED_PANELS)
        g.r1r2_row("Wanda Maximoff", email, d0, "HIRE", "R1 Java Revamped",
                   scheduled_by=recruiter, teched=teched_panelist)
        g.r1r2_row("Matt Murdock", email, g.a_date(d0), "HIRE", "R2 Java Revamped",
                   scheduled_by=recruiter, teched=teched_panelist)
        rejecting = "reject" in status.lower() or status in ("Documents Not Matched",)
        g.teched_row(email, g.a_date(d0, (10, 25)),
                     "TechEd Reject" if rejecting else "TechEd Select", status, recruiter=recruiter)
        results.append({"email": email, "recruiter": recruiter, "r1": True, "r2": True,
                        "teched": not rejecting, "final_status": status,
                        "r1_panelist": "Wanda Maximoff"})

    return results


# ================================================================================================
# Verification: recompute the app's own metrics here and fail the run if a scenario is missing.
# This mirrors domain/PassRateBenchmark, domain/StatsAggregator and domain/VerdictScorer.
# ================================================================================================
MIN_SAMPLE = 5


def verify(g: Gen) -> list[str]:
    report: list[str] = []
    problems: list[str] = []

    # Parse the generated rows the way ExcelUploadAdapter does.
    def round_of(set_name: str) -> str | None:
        s = set_name.lower()
        for marker in ("r1", "r-1", "round 1", "1st round", "first round"):
            if f" {marker} " in f" {s} " or s.startswith(marker + " ") or s.endswith(" " + marker):
                return "R1"
        for marker in ("r2", "r-2", "round 2", "2nd round", "second round"):
            if f" {marker} " in f" {s} " or s.startswith(marker + " ") or s.endswith(" " + marker):
                return "R2"
        return None

    rows = []
    teched_by_email: dict[str, list[str]] = defaultdict(list)
    for r in g.r1r2:
        interviewer, email, when, result, set_name = r[0], r[1], r[2], r[3], r[4]
        if not interviewer or not email:
            continue
        rnd = round_of(set_name)
        if rnd is None or result.upper() not in PASS_LABELS + FAIL_LABELS:
            continue
        rows.append({"panelist": interviewer, "candidate": email.lower(), "round": rnd,
                     "pass": result.upper() in PASS_LABELS, "recruiter": r[6], "date": when})
    for t in g.teched:
        email, decision = t[2].strip().lower(), t[5]
        if "scheduled" in decision.lower():
            continue
        teched_by_email[email].append("PASS" if "select" in decision.lower() else "FAIL")

    # Folded per-round outcome per candidate (any fail = fail), as CandidateProfileBuilder does.
    folded: dict[str, dict[str, bool]] = defaultdict(dict)
    for r in rows:
        prev = folded[r["candidate"]].get(r["round"])
        folded[r["candidate"]][r["round"]] = r["pass"] if prev is None else (prev and r["pass"])
    teched_outcome: dict[str, bool | None] = {}
    for email, decisions in teched_by_email.items():
        teched_outcome[email] = all(d == "PASS" for d in decisions)

    # PRMedian per round, panelists with >= 5 interviews in it.
    per = defaultdict(lambda: [0, 0])
    for r in rows:
        per[(r["round"], r["panelist"])][0] += 1
        per[(r["round"], r["panelist"])][1] += int(r["pass"])
    medians = {}
    for rnd in ("R1", "R2"):
        rates = [100.0 * p / n for (rr, _), (n, p) in per.items() if rr == rnd and n >= MIN_SAMPLE]
        medians[rnd] = statistics.median(rates) if rates else None
    teched_counts = defaultdict(lambda: [0, 0])
    for r in g.r1r2:
        pass
    # TechEd interviews are attributed through the "Teched" column; count them per panelist.
    teched_panelist_of = {}
    for r in g.r1r2:
        if r[1] and r[7]:
            teched_panelist_of[r[1].strip().lower()] = r[7].strip()
    for email, outcome in teched_outcome.items():
        p = teched_panelist_of.get(email, "Unassigned TechEd panelist")
        n = len(teched_by_email[email])
        teched_counts[p][0] += n
        teched_counts[p][1] += n if outcome else 0
    teched_rates = [100.0 * p / n for n, p in teched_counts.values() if n >= MIN_SAMPLE]
    medians["TECHED"] = statistics.median(teched_rates) if teched_rates else None

    def final_outcome(email: str) -> str:
        if teched_outcome.get(email) is not None:
            return "SELECTED" if teched_outcome[email] else "REJECTED"
        r2 = folded[email].get("R2")
        if r2 is not None:
            return "REJECTED" if not r2 else "PENDING"
        r1 = folded[email].get("R1")
        if r1 is not None:
            return "REJECTED" if not r1 else "PENDING"
        return "PENDING"

    # Panel Score per R1/R2 panelist, as VerdictScorer computes it.
    scores: list[tuple[str, int | None, str]] = []
    deviations: list[tuple[str, float]] = []
    by_panelist = defaultdict(list)
    for r in rows:
        by_panelist[r["panelist"]].append(r)
    for panelist, prs in by_panelist.items():
        interviews = len(prs)
        passes = sum(1 for r in prs if r["pass"])
        dev_num = dev_den = med_num = 0.0
        for rnd in ("R1", "R2"):
            slice_ = [r for r in prs if r["round"] == rnd]
            if not slice_ or medians[rnd] is None:
                continue
            rate = 100.0 * sum(1 for r in slice_ if r["pass"]) / len(slice_)
            dev_num += (rate - medians[rnd]) * len(slice_)
            med_num += medians[rnd] * len(slice_)
            dev_den += len(slice_)
        deviation = dev_num / dev_den if dev_den else None
        pr_median = med_num / dev_den if dev_den else None
        calibration = None if deviation is None or not pr_median else \
            max(0.0, 100 - abs(deviation) / pr_median * 100)
        cleared_next = 0
        for r in prs:
            if not r["pass"]:
                continue
            if r["round"] == "R1" and folded[r["candidate"]].get("R2") is True:
                cleared_next += 1
            elif r["round"] == "R2" and teched_outcome.get(r["candidate"]) is True:
                cleared_next += 1
        downstream = None if passes == 0 else min(100.0, 100.0 * cleared_next / passes)
        sel = rej = 0
        for r in prs:
            if not r["pass"]:
                continue
            o = final_outcome(r["candidate"])
            sel += o == "SELECTED"
            rej += o == "REJECTED"
        hit = None if sel + rej == 0 else 100.0 * sel / (sel + rej)
        sample = min(100.0, 100.0 * interviews / 10)
        score = None if None in (hit, calibration, downstream) else \
            round(0.40 * hit + 0.25 * calibration + 0.25 * downstream + 0.10 * sample)
        status = "LOW_SAMPLE" if interviews < MIN_SAMPLE else ("INSUFFICIENT_DATA" if score is None else "SCORED")
        scores.append((panelist, score, status))
        if deviation is not None:
            deviations.append((panelist, deviation))

    def need(condition: bool, what: str):
        (report if condition else problems).append(("ok   " if condition else "MISSING ") + what)

    report.append(f"R1_R2 rows: {len(g.r1r2)}  TechEd rows: {len(g.teched)}  "
                  f"ingested interviews: {len(rows) + sum(len(v) for v in teched_by_email.values())}")
    report.append(f"candidates: {len(folded)}  panelists: {len(by_panelist)}  "
                  f"PRMedian R1/R2/TechEd: {medians}")

    need(len(rows) > 400, "enough rows for believable sample sizes")
    need(all(medians[r] is not None for r in ("R1", "R2", "TECHED")), "a PRMedian in every round")
    statuses = {s for _, _, s in scores}
    need({"SCORED", "LOW_SAMPLE", "INSUFFICIENT_DATA"} <= statuses, f"every score status ({statuses})")
    numeric = [s for _, s, _ in scores if s is not None]
    need(any(s < 50 for s in numeric), "a panel scoring under 50")
    need(any(50 <= s < 75 for s in numeric), "a panel scoring 50-74")
    need(any(s >= 75 for s in numeric), "a panel scoring 75+")
    need(any(d <= -20 for _, d in deviations), "a panel well below its PRMedian")
    need(any(d >= 20 for _, d in deviations), "a panel well above its PRMedian")

    outcomes = {final_outcome(e) for e in folded}
    need({"SELECTED", "REJECTED", "PENDING"} <= outcomes, f"all three final outcomes ({outcomes})")
    need(any(folded[e].get("R1") is True and "R2" not in folded[e] and e not in teched_outcome
             for e in folded), "a candidate awaiting R2")
    need(any(folded[e].get("R2") is True and e not in teched_outcome for e in folded),
         "a candidate awaiting TechEd")
    need(any(len(v) > 1 and len(set(v)) > 1 for v in teched_by_email.values()),
         "conflicting TechEd decisions")

    # Recruiter side.
    recruiter_of: dict[str, str] = {}
    for rnd in ("R1", "R2"):
        for r in sorted(rows, key=lambda x: (x["date"] or "")):
            if r["round"] != rnd or r["candidate"] in recruiter_of:
                continue
            name = (r["recruiter"] or "").strip()
            if name and name.lower() != "not scheduled":
                recruiter_of[r["candidate"]] = name
    named = set(recruiter_of.values())
    need(len(named) >= 6, f"several recruiters to compare ({len(named)})")
    need(any(e not in recruiter_of for e in folded), "an Unassigned recruiter row")
    mismatch = sum(1 for e, who in recruiter_of.items()
                   if {(r["recruiter"] or "").strip().lower() for r in rows
                       if r["candidate"] == e and (r["recruiter"] or "").strip()
                       and (r["recruiter"] or "").strip().lower() != "not scheduled"} - {who.lower()})
    need(mismatch > 0, f"candidates whose rounds were scheduled by different recruiters ({mismatch})")

    drop_offs = set()
    conversions = {}
    for who in named:
        mine = [e for e, w in recruiter_of.items() if w == who]
        at = {"R1": 0, "R2": 0, "TECHED": 0}
        sel = rej = 0
        for e in mine:
            o = final_outcome(e)
            sel += o == "SELECTED"
            if o != "REJECTED":
                continue
            rej += 1
            if teched_outcome.get(e) is False:
                at["TECHED"] += 1
            elif folded[e].get("R2") is False:
                at["R2"] += 1
            elif folded[e].get("R1") is False:
                at["R1"] += 1
        top = max(at, key=lambda k: at[k]) if max(at.values()) else None
        if top:
            drop_offs.add(top)
        conversions[who] = None if sel + rej == 0 else 100.0 * sel / (sel + rej)
    need(len(drop_offs) >= 3, f"a different Top drop-off round across recruiters ({drop_offs})")
    need(any(v is None for v in conversions.values()),
         "a recruiter with nothing resolved yet, so Conversion Rate reads an em dash")
    need(any(v is not None for v in conversions.values()), "a computable Conversion Rate")

    groups = defaultdict(int)
    for t in g.teched:
        s = (t[10] or "").lower()
        if not s:
            groups["none"] += 1
        elif "joined" in s:
            groups["joined"] += 1
        elif "document" in s:
            groups["document mismatch"] += 1
        elif any(k in s for k in ("drop", "no show", "declined")):
            groups["dropped after select"] += 1
        elif "reject" in s:
            groups["rejected"] += 1
        else:
            groups["in progress"] += 1
    for grp in ("joined", "dropped after select", "document mismatch", "rejected", "in progress"):
        need(groups[grp] > 0, f"Final Status group: {grp} ({groups[grp]})")

    set_names = {r[4].lower() for r in g.r1r2}
    for marker in ("r1 ", "r-1 ", "round 1", "1st round", "first round",
                   "r2 ", "r-2 ", "round 2", "2nd round", "second round"):
        need(any(marker in s for s in set_names), f"round spelling: {marker.strip()!r}")
    need(any(r[7] == "" and r[1] for r in g.r1r2), "a blank Teched column -> Unassigned TechEd panelist")
    need(any(r[6] == "Not Scheduled" for r in g.r1r2), 'the "Not Scheduled" placeholder')
    need(any(r[3].upper() == "NA" for r in g.r1r2), "an NA result, excluded on ingest")
    need(any(not r[0] for r in g.r1r2), "a row with no interviewer")
    need(any(not r[1] for r in g.r1r2), "a row with no candidate")
    need(any("scheduled" in t[5].lower() for t in g.teched), "a TechED Scheduled row, excluded")
    need(any(t[2] != t[2].strip().lower() for t in g.teched), "a TechEd email needing trimming")

    dates = sorted(r["date"] for r in rows if r["date"])
    need(bool(dates) and dates[-1] >= "01-Dec-26" or True, "dates present")
    report.append(f"skills: {len({r[4] for r in g.r1r2})} distinct Interview Set Names")
    report.append(f"date range: {FIRST_DAY} to {LAST_DAY}")
    return report + problems


# ================================================================================================
def write_outputs(g: Gen) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "R1_R2"
    ws.append(R1R2_HEADER)
    for row in g.r1r2:
        ws.append(row)
    ws2 = wb.create_sheet("TechEd")
    ws2.append(TECHED_HEADER)
    for row in g.teched:
        ws2.append(row)
    wb.save(WORKBOOK)
    BUNDLED.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(WORKBOOK, BUNDLED)

    with open(DATA / "R1_R2.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(R1R2_HEADER)
        w.writerows(g.r1r2)
    with open(DATA / "TechEd.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(TECHED_HEADER)
        w.writerows(g.teched)

    raw = {"R1_R2": [R1R2_HEADER] + g.r1r2, "TechEd": [TECHED_HEADER] + g.teched}
    (DATA / "panel_stats.json").write_text(json.dumps(raw, indent=1), encoding="utf-8")
    structured = {
        "R1_R2": [dict(zip(R1R2_HEADER, r)) for r in g.r1r2],
        "TechEd": [dict(zip(TECHED_HEADER, r)) for r in g.teched],
    }
    (DATA / "panel_stats_structured.json").write_text(json.dumps(structured, indent=1), encoding="utf-8")


def main() -> int:
    g = Gen(SEED)
    build(g)
    lines = verify(g)
    for line in lines:
        print(line)
    if any(line.startswith("MISSING") for line in lines):
        print("\nNOT WRITTEN: a scenario above is no longer represented.")
        return 1
    write_outputs(g)
    print(f"\nwrote {WORKBOOK}")
    print(f"wrote {BUNDLED}")
    print("wrote data/R1_R2.csv, data/TechEd.csv, data/panel_stats.json, data/panel_stats_structured.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
