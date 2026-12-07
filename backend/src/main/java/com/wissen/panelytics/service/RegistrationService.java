package com.wissen.panelytics.service;

import com.wissen.panelytics.config.RegistrationProperties;
import com.wissen.panelytics.persistence.entity.RegisteredUserEntity;
import com.wissen.panelytics.persistence.repository.RegisteredUserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Self-service sign-up (panelytics.registration.*). The account's username is the
 * lower-cased email; it can sign in as soon as it is created. Logs never carry the email.
 */
@Service
public class RegistrationService {

    private static final Logger log = LoggerFactory.getLogger(RegistrationService.class);

    // Deliberately loose: one @, no spaces. The domain check below is what actually gates access.
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+");
    // bcrypt ignores everything past 72 bytes, so longer passwords would silently be truncated.
    private static final int BCRYPT_MAX_BYTES = 72;

    public enum Reason { DISABLED, INVALID, TAKEN }

    public static final class RegistrationException extends RuntimeException {
        private final Reason reason;

        RegistrationException(Reason reason, String message) {
            super(message);
            this.reason = reason;
        }

        public Reason reason() {
            return reason;
        }
    }

    private final RegistrationProperties properties;
    private final RegisteredUserRepository repository;
    private final UserDetailsService userDetailsService;
    private final PasswordEncoder passwordEncoder;
    private final Clock clock;

    public RegistrationService(RegistrationProperties properties, RegisteredUserRepository repository,
                               UserDetailsService userDetailsService, PasswordEncoder passwordEncoder) {
        this.properties = properties;
        this.repository = repository;
        this.userDetailsService = userDetailsService;
        this.passwordEncoder = passwordEncoder;
        this.clock = Clock.systemUTC();
    }

    /** Creates the account and returns its username, or throws {@link RegistrationException}. */
    public String register(String email, String password) {
        if (!properties.enabled()) {
            throw new RegistrationException(Reason.DISABLED, "Registration is not available.");
        }
        String username = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        String domain = properties.allowedEmailDomain();
        if (!EMAIL.matcher(username).matches() || domain.isEmpty() || !username.endsWith("@" + domain)) {
            throw new RegistrationException(Reason.INVALID, "Use your @" + domain + " email address.");
        }
        String pw = password == null ? "" : password;
        if (pw.length() < properties.minPasswordLength()) {
            throw new RegistrationException(Reason.INVALID,
                    "Password must be at least " + properties.minPasswordLength() + " characters.");
        }
        if (pw.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) {
            throw new RegistrationException(Reason.INVALID, "Password must be at most 72 characters.");
        }
        if (exists(username)) {
            throw taken();
        }

        RegisteredUserEntity user = new RegisteredUserEntity();
        user.setUsername(username);
        user.setPasswordHash(passwordEncoder.encode(pw));
        user.setCreatedAt(Instant.now(clock));
        try {
            repository.save(user);
        } catch (DataIntegrityViolationException e) {
            // Two sign-ups for the same email at once; the unique constraint decides.
            throw taken();
        }
        log.info("A new account was registered");
        return username;
    }

    /** Checks PANELYTICS_USERS accounts as well as registered ones, so neither can shadow the other. */
    private boolean exists(String username) {
        try {
            userDetailsService.loadUserByUsername(username);
            return true;
        } catch (UsernameNotFoundException e) {
            return false;
        }
    }

    private static RegistrationException taken() {
        return new RegistrationException(Reason.TAKEN, "An account with this email already exists. Sign in instead.");
    }
}
