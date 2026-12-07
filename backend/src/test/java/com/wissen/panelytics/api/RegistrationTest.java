package com.wissen.panelytics.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Self-service registration with the flag on. Every test uses its own email: the H2 database is shared. */
@SpringBootTest
@AutoConfigureMockMvc
class RegistrationTest {

    private static final String PASSWORD = "a-long-enough-password";

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        String hash = new BCryptPasswordEncoder(4).encode("configured-password-1");
        registry.add("panelytics.security.users", () -> "configured@wissen.com:" + hash);
        registry.add("panelytics.registration.enabled", () -> "true");
        registry.add("panelytics.registration.allowed-email-domain", () -> "wissen.com");
        // Pinned so the length tests don't move with application.yml's setting.
        registry.add("panelytics.registration.min-password-length", () -> "12");
    }

    @Autowired
    private MockMvc mvc;

    private ResultActions register(String email, String password) throws Exception {
        return mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json")
                .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"));
    }

    @Test
    void configReportsRegistrationOn() throws Exception {
        mvc.perform(get("/api/auth/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.registrationEnabled").value(true))
                .andExpect(jsonPath("$.allowedEmailDomain").value("wissen.com"))
                .andExpect(jsonPath("$.minPasswordLength").value(12));
    }

    @Test
    void registeredAccountCanSignInRightAway() throws Exception {
        register("  New.Person@Wissen.com ", PASSWORD)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("new.person@wissen.com"));
        mvc.perform(post("/api/auth/login").with(csrf())
                        .param("username", "new.person@wissen.com").param("password", PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("new.person@wissen.com"));
        mvc.perform(post("/api/auth/login").with(csrf())
                        .param("username", "NEW.PERSON@wissen.com").param("password", "wrong-password-123"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void onlyTheAllowedDomainMayRegister() throws Exception {
        register("someone@gmail.com", PASSWORD).andExpect(status().isBadRequest());
        register("someone@notwissen.com", PASSWORD).andExpect(status().isBadRequest());
        register("someone@wissen.com.example.org", PASSWORD).andExpect(status().isBadRequest());
        register("not-an-email", PASSWORD).andExpect(status().isBadRequest());
    }

    @Test
    void passwordLengthIsEnforced() throws Exception {
        register("short.pw@wissen.com", "too-short").andExpect(status().isBadRequest());
        register("long.pw@wissen.com", "x".repeat(73)).andExpect(status().isBadRequest());
    }

    @Test
    void duplicateEmailIsAConflictWhateverTheCase() throws Exception {
        register("dupe@wissen.com", PASSWORD).andExpect(status().isCreated());
        register("DUPE@wissen.com", PASSWORD).andExpect(status().isConflict());
    }

    @Test
    void cannotRegisterOverAConfiguredAccount() throws Exception {
        register("configured@wissen.com", PASSWORD).andExpect(status().isConflict());
    }

    @Test
    void registrationNeedsCsrf() throws Exception {
        mvc.perform(post("/api/auth/register").contentType("application/json")
                        .content("{\"email\":\"nocsrf@wissen.com\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isForbidden());
    }
}
