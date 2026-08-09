package com.wissen.panelytics.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Dev-friendly CORS so the Vite dev server (localhost:5173) can call this
 * API directly. Tighten to the real frontend origin(s) before production —
 * this is exactly the kind of thing the plan's "IT/Security sign-off on
 * hosting choice" step (§8) should review.
 */
@Configuration
public class CorsConfig implements WebMvcConfigurer {

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOrigins("http://localhost:5173")
                .allowedMethods("GET", "POST", "PUT", "DELETE")
                .allowedHeaders("*");
    }
}
