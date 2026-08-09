package com.wissen.panelytics.domain;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SkillExtractorTest {

    @Test
    void stripsLeadingRoundMarker() {
        assertEquals("Java Revamped", SkillExtractor.extract("R1 Java Revamped"));
        assertEquals("Java Revamped", SkillExtractor.extract("Round 2 Java Revamped"));
        assertEquals("Java Revamped", SkillExtractor.extract("TechEd Java Revamped"));
    }

    @Test
    void leavesPlainSkillNamesAlone() {
        assertEquals("Java Revamped", SkillExtractor.extract("Java Revamped"));
    }

    @Test
    void handlesNullGracefully() {
        assertEquals("", SkillExtractor.extract(null));
    }
}
