package com.wissen.panelytics.config;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SecurityConfigTest {

    private static final String PASSWORD = "correct-horse-battery";

    @DynamicPropertySource
    static void users(DynamicPropertyRegistry registry) {
        // Hashed at test time — no credential, real or fake, is checked in.
        String hash = new BCryptPasswordEncoder(4).encode(PASSWORD);
        registry.add("panelytics.security.users", () -> "tester:" + hash + ",locktest:" + hash);
        registry.add("panelytics.security.max-failed-logins", () -> "3");
    }

    @Autowired
    private MockMvc mvc;

    @Test
    void apiRequiresSignIn() throws Exception {
        mvc.perform(get("/api/stats")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/pending")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void anonymousCallStillIssuesCsrfCookie() throws Exception {
        mvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(cookie().exists("XSRF-TOKEN"));
    }

    @Test
    void healthIsPublic() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk());
    }

    @Test
    void otherActuatorEndpointsAreNotExposed() throws Exception {
        mvc.perform(get("/actuator/env").with(user("tester"))).andExpect(status().isNotFound());
    }

    @Test
    void signedInUserCanReadStats() throws Exception {
        mvc.perform(get("/api/stats").with(user("tester"))).andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").with(user("tester")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("tester"));
    }

    @Test
    void loginWithoutCsrfTokenIsRejected() throws Exception {
        mvc.perform(post("/api/auth/login").param("username", "tester").param("password", PASSWORD))
                .andExpect(status().isForbidden());
    }

    @Test
    void loginSucceedsAndSessionCarriesTheUser() throws Exception {
        MvcResult result = mvc.perform(post("/api/auth/login").with(csrf())
                        .param("username", "tester").param("password", PASSWORD))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("tester"))
                .andReturn();
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertNotNull(session);

        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("tester"));

        mvc.perform(post("/api/auth/logout").with(csrf()).session(session))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void wrongPasswordAndUnknownUserGetTheSameAnswer() throws Exception {
        mvc.perform(post("/api/auth/login").with(csrf()).param("username", "tester").param("password", "nope"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password."));
        mvc.perform(post("/api/auth/login").with(csrf()).param("username", "nobody").param("password", "nope"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("Invalid username or password."));
    }

    @Test
    void repeatedFailuresLockTheAccountEvenForTheRightPassword() throws Exception {
        for (int i = 0; i < 3; i++) {
            mvc.perform(post("/api/auth/login").with(csrf()).param("username", "locktest").param("password", "wrong"))
                    .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/auth/login").with(csrf()).param("username", "locktest").param("password", PASSWORD))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void writesNeedCsrfEvenWhenSignedIn() throws Exception {
        mvc.perform(post("/api/directors").with(user("tester"))
                        .contentType("application/json").content("{\"name\":\"x\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void responsesCarrySecurityHeaders() throws Exception {
        mvc.perform(get("/actuator/health"))
                .andExpect(header().exists("Content-Security-Policy"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"));
    }

    @Test
    void authConfigIsPublicAndRegistrationIsOffByDefault() throws Exception {
        mvc.perform(get("/api/auth/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.registrationEnabled").value(false));
        mvc.perform(post("/api/auth/register").with(csrf()).contentType("application/json")
                        .content("{\"email\":\"someone@wissen.com\",\"password\":\"long-enough-password\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void badQueryInputIsA400NotA500() throws Exception {
        mvc.perform(get("/api/stats").param("groupBy", "NOT_A_DIMENSION").with(user("tester")))
                .andExpect(status().isBadRequest());
    }
}
