package com.wissen.panelytics.config;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.io.BufferedReader;
import java.io.Console;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * {@code java -jar panelytics-backend.jar hash-password} — prints the bcrypt hash to put in
 * PANELYTICS_USERS. Reads the password without echo when there is a terminal, otherwise one
 * line from stdin. The password itself is never printed or stored.
 */
public final class PasswordHashCli {

    private static final int MIN_LENGTH = 12;

    private PasswordHashCli() {
    }

    public static int run() throws IOException {
        char[] password;
        Console console = System.console();
        if (console != null) {
            password = console.readPassword("Password (min %d characters): ", MIN_LENGTH);
            char[] confirm = console.readPassword("Repeat password: ");
            boolean matches = Arrays.equals(password, confirm);
            if (confirm != null) {
                Arrays.fill(confirm, ' ');
            }
            if (!matches) {
                System.err.println("Passwords do not match.");
                return 1;
            }
        } else {
            String line = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)).readLine();
            password = line == null ? new char[0] : line.toCharArray();
        }
        if (password == null || password.length < MIN_LENGTH) {
            System.err.println("Password must be at least " + MIN_LENGTH + " characters.");
            return 1;
        }
        System.out.println(new BCryptPasswordEncoder(12).encode(new String(password)));
        Arrays.fill(password, ' ');
        return 0;
    }
}
