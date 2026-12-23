package com.wissen.panelytics.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.wissen.panelytics.persistence.repository.RegisteredUserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.csrf.CsrfTokenRequestHandler;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.util.StringUtils;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Session-cookie sign-in for the API. Every {@code /api/**} endpoint needs a signed-in
 * user except sign-in, registration and the auth config the login page reads; the static
 * frontend and {@code /actuator/health}
 * are public, since the SPA has to load to show its login page. Unauthenticated API calls
 * get a bare 401 (never a redirect), which the frontend turns into the login screen.
 *
 * <p>CSRF uses the SPA pattern from the Spring Security reference: the token travels in a
 * readable XSRF-TOKEN cookie and comes back in the X-XSRF-TOKEN header on every write.
 */
@Configuration
@EnableConfigurationProperties({PanelyticsSecurityProperties.class, RegistrationProperties.class})
public class SecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    // Google Fonts is the only third-party origin the frontend loads from (src/index.css).
    private static final String CONTENT_SECURITY_POLICY = String.join("; ",
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com data:",
            "img-src 'self' data:",
            "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'");

    @Bean
    public UserDetailsService userDetailsService(PanelyticsSecurityProperties properties, Environment environment,
                                                 RegistrationProperties registration,
                                                 RegisteredUserRepository registeredUsers) {
        List<UserDetails> users = ConfiguredUsers.parse(properties.users());
        if (!environment.acceptsProfiles(Profiles.of("dev"))) {
            ConfiguredUsers.requireDeployable(users);
        }
        if (users.isEmpty()) {
            log.warn("No sign-in accounts configured (PANELYTICS_USERS is empty) — nobody can sign in");
        } else {
            log.info("Sign-in configured for {} account(s); {}", users.size(), properties);
        }
        log.info("Self-service registration is {}", registration.enabled() ? "on" : "off");
        return new AccountsUserDetailsService(new InMemoryUserDetailsManager(users), registeredUsers);
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public LoginAttemptLimiter loginAttemptLimiter(PanelyticsSecurityProperties properties) {
        return new LoginAttemptLimiter(properties.maxFailedLogins(), properties.lockoutDuration(), Clock.systemUTC());
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, UserDetailsService userDetailsService,
                                                   LoginAttemptLimiter limiter, ObjectMapper objectMapper,
                                                   PanelyticsSecurityProperties properties,
                                                   PasswordEncoder passwordEncoder) throws Exception {
        DaoAuthenticationProvider passwords = new DaoAuthenticationProvider(passwordEncoder);
        passwords.setUserDetailsService(userDetailsService);
        AuthenticationManager authenticationManager =
                new ProviderManager(new LockoutAuthenticationProvider(passwords, limiter));

        CookieCsrfTokenRepository csrfRepository = CookieCsrfTokenRepository.withHttpOnlyFalse();
        csrfRepository.setCookieCustomizer(cookie -> cookie.sameSite("Lax"));

        http
                .authenticationManager(authenticationManager)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/error").permitAll()
                        // The login page reads the registration flag before anyone is signed in.
                        .requestMatchers(HttpMethod.GET, "/api/auth/config").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/register").permitAll()
                        .requestMatchers("/api/**", "/actuator/**").authenticated()
                        .anyRequest().permitAll())
                .formLogin(form -> form
                        // The SPA owns /login; setting it stops Spring generating its own login page there.
                        .loginPage("/login")
                        .loginProcessingUrl("/api/auth/login")
                        .successHandler((request, response, authentication) ->
                                writeJson(response, HttpStatus.OK, objectMapper,
                                        Map.of("username", authentication.getName())))
                        .failureHandler((request, response, exception) ->
                                writeJson(response, failureStatus(exception), objectMapper,
                                        Map.of("message", failureMessage(exception, limiter)))))
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .deleteCookies("PANELYTICS_SESSION")
                        .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
                .exceptionHandling(ex -> ex.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .csrf(csrf -> csrf
                        .csrfTokenRepository(csrfRepository)
                        .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler()))
                .addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class)
                .cors(cors -> cors.configurationSource(corsConfigurationSource(properties)))
                .headers(headers -> headers
                        .contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY))
                        .referrerPolicy(referrer -> referrer.policy(
                                ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                "camera=(), microphone=(), geolocation=(), payment=()")));
        return http.build();
    }

    private static CorsConfigurationSource corsConfigurationSource(PanelyticsSecurityProperties properties) {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        List<String> origins = properties.corsAllowedOrigins();
        if (!origins.isEmpty()) {
            CorsConfiguration config = new CorsConfiguration();
            config.setAllowedOrigins(origins);
            config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
            config.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN"));
            config.setAllowCredentials(true);
            source.registerCorsConfiguration("/api/**", config);
        }
        return source;
    }

    private static HttpStatus failureStatus(AuthenticationException exception) {
        return exception instanceof LockedException ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.UNAUTHORIZED;
    }

    private static String failureMessage(AuthenticationException exception, LoginAttemptLimiter limiter) {
        if (exception instanceof LockedException) {
            return "Too many failed sign-in attempts. Try again in "
                    + limiter.lockoutDuration().toMinutes() + " minutes.";
        }
        return "Invalid username or password.";
    }

    private static void writeJson(HttpServletResponse response, HttpStatus status, ObjectMapper objectMapper,
                                  Map<String, String> body) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), body);
    }

    /**
     * Sign-in accounts from both sources: PANELYTICS_USERS first, then self-registered
     * accounts in the database. Usernames are matched case-insensitively in both.
     */
    static final class AccountsUserDetailsService implements UserDetailsService {

        private final UserDetailsService configured;
        private final RegisteredUserRepository registered;

        AccountsUserDetailsService(UserDetailsService configured, RegisteredUserRepository registered) {
            this.configured = configured;
            this.registered = registered;
        }

        @Override
        public UserDetails loadUserByUsername(String username) {
            try {
                return configured.loadUserByUsername(username);
            } catch (UsernameNotFoundException e) {
                return registered.findByUsername(username.trim().toLowerCase(Locale.ROOT))
                        .map(user -> User.withUsername(user.getUsername())
                                .password(user.getPasswordHash()).roles("USER").build())
                        .orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
            }
        }
    }

    /**
     * Refuses a locked-out account before its password is checked, and counts failures.
     * Unknown usernames count too (the delegate reports them as bad credentials), so the
     * response never reveals whether an account exists.
     */
    static final class LockoutAuthenticationProvider implements AuthenticationProvider {

        private final AuthenticationProvider delegate;
        private final LoginAttemptLimiter limiter;

        LockoutAuthenticationProvider(AuthenticationProvider delegate, LoginAttemptLimiter limiter) {
            this.delegate = delegate;
            this.limiter = limiter;
        }

        @Override
        public Authentication authenticate(Authentication authentication) {
            String username = authentication.getName();
            if (limiter.isLocked(username)) {
                log.info("Sign-in refused: account is locked out");
                throw new LockedException("Account temporarily locked");
            }
            try {
                Authentication result = delegate.authenticate(authentication);
                limiter.recordSuccess(username);
                // Usernames are email addresses, so sign-in events are logged without them.
                log.info("Sign-in succeeded");
                return result;
            } catch (BadCredentialsException e) {
                log.info("Sign-in failed: bad credentials");
                if (limiter.recordFailure(username)) {
                    log.warn("An account was locked for {} after repeated failed sign-ins", limiter.lockoutDuration());
                }
                throw e;
            }
        }

        @Override
        public boolean supports(Class<?> authentication) {
            return delegate.supports(authentication);
        }
    }

    /**
     * Accepts the raw token from the X-XSRF-TOKEN header (the SPA reads it from the cookie)
     * while keeping BREACH protection for tokens rendered into responses.
     */
    static final class SpaCsrfTokenRequestHandler extends CsrfTokenRequestAttributeHandler {

        private final CsrfTokenRequestHandler delegate = new XorCsrfTokenRequestAttributeHandler();

        @Override
        public void handle(HttpServletRequest request, HttpServletResponse response, Supplier<CsrfToken> csrfToken) {
            delegate.handle(request, response, csrfToken);
        }

        @Override
        public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken csrfToken) {
            if (StringUtils.hasText(request.getHeader(csrfToken.getHeaderName()))) {
                return super.resolveCsrfTokenValue(request, csrfToken);
            }
            return delegate.resolveCsrfTokenValue(request, csrfToken);
        }
    }

    /** Loads the deferred CSRF token on every request so the XSRF-TOKEN cookie is always set. */
    static final class CsrfCookieFilter extends OncePerRequestFilter {

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                        FilterChain filterChain) throws ServletException, IOException {
            CsrfToken csrfToken = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
            if (csrfToken != null) {
                csrfToken.getToken();
            }
            filterChain.doFilter(request, response);
        }
    }
}
