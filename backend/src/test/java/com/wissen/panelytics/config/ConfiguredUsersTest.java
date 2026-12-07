package com.wissen.panelytics.config;

import org.junit.jupiter.api.Test;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConfiguredUsersTest {

    private static final String HASH = new BCryptPasswordEncoder(4).encode("some-password-123");

    @Test
    void blankMeansNoAccounts() {
        assertTrue(ConfiguredUsers.parse(null).isEmpty());
        assertTrue(ConfiguredUsers.parse("  ").isEmpty());
    }

    @Test
    void parsesSeveralAccountsAndToleratesSpacingAndPrefix() {
        List<UserDetails> users = ConfiguredUsers.parse(" alice:" + HASH + " , bob:{bcrypt}" + HASH + ",");
        assertEquals(2, users.size());
        assertEquals("alice", users.get(0).getUsername());
        assertEquals(HASH, users.get(1).getPassword());
    }

    @Test
    void plainPasswordIsRejectedWithoutEchoingIt() {
        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> ConfiguredUsers.parse("alice:hunter2-plaintext"));
        assertFalse(e.getMessage().contains("hunter2"));
    }

    @Test
    void entryWithoutUsernameIsRejected() {
        assertThrows(IllegalStateException.class, () -> ConfiguredUsers.parse(":" + HASH));
        assertThrows(IllegalStateException.class, () -> ConfiguredUsers.parse("alice"));
    }

    @Test
    void duplicateUsernameIsRejectedCaseInsensitively() {
        assertThrows(IllegalStateException.class,
                () -> ConfiguredUsers.parse("alice:" + HASH + ",ALICE:" + HASH));
    }

    @Test
    void deployableNeedsAtLeastOneAccount() {
        assertThrows(IllegalStateException.class, () -> ConfiguredUsers.requireDeployable(List.of()));
    }

    @Test
    void deployableRejectsTheDevAdminPasswordEvenWhenRehashed() {
        String devHash = new BCryptPasswordEncoder(4).encode(ConfiguredUsers.DEV_ADMIN_PASSWORD);
        List<UserDetails> users = ConfiguredUsers.parse("alice:" + HASH + ",admin:" + devHash);
        IllegalStateException e = assertThrows(IllegalStateException.class,
                () -> ConfiguredUsers.requireDeployable(users));
        assertTrue(e.getMessage().contains("account 2"));
        assertFalse(e.getMessage().contains(devHash));
    }

    @Test
    void deployableAcceptsOrdinaryAccounts() {
        assertDoesNotThrow(() -> ConfiguredUsers.requireDeployable(ConfiguredUsers.parse("alice:" + HASH)));
    }
}
