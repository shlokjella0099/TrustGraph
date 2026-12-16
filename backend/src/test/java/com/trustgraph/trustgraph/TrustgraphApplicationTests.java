package com.trustgraph.trustgraph;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
    "trustgraph.jwt.secret=VGhpc0lzQVRlc3RPbmx5S2V5Rm9yVHJ1c3RHcmFwaDEyMzQ1Njc4OTA=",
    "trustgraph.ai-service.secret=trustgraph-test-only-ai-service-secret"
})
class TrustgraphApplicationTests {

    @Test
    void contextLoads() {
    }
}
