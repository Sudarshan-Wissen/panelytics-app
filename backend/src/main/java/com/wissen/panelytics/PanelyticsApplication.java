package com.wissen.panelytics;

import com.wissen.panelytics.config.PasswordHashCli;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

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
