package com.wissen.panelytics.api;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Who is signed in. Sign-in ({@code POST /api/auth/login}) and sign-out
 * ({@code POST /api/auth/logout}) are handled by Spring Security itself — see
 * config/SecurityConfig. An anonymous call gets 401 from the security filter chain
 * before reaching here, and still receives the XSRF-TOKEN cookie the login form needs.
 */
@RestController
public class AuthController {

    public record CurrentUserResponse(String username) {
    }

    @GetMapping("/api/auth/me")
    public CurrentUserResponse me(Authentication authentication) {
        return new CurrentUserResponse(authentication.getName());
    }
}
