package com.wissen.panelytics;

import com.wissen.panelytics.config.PasswordHashCli;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * Entry point. Starts the Spring Boot app: the REST API under /api, and the built React frontend
 * served from classpath:/static (config/SpaWebConfig). {@code java -jar panelytics.jar hash-password}
 * instead prints a bcrypt hash for PANELYTICS_USERS and exits.
 */
@SpringBootApplication
public class PanelyticsApplication {
    public static void main(String[] args) throws Exception {
        // `hash-password` generates a PANELYTICS_USERS hash without starting the app.
        if (args.length > 0 && "hash-password".equals(args[0])) {
            System.exit(PasswordHashCli.run());
        }
        SpringApplication.run(PanelyticsApplication.class, args);
    }
}
