# Panelytics Dataset Summary

This document provides a clean, machine-readable reference for the extracted Panelytics dataset from `Panel_stats.xlsx`.

## Dataset Overview

- **Source File**: `d:/Code/panelytics-app/Panel_stats.xlsx`
- **Extracted Formats**: 
  - `d:/Code/panelytics-app/data/panel_stats_structured.json` (Structured JSON)
  - `d:/Code/panelytics-app/data/R1_R2_Interviews.csv` (CSV for Round 1 & Round 2)
  - `d:/Code/panelytics-app/data/TechEd.csv` (CSV for TechEd Stage)

---

## 1. Sheet: `R1_R2_Interviews`

- **Total Records**: 108
- **Headers / Columns**:
  1. `Interviewer`: Name of the interviewing panelist.
  2. `Candidate`: Candidate name or identifier.
  3. `Interview`: Interview date / timestamp.
  4. `Result`: Interview evaluation outcome (`HIRE, KNOWLEDGE_GAP, MUST_HIRE, NA, REJECT`).
  5. `Interview Set Name`: Interview stage/track (e.g., R1, R2, Skill Assessment).
  6. `Candidate Experience Level`: Seniority / YOE level.
  7. `Scheduled By`: TA / recruiter name.
  8. `TechEd`: Assigned TechEd interviewer name.

### Sample Record (JSON)
```json
{
  "Interviewer": "Rahul Mehta",
  "Candidate": "ananya.nambiar@gmail.com",
  "Interview": "16-Mar-26",
  "Result": "HIRE",
  "Interview Set Name": "R1 Java",
  "Candidate Experience Level": "2-5 yrs",
  "Scheduled By": "Talent Ops - Kavya",
  "TechEd": "Rohan Desai"
}
```

---

## 2. Sheet: `TechEd`

- **Total Records**: 33
- **Headers / Columns**:
  1. `CandidateEmail`: Primary key connecting candidate to R1/R2 rounds.
  2. `Candidate Name`: Full candidate name.
  3. `TechED Decision`: Final TechEd evaluation decision (`TechEd Reject - Knowledge Gap, TechEd Scheduled, TechEd Select`).
  4. `Profile Shared Date`: Date profile was shared.
  5. `Final Status`: Hiring outcome (`Documents Not Matched, Joined, Offer Declined, Offer Extended`).

### Sample Record (JSON)
```json
{
  "CandidateEmail": "ananya.nambiar@gmail.com",
  "Candidate Name": "Ananya Nambiar",
  "TechED Decision": "TechEd Select",
  "Profile Shared Date": "18-Mar-26",
  "Final Status": "Offer Extended"
}
```

---

## Relational Linkage
- `R1_R2_Interviews.Candidate` links to `TechEd.CandidateEmail` / `TechEd.Candidate Name` to calculate downstream pass rate, hit ratio, and final hire conversion.
