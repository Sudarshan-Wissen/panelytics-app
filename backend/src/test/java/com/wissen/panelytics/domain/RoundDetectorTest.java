package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.Round;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RoundDetectorTest {

    @Test
    void detectsR1Variants() {
        assertEquals(Round.R1, RoundDetector.detect("R1 Java Revamped").orElseThrow());
        assertEquals(Round.R1, RoundDetector.detect("Round 1 - Java").orElseThrow());
        assertEquals(Round.R1, RoundDetector.detect("1st Round Java").orElseThrow());
        assertEquals(Round.R1, RoundDetector.detect("First Round Java").orElseThrow());
    }

    @Test
    void detectsR2Variants() {
        assertEquals(Round.R2, RoundDetector.detect("R2 Java Revamped").orElseThrow());
        assertEquals(Round.R2, RoundDetector.detect("R-2 Java").orElseThrow());
        assertEquals(Round.R2, RoundDetector.detect("Second Round Java").orElseThrow());
    }

    @Test
    void techEdTakesPrecedenceOverR2() {
        assertEquals(Round.TECHED, RoundDetector.detect("TechEd R2 Java").orElseThrow());
    }

    @Test
    void unrecognizedNameYieldsEmpty() {
        assertTrue(RoundDetector.detect("Some Random Panel Name").isEmpty());
        assertTrue(RoundDetector.detect(null).isEmpty());
        assertTrue(RoundDetector.detect("").isEmpty());
    }
}
