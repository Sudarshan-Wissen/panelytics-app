import com.wissen.panelytics.domain.CandidateProfileBuilder;
import com.wissen.panelytics.domain.FinalOutcomeResolver;
import com.wissen.panelytics.domain.ResultMapper;
import com.wissen.panelytics.domain.RoundDetector;
import com.wissen.panelytics.domain.SkillExtractor;
import com.wissen.panelytics.domain.StatsAggregator;
import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Dependency-free harness proving the ported domain logic behaves
 * correctly, without needing Maven/JUnit (this sandbox has no route to
 * Maven Central, so the real JUnit suite under src/test can't be run
 * here — see README "Verification" section). Mirrors the same scenario
 * used to visually test the frontend earlier in this project.
 */
public class SmokeTest {

    static int failures = 0;

    public static void main(String[] args) {
        testRoundDetection();
        testSkillExtraction();
        testResultMapping();
        testPendingVsRejected();
        testAggregationEndToEnd();

        if (failures == 0) {
            System.out.println("\nALL SMOKE TESTS PASSED");
        } else {
            System.out.println("\n" + failures + " SMOKE TEST(S) FAILED");
            System.exit(1);
        }
    }

    static void testRoundDetection() {
        check("R1 detected", RoundDetector.detect("R1 Java Revamped").orElse(null) == Round.R1);
        check("R2 detected", RoundDetector.detect("Round 2 - Java").orElse(null) == Round.R2);
        check("TechEd detected even with R2 in the name", RoundDetector.detect("TechEd R2 Java").orElse(null) == Round.TECHED);
        check("Unrecognized name yields empty", RoundDetector.detect("Some Random Panel").isEmpty());
    }

    static void testSkillExtraction() {
        check("Strips leading round marker", SkillExtractor.extract("R1 Java Revamped").equals("Java Revamped"));
        check("Strips TechEd marker", SkillExtractor.extract("TechEd Java Revamped").equals("Java Revamped"));
        check("Leaves plain names alone", SkillExtractor.extract("Java Revamped").equals("Java Revamped"));
    }

    static void testResultMapping() {
        check("HIRE -> Pass", ResultMapper.mapR1R2Result("HIRE").orElse(null) == RowOutcome.PASS);
        check("MUST_HIRE -> Pass", ResultMapper.mapR1R2Result("MUST_HIRE").orElse(null) == RowOutcome.PASS);
        check("REJECT -> Fail", ResultMapper.mapR1R2Result("REJECT").orElse(null) == RowOutcome.FAIL);
        check("NA -> excluded", ResultMapper.mapR1R2Result("NA").isEmpty());
        check("TechEd contains SELECT -> Pass", ResultMapper.mapTechEdDecision("Panel Select - Strong Hire").orElse(null) == RowOutcome.PASS);
        check("TechEd Scheduled -> excluded", ResultMapper.mapTechEdDecision("Scheduled").isEmpty());
    }

    /** The one deliberate behavior change: R1 Pass with no downstream data is Pending, not Rejected. */
    static void testPendingVsRejected() {
        CandidateProfile inFlight = new CandidateProfile("inflight@x.com");
        inFlight.r1Outcome = RowOutcome.PASS;
        FinalOutcomeResult r1 = FinalOutcomeResolver.resolve(inFlight, FinalSelectSettings.defaults());
        check("R1-pass-only candidate is PENDING, not REJECTED",
                r1.outcome() == com.wissen.panelytics.domain.model.FinalOutcome.PENDING);

        CandidateProfile trueReject = new CandidateProfile("rejected@x.com");
        trueReject.r1Outcome = RowOutcome.FAIL;
        FinalOutcomeResult r2 = FinalOutcomeResolver.resolve(trueReject, FinalSelectSettings.defaults());
        check("R1 Fail is still REJECTED (terminal)",
                r2.outcome() == com.wissen.panelytics.domain.model.FinalOutcome.REJECTED);

        CandidateProfile techEdSelected = new CandidateProfile("selected@x.com");
        techEdSelected.r1Outcome = RowOutcome.PASS;
        techEdSelected.r2Outcome = RowOutcome.PASS;
        techEdSelected.techEdOutcome = RowOutcome.PASS;
        techEdSelected.techEdRowExists = true;
        FinalOutcomeResult r3 = FinalOutcomeResolver.resolve(techEdSelected, FinalSelectSettings.defaults());
        check("TechEd Select is SELECTED", r3.outcome() == com.wissen.panelytics.domain.model.FinalOutcome.SELECTED);
    }

    /** Same shape as the sample.csv used earlier to visually test the frontend responsiveness pass. */
    static void testAggregationEndToEnd() {
        List<InterviewRow> rows = new ArrayList<>();
        String[] candidates = {"c1@x.com", "c2@x.com", "c3@x.com", "c4@x.com", "c5@x.com", "c6@x.com"};
        String[] r1Results = {"HIRE", "HIRE", "REJECT", "HIRE", "HIRE", "HIRE"};
        for (int i = 0; i < candidates.length; i++) {
            RowOutcome outcome = ResultMapper.mapR1R2Result(r1Results[i]).orElse(null);
            if (outcome == null) continue;
            rows.add(new InterviewRow("Alice Sharma", candidates[i], "", "Java Revamped", Round.R1, outcome,
                    LocalDate.of(2026, 1, 1 + i), "R1 Java Revamped", "", false));
        }
        String[] techEdResults = {"HIRE", "REJECT", null, "REJECT", "REJECT", "REJECT"};
        for (int i = 0; i < candidates.length; i++) {
            if (techEdResults[i] == null) continue;
            RowOutcome outcome = ResultMapper.mapR1R2Result(techEdResults[i]).orElse(null);
            if (outcome == null) continue;
            rows.add(new InterviewRow("Bob Iyer", candidates[i], "", "Java Revamped", Round.TECHED, outcome,
                    LocalDate.of(2026, 1, 10 + i), "TechEd Java Revamped", "", false));
        }

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, FinalSelectSettings.defaults())));

        List<AggregatedRow> byPanelistSkillRound = StatsAggregator.aggregate(rows, profiles, decisions,
                StatsAggregator.Options.defaultFunnel());
        check("Two panelist/skill/round groups produced", byPanelistSkillRound.size() == 2);

        AggregatedRow aliceR1 = byPanelistSkillRound.stream()
                .filter(r -> "Alice Sharma".equals(r.panelist())).findFirst().orElse(null);
        check("Alice's R1 row has 6 interviews", aliceR1 != null && aliceR1.interviews() == 6);
        check("Alice's R1 row has 5 passes", aliceR1 != null && aliceR1.passes() == 5);
        // c1 selected (TechEd Hire), c2/c4/c5/c6 TechEd-rejected -> hit ratio 1/5 = 20%
        check("Alice's hit ratio is 20.0%", aliceR1 != null && aliceR1.hitRatioPct() == 20.0);

        Map<String, String> directorMap = Map.of("Alice Sharma", "Director A", "Bob Iyer", "Director B");
        List<AggregatedRow> byDirector = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.DIRECTOR), directorMap, false));
        check("Group By Director produces 2 rows", byDirector.size() == 2);
        check("Funnel columns are null when not grouped by Round",
                byDirector.stream().allMatch(r -> r.clearedR2() == null && r.clearedTechEd() == null));

        List<AggregatedRow> withPendingIncluded = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(Set.of(GroupDimension.PANELIST), Map.of(), true));
        check("Group-by-panelist-only rollup still produced", withPendingIncluded.size() == 2);
    }

    static void check(String label, boolean condition) {
        if (condition) {
            System.out.println("  [PASS] " + label);
        } else {
            System.out.println("  [FAIL] " + label);
            failures++;
        }
    }
}
