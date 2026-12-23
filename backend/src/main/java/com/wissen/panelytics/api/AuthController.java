package com.wissen.panelytics.api;

import com.wissen.panelytics.config.RegistrationProperties;
import com.wissen.panelytics.service.RegistrationService;
import com.wissen.panelytics.service.RegistrationService.RegistrationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Who is signed in, the login page's settings, and self-service registration. Sign-in
 * ({@code POST /api/auth/login}) and sign-out ({@code POST /api/auth/logout}) are handled by
 * Spring Security itself — see config/SecurityConfig. An anonymous call to /me gets 401 from
 * the security filter chain before reaching here, and still receives the XSRF-TOKEN cookie
 * the login and registration forms need.
 */
@RestController
public class AuthController {

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final RegistrationProperties registration;
    private final RegistrationService registrationService;

    public AuthController(RegistrationProperties registration, RegistrationService registrationService) {
        this.registration = registration;
        this.registrationService = registrationService;
    }

    public record CurrentUserResponse(String username) {
    }

    /** Public: read by the login page before anyone is signed in. */
    public record AuthConfigResponse(boolean registrationEnabled, String allowedEmailDomain,
                                     int minPasswordLength) {
    }

    public record RegisterRequest(String email, String password) {
    }

    @GetMapping("/api/auth/me")
    public CurrentUserResponse me(Authentication authentication) {
        return new CurrentUserResponse(authentication.getName());
    }

    @GetMapping("/api/auth/config")
    public AuthConfigResponse config() {
        return new AuthConfigResponse(registration.enabled(), registration.allowedEmailDomain(),
                registration.minPasswordLength());
    }

    /** 201 with the new username; 400 bad input, 404 registration off, 409 email taken. Does not sign in. */
    @PostMapping("/api/auth/register")
    public ResponseEntity<Map<String, String>> register(@RequestBody RegisterRequest request) {
        try {
            String username = registrationService.register(request.email(), request.password());
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("username", username));
        } catch (RegistrationException e) {
            // The reason only (DISABLED, INVALID or TAKEN); the email stays out of the log.
            log.info("Registration refused: {}", e.reason());
            HttpStatus status = switch (e.reason()) {
                case DISABLED -> HttpStatus.NOT_FOUND;
                case INVALID -> HttpStatus.BAD_REQUEST;
                case TAKEN -> HttpStatus.CONFLICT;
            };
            return ResponseEntity.status(status).body(Map.of("message", e.getMessage()));
        }
    }
}
