package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Same scenario as the standalone smoke test run in the sandbox during
 * development (see README "Verification") — kept here as the real,
 * CI-runnable version of that check.
 */
class StatsAggregatorTest {

    @Test
    void groupsByPanelistSkillRoundAndComputesHitRatio() {
        List<InterviewRow> rows = buildSampleRows();
        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> result = StatsAggregator.aggregate(rows, profiles, decisions,
                StatsAggregator.Options.defaultFunnel());

        AggregatedRow aliceR1 = result.stream().filter(r -> "Alice Sharma".equals(r.panelist())).findFirst().orElseThrow();
        assertEquals(6, aliceR1.interviews());
        assertEquals(5, aliceR1.passes());
        assertEquals(20.0, aliceR1.hitRatioPct());
    }

    @Test
    void funnelColumnsAreNullWhenNotGroupedByRound() {
        List<InterviewRow> rows = buildSampleRows();
        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        Map<String, String> directors = Map.of("Alice Sharma", "Director A", "Bob Iyer", "Director B");
        List<AggregatedRow> byDirector = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.DIRECTOR), directors, false));

        assertEquals(2, byDirector.size());
        assertTrue(byDirector.stream().allMatch(r -> r.clearedR2() == null && r.clearedTechEd() == null));
    }

    @Test
    void panelistRowCollectsEveryDistinctSkillEvenThoughSkillItselfIsNull() {
        // buildSampleRows() gives Alice Sharma six R1 interviews all under "Java Revamped" plus,
        // here, one more under a different skill — grouping by PANELIST alone collapses skill()
        // to null (docs/archive/VERDICT_TABLE_SPEC.md / AggregatedRow's own javadoc), but skills() should still
        // report every distinct raw skill her interviews actually touched.
        List<InterviewRow> rows = new java.util.ArrayList<>(buildSampleRows());
        rows.add(new InterviewRow("Alice Sharma", "c7@x.com", "", "Python", Round.R1, RowOutcome.PASS,
                LocalDate.of(2026, 1, 20), "R1 Python", "", false, "HIRE"));

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> byPanelist = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.PANELIST), Map.of(), false));

        AggregatedRow alice = byPanelist.stream().filter(r -> "Alice Sharma".equals(r.panelist())).findFirst().orElseThrow();
        assertNull(alice.skill());
        assertEquals(Set.of("Java Revamped", "Python"), Set.copyOf(alice.skills()));
    }

    @Test
    void panelistRowBreaksDownEachRoundItActuallyTouched() {
        // Alice's R1 rows from buildSampleRows() are 5 HIRE + 1 REJECT; add one TECHED row of
        // hers too so her Panelist-grouped row spans two rounds, not just one.
        List<InterviewRow> rows = new java.util.ArrayList<>(buildSampleRows());
        rows.add(new InterviewRow("Alice Sharma", "c8@x.com", "", "Java Revamped", Round.TECHED, RowOutcome.FAIL,
                LocalDate.of(2026, 1, 21), "TechEd Java Revamped", "", false, "KNOWLEDGE_GAP"));

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> byPanelist = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.PANELIST), Map.of(), false));

        AggregatedRow alice = byPanelist.stream().filter(r -> "Alice Sharma".equals(r.panelist())).findFirst().orElseThrow();
        assertEquals(Set.of(Round.R1, Round.TECHED), Set.copyOf(alice.rounds()));

        assertEquals(6, alice.r1().interviews());
        assertEquals(5, alice.r1().passes());
        assertEquals(1, alice.r1().rejects());
        assertEquals(5, alice.r1().statusCounts().get("HIRE"));
        assertEquals(1, alice.r1().statusCounts().get("REJECT"));

        assertEquals(1, alice.techEd().interviews());
        assertEquals(0, alice.techEd().passes());
        assertEquals(1, alice.techEd().rejects());
        assertEquals(1, alice.techEd().statusCounts().get("KNOWLEDGE_GAP"));

        assertEquals(0, alice.r2().interviews());
    }

    @Test
    void roundBreakdownCountsFinalOutcomesAndClearedNextForThatRoundsPasses() {
        // Alice (R1) passes c1, c2, c4, c5, c6 in buildSampleRows(); add c7, an R1 pass whose R2
        // pass has no TechEd decision yet. Carol runs R2 for c1, c2, c4 and c7.
        List<InterviewRow> rows = new java.util.ArrayList<>(buildSampleRows());
        rows.add(new InterviewRow("Alice Sharma", "c7@x.com", "", "Java Revamped", Round.R1, RowOutcome.PASS,
                LocalDate.of(2026, 1, 7), "R1 Java Revamped", "", false, "HIRE"));
        String[][] r2 = {{"c1@x.com", "HIRE"}, {"c2@x.com", "HIRE"}, {"c4@x.com", "REJECT"}, {"c7@x.com", "HIRE"}};
        for (String[] e : r2) {
            rows.add(new InterviewRow("Carol Das", e[0], "", "Java Revamped", Round.R2,
                    ResultMapper.mapR1R2Result(e[1]).orElseThrow(), LocalDate.of(2026, 1, 8),
                    "R2 Java Revamped", "", false, e[1]));
        }

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> byPanelist = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.PANELIST), Map.of(), false));

        AggregatedRow alice = byPanelist.stream().filter(r -> "Alice Sharma".equals(r.panelist())).findFirst().orElseThrow();
        assertEquals(6, alice.r1().passes());
        assertEquals(1, alice.r1().finalSelected());   // c1 (TechEd select)
        assertEquals(4, alice.r1().finalRejected());   // c2, c4, c5, c6 (TechEd reject)
        assertEquals(1, alice.r1().finalPending());    // c7 (R2 pass, awaiting TechEd)
        assertEquals(3, alice.r1().clearedNext());     // c1, c2, c7 passed R2

        AggregatedRow carol = byPanelist.stream().filter(r -> "Carol Das".equals(r.panelist())).findFirst().orElseThrow();
        assertEquals(3, carol.r2().passes());
        assertEquals(1, carol.r2().rejects());
        assertEquals(1, carol.r2().finalSelected());   // c1
        assertEquals(1, carol.r2().finalRejected());   // c2
        assertEquals(1, carol.r2().finalPending());    // c7
        assertEquals(1, carol.r2().clearedNext());     // only c1 passed TechEd

        AggregatedRow bob = byPanelist.stream().filter(r -> "Bob Iyer".equals(r.panelist())).findFirst().orElseThrow();
        assertEquals(1, bob.techEd().passes());
        assertEquals(1, bob.techEd().clearedNext());   // a TechEd pass clears its gate on a final Selected
    }

    @Test
    void unmappedPanelistsRollUpUnderUnassignedDirector() {
        List<InterviewRow> rows = buildSampleRows();
        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> byDirector = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.DIRECTOR), Map.of(), false));

        assertEquals(1, byDirector.size());
        assertEquals("Unassigned", byDirector.get(0).director());
        assertEquals(2, byDirector.get(0).panelCount());                               // Alice and Bob
        assertEquals(Set.of("Alice Sharma", "Bob Iyer"), byDirector.get(0).panelistsBySkill().get("Java Revamped"));
    }

    private static List<InterviewRow> buildSampleRows() {
        String[] candidates = {"c1@x.com", "c2@x.com", "c3@x.com", "c4@x.com", "c5@x.com", "c6@x.com"};
        String[] r1Results = {"HIRE", "HIRE", "REJECT", "HIRE", "HIRE", "HIRE"};
        String[] techEdResults = {"HIRE", "REJECT", null, "REJECT", "REJECT", "REJECT"};

        List<InterviewRow> rows = new java.util.ArrayList<>();
        for (int i = 0; i < candidates.length; i++) {
            int idx = i;
            ResultMapper.mapR1R2Result(r1Results[i]).ifPresent(outcome ->
                    rows.add(new InterviewRow("Alice Sharma", candidates[idx], "", "Java Revamped", Round.R1, outcome,
                            LocalDate.of(2026, 1, 1 + idx), "R1 Java Revamped", "", false, r1Results[idx])));
        }
        for (int i = 0; i < candidates.length; i++) {
            if (techEdResults[i] == null) continue;
            int idx = i;
            ResultMapper.mapR1R2Result(techEdResults[i]).ifPresent(outcome ->
                    rows.add(new InterviewRow("Bob Iyer", candidates[idx], "", "Java Revamped", Round.TECHED, outcome,
                            LocalDate.of(2026, 1, 10 + idx), "TechEd Java Revamped", "", false, techEdResults[idx])));
        }
        return rows;
    }
}
