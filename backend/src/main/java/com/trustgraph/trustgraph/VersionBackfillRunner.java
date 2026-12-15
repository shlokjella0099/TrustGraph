package com.trustgraph.trustgraph;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
public class VersionBackfillRunner implements ApplicationRunner {

    private final DocumentService documents;
    private final Environment environment;

    public VersionBackfillRunner(
            DocumentService documents,
            Environment environment) {
        this.documents = documents;
        this.environment = environment;
    }

    @Override
    public void run(ApplicationArguments args) throws Exception {
        boolean enabled = environment.getProperty(
                "TRUSTGRAPH_BACKFILL_VERSIONS",
                Boolean.class,
                false
        );

        if (!enabled) {
            return;
        }

        System.out.println("Starting existing document version backfill...");

        int created = documents.backfillExistingVersions();

        System.out.println(
                "Version backfill completed. New Version 1 records created: " + created
        );
    }
}
