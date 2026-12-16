package com.wissen.panelytics.config;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SkillDisplayNameMapperTest {

    @Test
    void mapsAKnownSkillToItsConfiguredDisplayNames() {
        assertEquals(List.of("Java"), SkillDisplayNameMapper.toDisplayNames("Spaceship Java"));
        assertEquals(List.of("Java"), SkillDisplayNameMapper.toDisplayNames("Java Revamped"));
        assertEquals(List.of("DevOps"), SkillDisplayNameMapper.toDisplayNames("Flipkart Only DevOPS"));
    }

    @Test
    void mapsAnInterviewSetSpanningMultipleSkillsToAllOfThem() {
        assertEquals(List.of("Power Apps", "Power BI"), SkillDisplayNameMapper.toDisplayNames("Power Apps and Power BI"));
        assertEquals(List.of("ETL", "Database", "SQL"), SkillDisplayNameMapper.toDisplayNames("ETL Database and SQL"));
    }

    @Test
    void passesThroughAnUnmappedSkillAsASingleElementList() {
        assertEquals(List.of("Some Brand New Interview Set"),
                SkillDisplayNameMapper.toDisplayNames("Some Brand New Interview Set"));
    }

    @Test
    void handlesNullGracefully() {
        assertEquals(List.of(), SkillDisplayNameMapper.toDisplayNames(null));
    }
}
