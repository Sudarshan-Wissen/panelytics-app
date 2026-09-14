package com.wissen.panelytics.domain;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class PanelistIdentityResolverTest {

    @Test
    void derivesATitleCasedNameFromADotSeparatedEmail() {
        var identity = PanelistIdentityResolver.resolve("rahul.mishra@wissen.com");
        assertEquals("Rahul Mishra", identity.name());
        assertEquals("rahul.mishra@wissen.com", identity.email());
    }

    @Test
    void alsoSplitsOnUnderscoresAndHyphens() {
        assertEquals("Amit Kumar", PanelistIdentityResolver.resolve("amit_kumar@wissen.com").name());
        assertEquals("Amit Kumar", PanelistIdentityResolver.resolve("amit-kumar@wissen.com").name());
    }

    @Test
    void stripsDigitsFromEachNamePart() {
        var identity = PanelistIdentityResolver.resolve("abhishek.kumar3@wissen.com");
        assertEquals("Abhishek Kumar", identity.name());
        assertEquals("abhishek.kumar3@wissen.com", identity.email());
    }

    @Test
    void treatsANonEmailValueAsAnAlreadyPlainNameWithNoEmail() {
        var identity = PanelistIdentityResolver.resolve("Unassigned TechEd panelist");
        assertEquals("Unassigned TechEd panelist", identity.name());
        assertNull(identity.email());
    }

    @Test
    void handlesNullAndBlankGracefully() {
        assertNull(PanelistIdentityResolver.resolve(null).name());
        assertNull(PanelistIdentityResolver.resolve(null).email());
        assertNull(PanelistIdentityResolver.resolve("   ").name());
    }
}
